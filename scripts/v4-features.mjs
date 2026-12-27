import {readFile} from 'node:fs/promises';
export const gameIds=['dbd','ddv','poe2','palia','phasmo','7dtd'];
export const kinds=['code','drop','reward','event','reminder','daily'];
export const defaultPreferences=()=>Object.fromEntries(gameIds.map(id=>[id,Object.fromEntries(kinds.map(kind=>[kind,true]))]));
export function normalizePreferences(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Ongeldige notification-settings.json: verwacht JSON-object.');
 const result=defaultPreferences();
 for(const [id,prefs] of Object.entries(raw)){
  if(!gameIds.includes(id)||!prefs||typeof prefs!=='object'||Array.isArray(prefs))throw Error('Ongeldige game in notification-settings.json: '+id);
  for(const [kind,value] of Object.entries(prefs)){
   if(!kinds.includes(kind)||typeof value!=='boolean')throw Error('Ongeldige meldingsinstelling: '+id+'/'+kind);
   result[id][kind]=value;
  }
 }
 return result;
}
export async function notificationPreferences(){
 try{return normalizePreferences(JSON.parse(await readFile(new URL('./notification-settings.json',import.meta.url),'utf8')));}
 catch(e){if(e.code==='ENOENT')return defaultPreferences();throw e;}
}
export function eventKind(e){
 if(e.kind==='event')return e.item.type==='reward'?'reward':'event';
 return e.kind;
}
export function allowed(e,prefs){
 const config=prefs[e.game.id]||{};
 if(config[eventKind(e)]===false)return false;
 if(e.kind==='reminder'){
  const sourceKind=e.key.split(':')[0];
  if(sourceKind==='event'){
   if(config[e.item?.type==='reward'?'reward':'event']===false)return false;
  }else if(config[sourceKind]===false)return false;
 }
 return true;
}
export async function loginRewards(){
 const data=JSON.parse(await readFile(new URL('./login-rewards.json',import.meta.url),'utf8'));
 if(!Array.isArray(data))throw Error('login-rewards.json moet een lijst zijn.');
 const seen=new Set();
 for(const r of data){
  let validURL=false;try{validURL=new URL(r.source).protocol==='https:'}catch{}
  const times=[r.start,r.end].every(v=>typeof v==='string'&&/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v)));
  if(!r.id||seen.has(r.id)||!gameIds.includes(r.gameId)||typeof r.title!=='string'||!r.title||typeof r.reward!=='string'||!r.reward||!times||Date.parse(r.start)>=Date.parse(r.end)||!validURL)throw Error('Ongeldige login reward: '+r.id);
  seen.add(r.id);
 }
 return data;
}
export function dailyPending(rows,reminders,now=Date.now()){
 return rows.filter(r=>Date.parse(r.start)<=now&&now<Date.parse(r.end)&&!reminders['daily:'+r.id]);
}

// Conservative parser for official Palia login tables. Only explicit PT reset
// times, sequential dated rows and an unambiguous claim instruction qualify.
const unescapeXML=s=>String(s??'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi,(m,d,h,n)=>{try{return d?String.fromCodePoint(+d):h?String.fromCodePoint(parseInt(h,16)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[n.toLowerCase()]}catch{return m}});
const xmlField=(s,k)=>unescapeXML(s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'').trim();
const plain=x=>unescapeXML(x).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function pacificTime(y,m,d,h,minute){
 const target=Date.UTC(y,m,d,h,minute),fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'});
 let estimate=target;
 for(let i=0;i<3;i++){const parts=Object.fromEntries(fmt.formatToParts(estimate).map(p=>[p.type,+p.value]));const local=Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute);estimate+=target-local;}
 const parts=Object.fromEntries(fmt.formatToParts(estimate).map(p=>[p.type,+p.value]));
 if(Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute)!==target)return null;
 return new Date(estimate).toISOString();
}
export function parsePaliaLogin(xml){
 const rows=[];
 for(const [,item] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const source=xmlField(item,'link'),match=source.match(/^https:\/\/store\.steampowered\.com\/news\/app\/2707930\/view\/(\d+)$/);
  if(!match||match[1]==='395917426120720890')continue; // seeded with the same stable IDs in login-rewards.json
  const published=new Date(xmlField(item,'pubDate')),body=xmlField(item,'description'),text=plain(body),title=plain(xmlField(item,'title'));
  if(!Number.isFinite(+published)||!title||!/log in (?:once daily )?(?:at any point|every day|daily|to claim)/i.test(text)||!/\b24[- ]hour window\b/i.test(text))continue;
  const time=text.match(/starts? at (\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\s+PT daily\s+and runs until (\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\s+PT the following day/i);
  if(!time)continue;
  const hours=(h,ap)=>+h%12+(ap.toLowerCase().startsWith('p')?12:0),h=hours(time[1],time[3]),minute=+(time[2]||0);
  if(+time[1]<1||+time[1]>12||+time[4]<1||+time[4]>12||minute>59||h!==hours(time[4],time[6])||minute!==+(time[5]||0))continue;
  const candidates=[];
  for(const [,row] of body.matchAll(/<div class="bb_table_tr">([\s\S]*?)(?=<div class="bb_table_tr">|$)/gi)){
   const cells=[...row.matchAll(/<div class="bb_table_td">([\s\S]*?)(?:<\/div>)/gi)].map(x=>plain(x[1]));
   if(cells.length!==3||!/^\d{1,2}$/.test(cells[0]))continue;
   const md=cells[1].match(/^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\.?[,]?\s+)?([A-Za-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i);
   if(!md||!cells[2])continue;
   const month=months.indexOf(md[2].slice(0,3).toLowerCase()),day=+md[3];if(month<0)continue;
   const possible=[published.getUTCFullYear()-1,published.getUTCFullYear(),published.getUTCFullYear()+1].filter(y=>!md[4]||y===+md[4]).map(y=>new Date(Date.UTC(y,month,day))).filter(x=>x.getUTCMonth()===month&&+x>=+published-7*86400000&&+x<=+published+120*86400000&&(!md[1]||x.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'}).toLowerCase()===md[1].toLowerCase()));
   if(possible.length!==1)continue;
   const date=possible[0],start=pacificTime(date.getUTCFullYear(),month,day,h,minute),end=pacificTime(date.getUTCFullYear(),month,day+1,h,minute);
   if(!start||!end)continue;
   candidates.push({number:+cells[0],id:'palia-login-'+match[1]+'-'+String(+cells[0]).padStart(2,'0'),gameId:'palia',title:title.slice(0,130)+' — dag '+cells[0],reward:cells[2].slice(0,450),start,end,source,instruction:'Log in binnen het officiële dagelijkse claimvenster. Controleer de aankondiging voor verdere voorwaarden.'});
  }
  candidates.sort((a,b)=>a.number-b.number);
  // Reject partial or ambiguous tables rather than inventing individual windows.
  if(candidates.length<2||candidates.length>31||candidates.some((r,i)=>r.number!==i+1||(i&&r.start!==candidates[i-1].end)))continue;
  rows.push(...candidates.map(({number,...r})=>r));
 }
 return rows;
}
export function mergeLoginSchedules(saved,found){
 const map=new Map((saved||[]).map(r=>[r.id,r]));for(const r of found)map.set(r.id,r);return [...map.values()];
}
