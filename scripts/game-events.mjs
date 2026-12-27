import {parsePaliaLogin,mergeLoginSchedules} from './v4-features.mjs';
const apps={poe2:2694490,palia:2707930,phasmo:739630,'7dtd':251570};
const iso=()=>new Date().toISOString();
const steam=(game,id)=>`https://store.steampowered.com/news/app/${apps[game]}/view/${id}`;
const record=(gameId,id,type,title,description,start,end,publishedAt,extra={})=>({id:`${gameId}:${id}`,gameId,type,title,description,start,end,publishedAt,source:steam(gameId,id),...extra});
export const verified=[
 record('7dtd','715672270074282079','reward','Twitch-account koppelen — 5 cosmetische rewards','Koppel je Twitch-account om Mo Power Outfit, Mo Power Hat, Pimp Hat Purple, Pimp Hat Blue en Watcher Outfit te ontvangen. Ook voor nieuwe koppelingen; geen einddatum bekend.','2026-12-09',null,'2026-12-09',{dateOnly:true,claim:'https://drops.thefunpimps.com/'}),
 record('7dtd','classic-survivor-armor','reward','Gratis Classic Survivor Armor Set','Voeg de gratis DLC toe aan je Steam-bibliotheek. Vereist de basisgame; cosmetische armor zonder statistiekbonussen. Geen einddatum gemeld.','2025-12-18',null,'2025-12-18',{dateOnly:true,source:'https://store.steampowered.com/app/4206290/',claim:'https://store.steampowered.com/app/4206290/'}),
 record('poe2','295712334915045369','reward','Gratis Conquerors of Wraeclast Mystery Box','Open de winkel IN de game; de box verschijnt in je Microtransaction Stash. Account moet vóór 24 december 2026 zijn aangemaakt; één box per account. Geen aankoop nodig.','2026-12-24T21:10:55Z','2027-01-08T10:00:00Z','2026-12-24T21:10:55Z'),
 record('poe2','561424071056688573','reward','Refer a Friend — cosmetische beloningen','Nodig vrienden uit of gebruik hun referralcode. Nieuwe personages sinds 11 december 2026: bereik level 10 voor de helmdecoratie; verwijzers verdienen de Twilight Order Cloak bij 1, 3 of 5 vrienden. Geen einddatum gemeld.','2026-12-11',null,'2026-12-12T23:00:44Z',{dateOnly:true,claim:'https://pathofexile2.com/my-account/refer-a-friend'}),
 record('palia','395917426120720890','reward','12 Nights of Winterlights','Log elke dag in tussen 19:00 en de volgende dag 19:00 Nederlandse tijd. Ontvang onder meer Sandy Paws-cadeaus, Snowpods, wallpapers en Tailor Tickets. Gemiste dagen zijn niet in te halen.','2026-12-24T18:00:00Z','2027-01-05T18:00:00Z','2026-12-18T18:01:51Z',{claim:'https://palia.com/news/12-nights-of-winterlights-2027'}),
 record('phasmo','719048701512780930','event',"Winter’s Jest",'Voltooi Community Challenges voor onder andere de Krampus Watch ID Card & Badge. De ontwikkelaar meldt ook afzonderlijke Double XP-weekenden.','2026-12-08','2027-01-05','2026-12-01T15:03:18Z',{dateOnly:true}),
 ...[['2026-12-25','2026-12-28'],['2027-01-01','2027-01-04']].map(([start,end])=>record('phasmo','719048701512780930','event','Double XP — Winter’s Jest','Verdien dubbele XP tijdens het feestweekend. De bron vermeldt alleen kalenderdatums; controleer de game voor de exacte tijden.',start,end,'2026-12-01T15:03:18Z',{id:'phasmo:doublexp:'+start,dateOnly:true}))
];
const entities=x=>String(x??'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi,(m,d,h,n)=>{try{return d?String.fromCodePoint(+d):h?String.fromCodePoint(parseInt(h,16)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[n.toLowerCase()]}catch{return m}});
const field=(s,k)=>entities(s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'').trim();
const clear=x=>entities(x).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const free=/\b(?:free\s+(?:[\w’-]+\s+){0,5}(?:gift|reward|box|cosmetic|item|pack|skin|outfit|present)s?|giveaway|login rewards?|log[- ]?in gifts?|refer[- ]a[- ]friend|claim your free|freebie|free\s+rewards?)\b/i;
const timed=/\b(?:double (?:xp|experience|rewards)|community (?:challenge|event)|seasonal event|holiday event|(?:event|festival|celebration|tournament|race) (?:returns|begins|starts|is live|is back|announced|weekend)|(?:winterlights|winter.s jest|crimson eye|blood moon|halloween event)|in-game event)\b/i;
export function parseNews(xml,game,now=Date.now()){
 if(!/<rss\b/i.test(xml)||!/<channel\b/i.test(xml)||!/<\/rss>/i.test(xml))throw Error('Ongeldige Steam RSS');
 return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].flatMap(([,item])=>{
 const title=clear(field(item,'title')),source=field(item,'link'),publishedAt=new Date(field(item,'pubDate'));
 const match=source.match(new RegExp('^https://store\\.steampowered\\.com/news/app/'+apps[game]+'/view/(\\d+)(?:[?#].*)?$'));
 if(!match||!title||!Number.isFinite(+publishedAt))return [];
 if(verified.some(v=>v.id===game+':'+match[1]))return [];
 if(now-+publishedAt>14*86400000||+publishedAt>now+86400000)return [];
 if(/patch notes|roadmap|development preview|hotfix|sale|discount|microtransactions|supporter pack|behind the scenes/i.test(title)&&!free.test(title))return [];
 const body=clear(field(item,'description')).slice(0,20000);
 // An unambiguous in-game claim instruction or dated event in a non-patch announcement can also qualify.
 const explicitFree=/\b(?:log in (?:once daily )?to claim|claim your free (?:gift|box|reward|item)|giving away a free|earn exclusive cosmetic rewards|free (?:gift|reward|mystery box) (?:will|is|can be))\b/i;
 const explicitEvent=/\b(?:community challenges?|double xp|seasonal event|in-game event)\b/i;
 const type=free.test(title)||explicitFree.test(body)?'reward':timed.test(title)||explicitEvent.test(body)&&/\b(?:event|announc(?:e|ing|ement)|celebrat(?:e|ion)|weekend)\b/i.test(title)?'event':null;
 if(!type)return [];
 return [record(game,match[1],type,title.slice(0,200),'Officiële aankondiging gevonden. Bekijk de bron voor de precieze beloning, voorwaarden en datums; beschikbaarheid nog niet bevestigd.',null,null,publishedAt.toISOString(),{unverifiedDates:true})];
 });
}
export async function collectEvents(m,fetcher=fetch){
 m.events??=[]; const map=new Map(m.events.map(e=>[e.id,e]));
 function upsert(e){const old=map.get(e.id);if(old)Object.assign(old,e,{first_seen:old.first_seen,notified:old.notified});else{const entry={...e,first_seen:iso(),notified:false};m.events.push(entry);map.set(e.id,entry)}}
 for(const e of verified)upsert(e);
 const results=await Promise.all(Object.entries(apps).map(async ([game,app])=>{
 const key='events-'+game,old=m.checks[key]||{};
 try{const r=await fetcher(`https://store.steampowered.com/feeds/news/app/${app}/?l=english`,{signal:AbortSignal.timeout(20000),headers:{Accept:'application/rss+xml, application/xml, text/xml'}});if(!r.ok)throw Error('HTTP '+r.status);const xml=await r.text(),items=parseNews(xml,game);items.forEach(upsert);if(game==='palia')m.dailySchedules=mergeLoginSchedules(m.dailySchedules,parsePaliaLogin(xml));m.checks[key]={status:'ok',checked:iso(),lastSuccess:iso(),source:'Officiële Steam-aankondigingen',count:items.length};console.log(game+': '+items.length+' nieuwe mogelijke aankondigingen');return true}
 catch(e){m.checks[key]={...old,status:'error',checked:iso(),error:String(e.message).slice(0,200)};console.warn(game+': '+e.message);return false}
 }));return results.every(Boolean);
}
export const eventEnd=e=>e.end?Date.parse(e.dateOnly?e.end+'T23:59:59Z':e.end):NaN;
export const eventEligible=(e,now)=>Number.isFinite(eventEnd(e))?eventEnd(e)>now:e.unverifiedDates?now-Date.parse(e.publishedAt)<14*86400000:true;
