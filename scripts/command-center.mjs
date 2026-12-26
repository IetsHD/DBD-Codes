import {readFile,mkdir,writeFile} from 'node:fs/promises';
const iso=()=>new Date().toISOString(),num=v=>typeof v==='number'&&Number.isFinite(v),str=(v,n=240)=>String(v??'').replace(/[\r\n]+/g,' ').trim().slice(0,n),time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v)),idOk=v=>/^[1-9]\d{0,9}$/.test(String(v)),safe=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.href:null}catch{return null}};
const steamLink=id=>'https://store.steampowered.com/app/'+id+'/',storeImage=id=>'https://cdn.cloudflare.steamstatic.com/steam/apps/'+id+'/header.jpg';
export async function centerSettings(){
 const raw=JSON.parse(await readFile(new URL('./command-center-settings.json',import.meta.url),'utf8'));
 if(!raw||raw.country!=='NL'||!Array.isArray(raw.watchlist)||raw.watchlist.length>20||!Array.isArray(raw.newsApps)||raw.newsApps.length>15)throw Error('Ongeldige command-center-settings.json (NL, max 20 prijsalerts, max 15 nieuwsapps).');
 const seen=new Set(),watchlist=raw.watchlist.map(r=>{const appid=String(r.appid);if(!idOk(appid)||seen.has(appid)||(r.target!==null&&(!num(r.target)||r.target<0||r.target>5000)))throw Error('Ongeldige Steam-prijsalert: '+appid);seen.add(appid);return {appid,name:str(r.name),target:r.target===null?null:Math.round(r.target*100)/100}});
 const newsApps=raw.newsApps.map(r=>{if(!idOk(r.appid))throw Error('Ongeldige nieuwsapp');return {appid:String(r.appid),name:str(r.name)||String(r.appid)}});
 const notifications={freeGames:true,priceAlerts:true,releaseAlerts:true,gameNews:true};
 for(const [k,v] of Object.entries(raw.notifications||{})){if(!(k in notifications)||typeof v!=='boolean')throw Error('Ongeldige Command Center-melding: '+k);notifications[k]=v;}
 return {country:'NL',notifications,watchlist,newsApps};
}
const deal=(store,id,title,image,link,original,price,extra={})=>({id:store+':'+id,store,title:str(title),image:safe(image),link,original,price,currency:'EUR',...extra});
export function parseSteam(payload){
 if(payload.status!==1||!Array.isArray(payload.specials?.items)||!Array.isArray(payload.coming_soon?.items))throw Error('Onverwacht Steam-winkelformaat');
 const deals=payload.specials.items.flatMap(v=>v.type===0&&idOk(v.id)&&v.currency==='EUR'&&num(v.original_price)&&num(v.final_price)&&v.original_price>0&&v.final_price>=0&&v.final_price<v.original_price?[deal('Steam',v.id,v.name,v.header_image||v.large_capsule_image,steamLink(v.id),v.original_price/100,v.final_price/100,{appid:String(v.id),end:num(v.discount_expiration)&&v.discount_expiration>0?new Date(v.discount_expiration*1000).toISOString():null,free:v.final_price===0})]:[]);
 const upcoming=payload.coming_soon.items.filter(v=>v.type===0&&idOk(v.id)).map(v=>({appid:String(v.id),title:str(v.name),image:safe(v.header_image)||storeImage(v.id),link:steamLink(v.id),date:null,dateLabel:'Nog geen datum opgehaald'}));
 const recent=(payload.new_releases?.items||[]).filter(v=>v.type===0&&idOk(v.id)).slice(0,12).map(v=>({appid:String(v.id),title:str(v.name),image:safe(v.header_image)||storeImage(v.id),link:steamLink(v.id)}));
 return {deals,upcoming,recent};
}
export function parseEpic(payload,now=Date.now()){
 const items=payload.data?.Catalog?.searchStore?.elements;if(!Array.isArray(items))throw Error('Onverwacht Epic-winkelformaat');
 return items.flatMap(v=>{
  const price=v.price?.totalPrice,groups=[...(v.promotions?.promotionalOffers||[]),...(v.promotions?.upcomingPromotionalOffers||[])],slug=v.catalogNs?.mappings?.[0]?.pageSlug||(typeof v.productSlug==='string'?v.productSlug:null)||v.urlSlug;
  const link=!/mystery game/i.test(v.title)&&typeof slug==='string'&&/^[a-z0-9][a-z0-9-]*$/i.test(slug)?'https://store.epicgames.com/nl/p/'+slug:'https://store.epicgames.com/nl/free-games';
  const image=v.keyImages?.find(i=>['OfferImageWide','DieselStoreFrontWide','Thumbnail'].includes(i.type))?.url;
  return groups.flatMap(g=>(g.promotionalOffers||[]).filter(p=>time(p.startDate)&&time(p.endDate)&&Date.parse(p.endDate)>now&&p.discountSetting?.discountType==='PERCENTAGE'&&p.discountSetting?.discountPercentage===0).flatMap(p=>{
   const active=Date.parse(p.startDate)<=now;if(active&&(price?.currencyCode!=='EUR'||price.discountPrice!==0||/mystery game/i.test(v.title)))return [];
   return [deal('Epic',String(v.id)+':'+p.startDate,v.title,image,link,active&&num(price.originalPrice)&&price.originalPrice>0?price.originalPrice/(10**(price.currencyInfo?.decimals??2)):null,0,{free:true,upcoming:!active,start:p.startDate,end:p.endDate})]
  }))
 })
}
export function parseGOG(payload){
 if(!Array.isArray(payload.products))throw Error('Onverwacht GOG-winkelformaat');
 return payload.products.flatMap(v=>{
  const base=v.price?.baseMoney,final=v.price?.finalMoney,original=Number(base?.amount),price=Number(final?.amount);
  if(v.productType!=='game'||base?.currency!=='EUR'||final?.currency!=='EUR'||!Number.isFinite(original)||!Number.isFinite(price)||original<=0||price<0||price>=original||!v.slug)return [];
  return [deal('GOG',v.id,v.title,v.coverHorizontal,'https://www.gog.com/en/game/'+encodeURIComponent(v.slug),original,price,{free:price===0,end:null})];
 });
}
const dayDate=s=>{if(typeof s!=='string'||!/(?:\d{1,2}\s+[A-Za-z]{3,}|[A-Za-z]{3,}\s+\d{1,2}),?\s+\d{4}/.test(s))return null;const t=Date.parse(s+' UTC');return Number.isFinite(t)?new Date(t).toISOString().slice(0,10):null};
export function parseApp(payload,appid){
 const v=payload?.[appid];if(!v?.success||!v.data)throw Error('Steam-app niet beschikbaar: '+appid);const a=v.data,p=a.price_overview;
 return {appid:String(appid),title:str(a.name)||String(appid),image:safe(a.header_image)||storeImage(appid),link:steamLink(appid),comingSoon:a.release_date?.coming_soon===true,date:dayDate(a.release_date?.date),dateLabel:str(a.release_date?.date)||'Onbekend',price:p?.currency==='EUR'&&num(p.final)?p.final/100:a.is_free===true?0:null,original:p?.currency==='EUR'&&num(p.initial)?p.initial/100:null,freeToPlay:a.is_free===true};
}
const entity=s=>String(s??'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi,(m,d,h,n)=>{try{return d?String.fromCodePoint(+d):h?String.fromCodePoint(parseInt(h,16)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[n.toLowerCase()]}catch{return m}});
const field=(s,k)=>entity(s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'').trim();
export function parseNews(xml,app,now=Date.now()){
 if(!/<rss\b/i.test(xml)||!/<\/rss>/i.test(xml))throw Error('Ongeldige Steam RSS');
 return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].slice(0,8).flatMap(([,item])=>{
 const title=str(field(item,'title').replace(/<[^>]*>/g,'')),link=field(item,'link'),match=link.match(new RegExp('^https://store\\.steampowered\\.com/news/app/'+app.appid+'/view/(\\d+)(?:[?#].*)?$')),date=new Date(field(item,'pubDate'));
 if(!match||!title||!Number.isFinite(+date)||+date>now+86400000)return [];
 return [{id:'steamnews:'+app.appid+':'+match[1],appid:app.appid,game:app.name,title,link:link.split(/[?#]/)[0],date:date.toISOString(),kind:/patch|hotfix|update/i.test(title)?'Update':/release|launch|dlc|season/i.test(title)?'Release / seizoen':'Nieuws'}];
 });
}
export function centerState(m){return m.commandCenter??={checks:{},deals:{Steam:[],Epic:[],GOG:[]},upcoming:[],recent:[],apps:{},news:[],history:{},alerts:{},updated:null}}
async function json(url,fetcher){const r=await fetcher(url,{headers:{Accept:'application/json','User-Agent':'GamingCommandCenter/1.0'},signal:AbortSignal.timeout(14000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function text(url,fetcher){const r=await fetcher(url,{headers:{Accept:'application/rss+xml, application/xml'},signal:AbortSignal.timeout(14000)});if(!r.ok)throw Error('HTTP '+r.status);return r.text()}
const batches=async(items,n,fn)=>{for(let i=0;i<items.length;i+=n)await Promise.all(items.slice(i,i+n).map(fn))};
export async function collectCenter(m,settings,fetcher=fetch){
 const c=centerState(m),now=Date.now(),stamp=iso(),fresh=new Set();let success=true;
 async function check(key,fn){try{const count=await fn();c.checks[key]={status:'ok',checked:stamp,lastSuccess:stamp,count:count??0};fresh.add(key);return true}catch(e){c.checks[key]={...(c.checks[key]||{}),status:'error',checked:stamp,error:str(e.message,200)};success=false;console.warn('Command Center '+key+': '+e.message);return false}}
 await Promise.all([
 check('Steam',async()=>{const v=parseSteam(await json('https://store.steampowered.com/api/featuredcategories?cc=nl&l=english',fetcher));c.deals.Steam=v.deals;c.upcoming=v.upcoming;c.recent=v.recent;return v.deals.length}),
 check('Epic',async()=>{c.deals.Epic=parseEpic(await json('https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=NL&allowCountries=NL',fetcher),now);return c.deals.Epic.length}),
 check('GOG',async()=>{c.deals.GOG=parseGOG(await json('https://catalog.gog.com/v1/catalog?limit=40&order=desc%3Adiscount&productType=in%3Agame&countryCode=NL&currencyCode=EUR&locale=en-US',fetcher));return c.deals.GOG.length})
 ]);
 // Fetch only the featured upcoming apps and configured Steam watches.
 const watchMap=new Map(settings.watchlist.map(r=>[r.appid,r]));
 const appIds=[...new Set([...watchMap.keys(),...c.upcoming.map(x=>x.appid)])];
 await batches(appIds,5,async id=>check('app:'+id,async()=>{const a=parseApp(await json('https://store.steampowered.com/api/appdetails?appids='+id+'&cc=nl&l=english',fetcher),id);c.apps[id]={...a,checked:stamp};return 1}));
 c.apps=Object.fromEntries(Object.entries(c.apps).filter(([id])=>appIds.includes(id)));
 const activeNewsApps=new Set(settings.newsApps.map(r=>r.appid)),newsMap=new Map(c.news.filter(n=>activeNewsApps.has(n.appid)).map(n=>[n.id,n]));
 await batches(settings.newsApps,5,async app=>{const key='news:'+app.appid,initialized=Boolean(c.checks[key]?.lastSuccess);await check(key,async()=>{const rows=parseNews(await text('https://store.steampowered.com/feeds/news/app/'+app.appid+'/?l=english',fetcher),app,now);for(const n of rows){const old=newsMap.get(n.id);newsMap.set(n.id,{...n,eligible:old?.eligible??(initialized&&now-Date.parse(n.date)<7*86400000),firstSeen:old?.firstSeen||stamp})}return rows.length})});
 c.news=[...newsMap.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,120);
 // Capture one EUR price observation per calendar day; no fabricated pre-install history.
 const today=stamp.slice(0,10),trackedDeals=Object.entries(c.deals).filter(([store])=>fresh.has(store)).flatMap(([,rows])=>rows.filter(r=>!r.upcoming));
 const observed=[...trackedDeals,...settings.watchlist.flatMap(w=>{const v=c.apps[w.appid];return v&&fresh.has('app:'+w.appid)&&num(v.price)?[{id:'Steam:'+w.appid,price:v.price}]:[]})];
 for(const row of observed){if(!num(row.price))continue;const h=(c.history[row.id]||[]).filter(p=>p.date!==today);h.push({date:today,price:row.price});c.history[row.id]=h.slice(-90)}
 for(const [key,h] of Object.entries(c.history)){const clean=h.filter(p=>Date.parse(p.date)>=now-90*86400000);if(clean.length)c.history[key]=clean;else delete c.history[key]}
 // Store a crossing episode; repeated runs below the same threshold do not spam.
 for(const w of settings.watchlist){const v=c.apps[w.appid];if(w.target===null){delete c.alerts[w.appid];continue}if(!v||!fresh.has('app:'+w.appid)||!num(v.price))continue;const prior=c.alerts[w.appid],below=v.price<=w.target;c.alerts[w.appid]={below,target:w.target,episode:below?prior?.below&&prior.target===w.target?prior.episode:stamp:null}}
 const keep=new Set([...Object.values(c.deals).flat().map(r=>r.id),...settings.watchlist.map(w=>'Steam:'+w.appid)]);const others=Object.entries(c.history).filter(([id])=>!keep.has(id)).sort((a,b)=>(b[1].at(-1)?.date||'').localeCompare(a[1].at(-1)?.date||''));for(const [id] of others.slice(1000))delete c.history[id];
 c.alerts=Object.fromEntries(Object.entries(c.alerts).filter(([id])=>watchMap.has(id)));
 c.checks=Object.fromEntries(Object.entries(c.checks).filter(([key])=>['Steam','Epic','GOG'].includes(key)||key.startsWith('app:')&&appIds.includes(key.slice(4))||key.startsWith('news:')&&activeNewsApps.has(key.slice(5))));
 c.updated=stamp;console.log('Command Center: '+Object.values(c.deals).flat().length+' deals, '+c.upcoming.length+' upcoming, '+c.news.length+' news');return success;
}
export function publicCenter(m,settings){
 const c=centerState(m),upcoming=c.upcoming.map(x=>({...x,...(c.apps[x.appid]||{}),dateLabel:c.apps[x.appid]?.dateLabel||x.dateLabel})).filter(x=>x.comingSoon!==false);
 return {...c,upcoming,settings,watchlist:settings.watchlist.map(w=>({...w,...(c.apps[w.appid]||{}),target:w.target,alert:c.alerts[w.appid]||null}))};
}
const freshCheck=(c,key,now)=>c.checks[key]?.status==='ok'&&now-Date.parse(c.checks[key].lastSuccess)<3*3600000;
const embed=(title,desc,link,color,fields=[])=>({title:str(title,256),description:str(desc,2000),url:link,color,author:{name:'Gaming Command Center'},fields:fields.map(f=>({name:str(f.name,256),value:str(f.value,1024)})),footer:{text:'Gaming Rewards • Command Center'},timestamp:iso()});
export function centerQueue(m,settings,now=Date.now()){
 const c=centerState(m),rows=[],add=(key,title,desc,link,color,fields=[])=>{const k='center:'+key;if(!m.reminders?.[k])rows.push({kind:'center',game:{name:'Command Center'},key:k,embed:embed(title,desc,link,color,fields)})};
 if(settings.notifications.freeGames)for(const [store,deals] of Object.entries(c.deals)){if(!freshCheck(c,store,now))continue;for(const d of deals){if(!d.free||d.upcoming||d.end&&Date.parse(d.end)<=now)continue;const k='free:'+d.id+':'+(d.end||'unknown');add(k,'🎁 Gratis winkelactie · '+d.title,store==='Steam'?'Prijs € 0 in de winkel. Controleer of dit een permanente claim of tijdelijke gratis toegang is.':'Gratis volgens de winkel; controleer de claimvoorwaarden.',d.link,0x63dbaa,[{name:'Winkel',value:store},{name:'Einde',value:d.end?'<t:'+Math.floor(Date.parse(d.end)/1000)+':F>':'Niet gemeld'}])}}
 if(settings.notifications.priceAlerts)for(const w of settings.watchlist){const a=c.alerts[w.appid],v=c.apps[w.appid];if(num(w.target)&&a?.below&&a.episode&&v&&freshCheck(c,'app:'+w.appid,now))add('price:'+w.appid+':'+a.episode,'💸 Prijsalert · '+v.title,'Je ingestelde doelprijs is bereikt.',v.link,0x63dbaa,[{name:'Huidige prijs',value:'€ '+v.price.toFixed(2)},{name:'Doelprijs',value:'€ '+w.target.toFixed(2)}])}
 if(settings.notifications.releaseAlerts)for(const w of settings.watchlist){const v=c.apps[w.appid];if(!v?.comingSoon||!v.date||!freshCheck(c,'app:'+w.appid,now))continue;const days=(Date.parse(v.date+'T00:00:00Z')-now)/86400000;if(days>=-1&&days<=7)add('release:'+w.appid+':'+v.date,'📅 Release nadert · '+v.title,'Steam vermeldt '+v.dateLabel+'. Exacte releasetijd is niet bevestigd.',v.link,0x60a5fa)}
 if(settings.notifications.gameNews)for(const n of c.news){if(n.eligible&&now-Date.parse(n.date)<7*86400000&&freshCheck(c,'news:'+n.appid,now))add('news:'+n.id,'📰 '+n.game+' · '+n.kind,n.title,n.link,0xa78bfa)}
 return rows;
}
const xml=s=>String(s??'').replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[x]));
function rss(title,base,path,rows){return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>'+xml(title)+'</title><link>'+xml(base+'/'+path)+'</link><description>'+xml(title)+'</description><language>nl</language>'+rows.map(r=>'<item><title>'+xml(r.title)+'</title><link>'+xml(r.link)+'</link><guid isPermaLink="false">'+xml(r.id)+'</guid><pubDate>'+new Date(r.date||iso()).toUTCString()+'</pubDate><description>'+xml(r.description)+'</description></item>').join('')+'</channel></rss>'}
export async function buildCenter(out,base,publicData){
 const c=publicData,rows=Object.entries(c.deals).flatMap(([store,items])=>items.filter(d=>!d.upcoming&&(!d.end||Date.parse(d.end)>Date.now())).map(d=>({id:'deal:'+d.id+':'+d.price,title:'['+store+'] '+d.title+' — € '+d.price.toFixed(2),link:d.link,date:c.checks[store]?.lastSuccess||c.updated,description:'Winkelprijs in EUR; controleer actuele voorwaarden.'})));
 const news=c.news.map(n=>({...n,id:'center:'+n.id,title:'['+n.game+'] '+n.title,description:n.kind}));
 const releases=c.upcoming.map(r=>({id:'release:'+r.appid+':'+(r.date||'unknown'),title:r.title+' — '+r.dateLabel,link:r.link,date:c.updated,description:'Steam, geplande release; datum kan wijzigen.'}));
 for(const [path,title,items] of [['deals','Game Deals',rows],['releases','Release Radar',releases],['news','Game Nieuws',news],['center','Gaming Command Center',[...rows,...releases,...news]]]){await mkdir(new URL(path+'/',out),{recursive:true});let output=rss(title,base,path,items);if(path==='center'){const reward=await readFile(new URL('all/rss.xml',out),'utf8');const rewardItems=[...reward.matchAll(/<item>[\s\S]*?<\/item>/g)].map(m=>m[0]).join('');output=output.replace('</channel>',rewardItems+'</channel>')}await writeFile(new URL(path+'/rss.xml',out),output)}
}
