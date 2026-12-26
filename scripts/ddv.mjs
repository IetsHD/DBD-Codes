import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {clean,expiry,parse as parseTables,merge} from './codes.mjs';

export const sources=[
 {name:'Dreamlight Valley Wiki',url:'https://dreamlightvalleywiki.com/Redemption_Codes',kind:'wiki'},
 {name:'Dexerto',url:'https://www.dexerto.com/disney-dreamlight-valley/disney-dreamlight-valley-redemption-codes-1942771/',kind:'table',head:/All active codes in DDV|active.*(?:Dreamlight Valley|redemption).*codes/i},
 {name:'Valley Creator HQ',url:'https://valleycreator.com/guides/reference/redemption-codes',kind:'cards'}
];
const valid=s=>/^[A-Z0-9][A-Z0-9_-]{2,49}$/.test(s)&&!['CODE','INDIVIDUAL','REDEEM','DISNEYPLUS'].includes(s);
export function parseDDV(html,source){
 if(source.kind==='table')return parseTables(html,source).filter(i=>valid(i.code));
 let out=[];
 const add=(code,reward,date=null)=>{code=clean(code).trim();reward=clean(reward);if(valid(code)&&reward)out.push({code,reward,expiry:date,source:source.name,url:source.url})};
 if(source.kind==='cards'){
  for(const a of html.matchAll(/<article\b[^>]*class="[^"]*redemption-code-card[^"]*"[^>]*>([\s\S]*?)<\/article>/gi)){
   const code=a[1].match(/<code\b[^>]*>([\s\S]*?)<\/code>/i)?.[1];
   const rewardBlock=a[1].match(/<div\b[^>]*class="[^"]*redemption-reward-list[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1];
   if(!code||!rewardBlock||/<small[^>]*>\s*Expired/i.test(a[1]))continue;
   const rewards=[...rewardBlock.matchAll(/<strong\b[^>]*>([\s\S]*?)<\/strong>/gi)].map(m=>clean(m[1]));
   add(code,rewards.join('; '));
  }
 }else if(source.kind==='wiki'){
  let heading='';
  for(const m of html.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>|<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
   if(m[1]!==undefined){heading=clean(m[1]).replace(/\[edit\]/gi,'').trim();continue}
   if(!/^Available Codes$/i.test(heading))continue;
   const rows=[...m[2].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>c[1]));
   if(!rows.length||clean(rows[0][1]||'').toLowerCase()!=='code')continue;
   for(const [reward,code,available] of rows.slice(1)){
    if(!reward||!code)continue;
    const period=clean(available||'');const parts=period.split(/\s+[-–—]\s+/);const date=parts.length>1?expiry(parts.at(-1)):null;
    add(code,reward,date);
   }
  }
 }
 return out;
}
const root=new URL('../',import.meta.url),file=new URL('data/ddv-state.json',root);
const now=()=>new Date().toISOString();
const load=async()=>JSON.parse(await readFile(file,'utf8'));
const save=async s=>writeFile(file,JSON.stringify(s,null,2)+'\n');
async function discover(){
 const lists=await Promise.all(sources.map(async s=>{try{const r=await fetch(s.url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; PersonalGameRewardsRSS/1.0)','Accept':'text/html'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP '+r.status);const entries=parseDDV(await r.text(),s);if(!entries.length)throw Error('no active codes found');console.log(`${s.name}: ${entries.length} codes`);return entries}catch(e){console.warn(`${s.name}: ${e.message}`);return []}}));
 if(!lists.some(x=>x.length))throw Error('All DDV sources failed. Keeping previous feed and pending messages.');
 return merge(lists).filter(i=>!i.expiry||i.expiry>=now().slice(0,10));
}
export function updateState(s,found,t){let changed=false;const map=new Map(s.codes.map(i=>[i.code,i]));
 for(const i of found){const old=map.get(i.code);if(!old){s.codes.push({...i,first_seen:t,notified:false});map.set(i.code,i);console.log('NEW DDV: '+i.code);changed=true}else{const end=i.expiry||old.expiry;const sourceList=[...new Set([...old.sources,...i.sources])];if(end!==old.expiry||sourceList.length!==old.sources.length){old.expiry=end;old.sources=sourceList;changed=true}}}
 if(changed)s.updated=t;return s;
}
const esc=x=>String(x??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export function renderRSS(s,url){const list=[...s.codes].sort((a,b)=>b.first_seen.localeCompare(a.first_seen));return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Disney Dreamlight Valley – Redeemcodes</title><link>${esc(url+'/')}</link><description>Gratis redeemcodes voor Disney Dreamlight Valley; beloningen, bekende vervaldata en bronnen.</description><language>nl</language><ttl>60</ttl><atom:link href="${esc(url+'/rss.xml')}" rel="self" type="application/rss+xml"/><lastBuildDate>${new Date(s.updated).toUTCString()}</lastBuildDate>${list.map(i=>`<item><title>${esc(i.code+' — '+i.reward)}</title><link>${esc(i.url)}</link><guid isPermaLink="false">ddv-code:${esc(i.code)}</guid><pubDate>${new Date(i.first_seen).toUTCString()}</pubDate><description>${esc('Code: '+i.code+' | Beloning: '+i.reward+' | Vervaldatum: '+(i.expiry||'Onbekend')+' | Bron: '+i.sources.join(', '))}</description></item>`).join('')}</channel></rss>`}
async function send(s){const hook=process.env.DDV_DISCORD_WEBHOOK_URL;if(!hook){console.log('DDV webhook secret not configured; pending codes retained.');return}
 let u;try{u=new URL(hook)}catch{throw Error('Invalid DDV webhook URL')};if(u.protocol!=='https:'||!['discord.com','discordapp.com','canary.discord.com','ptb.discord.com'].includes(u.hostname)||!/^\/api\/webhooks\/[^/]+\/[^/]+$/.test(u.pathname))throw Error('Invalid DDV webhook destination');u.searchParams.set('wait','true');
 for(const i of s.codes.filter(i=>!i.notified)){
  if(i.expiry&&i.expiry<now().slice(0,10)){i.notified=true;await save(s);continue}
  const content=`✨ **Nieuwe Disney Dreamlight Valley-code**\n**Code:** \`${i.code}\`\n**Beloning:** ${i.reward}\n**Vervaldatum:** ${i.expiry||'Onbekend'}\n**Bron:** ${i.url}`.slice(0,1950);
  let delivered=false;for(let attempt=0;attempt<3;attempt++){let r;try{r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(15000),redirect:'error'})}catch{console.error('Discord connection failed; pending notification retained.');break}
   if(r.ok){delivered=true;break}if(r.status===429){let delay=1;try{delay=(await r.json()).retry_after||1}catch{}await new Promise(r=>setTimeout(r,Math.min(30000,Math.max(1000,delay*1000))));continue}console.error(`Discord returned HTTP ${r.status}; pending notification retained.`);break}
  if(!delivered){process.exitCode=1;break}i.notified=true;await save(s);console.log('DDV Discord delivered: '+i.code);
 }
}
async function build(s){const output=new URL('public/dreamlight-valley/',root);await mkdir(output,{recursive:true});const base=(process.env.PAGES_URL||'http://localhost:8000').replace(/\/$/,'');const url=base+'/dreamlight-valley';await writeFile(new URL('rss.xml',output),renderRSS(s,url));
 const active=[...s.codes].sort((a,b)=>b.first_seen.localeCompare(a.first_seen)).filter(i=>!i.expiry||i.expiry>=now().slice(0,10));
 await writeFile(new URL('index.html',output),`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dreamlight Valley Codes</title><link rel="alternate" type="application/rss+xml" href="rss.xml"><style>body{margin:0;background:#101a2d;color:#eef6ff;font:16px/1.55 system-ui,sans-serif}main{max-width:820px;margin:auto;padding:36px 20px}h1{font-size:clamp(34px,6vw,56px);letter-spacing:-.05em;margin:0}p{color:#afc4db}a{color:#b6dafe}article{padding:14px 0;border-top:1px solid #344d6a;display:grid;grid-template-columns:1fr auto;gap:4px 12px}strong{font:700 16px ui-monospace,monospace;color:#f7dca3;overflow-wrap:anywhere}small{color:#acc0d9}button{font:inherit;background:#203956;border:1px solid #52759d;color:#fff;border-radius:6px;padding:7px 12px;cursor:pointer;grid-row:span 2}nav{background:#1b2b44;border-radius:10px;padding:18px;margin:22px 0}code{overflow-wrap:anywhere}footer{margin:26px 0;color:#a6bbd1;font-size:14px}</style></head><body><main><a href="../">Dead by Daylight codes</a><h1>Dreamlight Valley Codes</h1><p>Gratis redeemcodes · bronmeldingen, niet in de game getest.</p><nav><a href="rss.xml">RSS-feed openen</a> · <button data-copy="${esc(url+'/rss.xml')}">RSS-link kopiëren</button><p><code>${esc(url+'/rss.xml')}</code></p><small>Laatste inhoudswijziging: ${esc(s.updated.slice(0,10))}</small></nav><h2>Beschikbare codes (${active.length})</h2>${active.map(i=>`<article><strong>${esc(i.code)}</strong><button data-copy="${esc(i.code)}">Kopieer</button><span>${esc(i.reward)}</span><small>${esc(i.expiry||'Vervaldatum onbekend')} · <a href="${esc(i.url)}">${esc(i.sources.join(', '))}</a></small></article>`).join('')}<footer>Inwisselen: Settings → Help → Redemption Code. Het RSS-archief kan verlopen codes bevatten. Geen officiële Gameloft-site.</footer></main><script>document.addEventListener('click',async e=>{const b=e.target.closest('button[data-copy]');if(!b)return;try{await navigator.clipboard.writeText(b.dataset.copy);const label=b.textContent;b.textContent='Gekopieerd';setTimeout(()=>b.textContent=label,1500)}catch{prompt('Kopieer:',b.dataset.copy)}})</script></body></html>`);
 const dbd=new URL('public/index.html',root);try{const html=await readFile(dbd,'utf8');if(!html.includes('id="ddv-link"'))await writeFile(dbd,html.replace('<main>','<main><p id="ddv-link"><a href="dreamlight-valley/">Disney Dreamlight Valley-codes</a></p>'))}catch(e){if(e.code!=='ENOENT')throw e}
 console.log(`Generated Dreamlight Valley RSS with ${s.codes.length} items.`);
}
async function main(){const s=await load(),mode=process.argv[2]||'collect';if(mode==='collect'){await save(updateState(s,await discover(),now()));}else if(mode==='notify'){await send(s)}else if(mode==='build'){await build(s)}else throw Error('Use collect, notify or build.');}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
