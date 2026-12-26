import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {sources,parse,merge,rss} from './codes.mjs';
const root=new URL('../',import.meta.url), data=new URL('data/',root), stateFile=new URL('state.json',data);
const now=new Date().toISOString();
const read=async f=>JSON.parse(await readFile(f,'utf8'));
const save=async (state)=>writeFile(stateFile,JSON.stringify(state,null,2)+'\n');
async function state(){try{return await read(stateFile)}catch(e){if(e.code!=='ENOENT')throw e;const seed=await read(new URL('seed.json',data));return {updated:'2026-12-26T14:28:00Z',codes:seed.map(i=>({...i,first_seen:'2026-12-26T14:28:00Z',notified:true}))}}}
async function discover(){
 const results=await Promise.all(sources.map(async s=>{try{const r=await fetch(s.url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; DBDCodeFeed/1.0; personal RSS tracker)','Accept':'text/html'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP '+r.status);const entries=parse(await r.text(),s);if(!entries.length)throw Error('no active code table found');console.log(`${s.name}: ${entries.length} codes`);return entries}catch(e){console.warn(`${s.name}: ${e.message}`);return []}}));
 if(!results.some(x=>x.length))throw Error('All sources failed; retaining last successful state and feed.');
 return merge(results).filter(i=>!i.expiry||i.expiry>=now.slice(0,10));
}
const mode=process.argv[2]||'collect';
if(mode==='collect'){
 const s=await state(), found=await discover();let changed=false;const map=new Map(s.codes.map(i=>[i.code,i]));
 for(const i of found){const old=map.get(i.code);if(!old){s.codes.push({...i,first_seen:now,notified:false});map.set(i.code,i);changed=true;console.log('NEW: '+i.code)}else{const expiry=i.expiry||old.expiry;const sourceList=[...new Set([...old.sources,...i.sources])];if(expiry!==old.expiry||sourceList.length!==old.sources.length){old.expiry=expiry;old.sources=sourceList;changed=true}}}
 if(changed)s.updated=now;await save(s);console.log(`${s.codes.length} known codes; ${s.codes.filter(i=>!i.notified).length} pending Discord notifications.`);
}else if(mode==='notify'){
 const s=await state(), hook=process.env.DISCORD_WEBHOOK_URL;
 if(!hook){console.log('Webhook secret not configured; new codes stay queued.');process.exit(0)}
 let u;try{u=new URL(hook)}catch{throw Error('Invalid webhook secret URL')};if(u.protocol!=='https:'||!['discord.com','discordapp.com','canary.discord.com','ptb.discord.com'].includes(u.hostname)||!/^\/api\/webhooks\/[^/]+\/[^/]+$/.test(u.pathname))throw Error('Invalid Discord webhook destination');u.searchParams.set('wait','true');
 for(const i of s.codes.filter(i=>!i.notified)){
  const content=`🎁 **Nieuwe Dead by Daylight-code**\n**Code:** \`${i.code}\`\n**Beloning:** ${i.reward}\n**Vervaldatum:** ${i.expiry||'Onbekend'}\n**Bron:** ${i.url}`.slice(0,1950);
  let delivered=false;for(let attempt=0;attempt<3;attempt++){
   let r;try{r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(15000)})}catch{console.error('Discord connection failed; pending notifications retained.');break}
   if(r.ok){delivered=true;break}if(r.status===429){let delay=1;try{delay=(await r.json()).retry_after||1}catch{}await new Promise(r=>setTimeout(r,Math.min(30000,Math.max(1000,delay*1000))));continue}console.error(`Discord returned HTTP ${r.status}; pending notifications retained.`);break
  }
  if(!delivered){process.exitCode=1;break}i.notified=true;await save(s);console.log('Discord delivered: '+i.code);
 }
}else if(mode==='build'){
 const s=await state(), output=new URL('public/',root);await mkdir(output,{recursive:true});
 const url=(process.env.PAGES_URL||'http://localhost:8000').replace(/\/$/,'');
 const list=[...s.codes].sort((a,b)=>b.first_seen.localeCompare(a.first_seen));
 await writeFile(new URL('rss.xml',output),rss(list,url,s.updated));
 const active=list.filter(i=>!i.expiry||i.expiry>=now.slice(0,10));const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
 await writeFile(new URL('index.html',output),`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DBD Codes RSS</title><link rel="alternate" type="application/rss+xml" href="rss.xml"><style>body{margin:0;background:#131719;color:#f5f2ee;font:16px/1.55 system-ui,sans-serif}main{max-width:820px;margin:auto;padding:36px 20px}h1{font-size:clamp(34px,6vw,56px);letter-spacing:-.05em;margin:0}p{color:#b4bdc3}a{color:#ffac9e}article{padding:14px 0;border-top:1px solid #394045;display:grid;grid-template-columns:1fr auto;gap:4px 12px}strong{font:700 16px ui-monospace,monospace;color:#ffd2c9}small{color:#a6b0b7}button{font:inherit;background:#30383d;border:1px solid #505a60;color:#fff;border-radius:6px;padding:7px 12px;cursor:pointer;grid-row:span 2}nav{background:#242b2f;border-radius:10px;padding:18px;margin:22px 0}code{overflow-wrap:anywhere}footer{margin:26px 0;color:#a6b0b7;font-size:14px}</style></head><body><main><h1>DBD Codes RSS</h1><p>Redeemcodes voor Dead by Daylight · bronmeldingen, niet in de game getest.</p><nav><a href="rss.xml">RSS-feed openen</a> · <button data-copy="${esc(url+'/rss.xml')}">RSS-link kopiëren</button><p><code>${esc(url+'/rss.xml')}</code></p><small>Laatste inhoudswijziging: ${esc(s.updated.slice(0,10))}</small></nav><h2>Beschikbare codes (${active.length})</h2>${active.map(i=>`<article><strong>${esc(i.code)}</strong><button data-copy="${esc(i.code)}">Kopieer</button><span>${esc(i.reward)}</span><small>${esc(i.expiry||'Vervaldatum onbekend')} · <a href="${esc(i.url)}">${esc(i.sources.join(', '))}</a></small></article>`).join('')}<footer>Onafhankelijke tracker. Het RSS-archief kan verlopen codes bevatten. Redeem in de game via Store → Redeem. Niet alle nieuwe codes worden gegarandeerd gevonden.</footer></main><script>document.addEventListener('click',async e=>{const b=e.target.closest('button[data-copy]');if(!b)return;try{await navigator.clipboard.writeText(b.dataset.copy);const label=b.textContent;b.textContent='Gekopieerd';setTimeout(()=>b.textContent=label,1500)}catch{prompt('Kopieer:',b.dataset.copy)}})</script></body></html>`);
 console.log(`Generated RSS with ${list.length} items.`);
}else throw Error('Use collect, notify or build.');
