// Run only on your own computer, NOT in a public GitHub workflow.
import {writeFile} from 'node:fs/promises';
const key=process.env.STEAM_API_KEY,steamid=process.env.STEAM_ID;
if(!key||!/^\d{17}$/.test(steamid||'')){console.error('Set STEAM_API_KEY and STEAM_ID in your local environment. See INSTALL-COMMAND-CENTER.md.');process.exit(1)}
const arg=process.argv.find(a=>a.startsWith('--achievements='))?.split('=')[1]||'';
const ids=new Set(arg.split(',').filter(x=>/^\d{1,10}$/.test(x)));
const all=process.argv.includes('--all-achievements');
const api=async(path,params)=>{const u=new URL('https://api.steampowered.com/'+path+'/');for(const [k,v] of Object.entries({key,steamid,...params}))u.searchParams.set(k,v);let r;try{r=await fetch(u,{signal:AbortSignal.timeout(20000),redirect:'error'})}catch{throw Error('Steam verbinding mislukt')}if(!r.ok)throw Error('Steam HTTP '+r.status);return r.json()};
try{
 const res=await api('IPlayerService/GetOwnedGames/v1',{include_appinfo:1,include_played_free_games:1});
 if(!Array.isArray(res.response?.games)&&res.response?.game_count!==0)throw Error('Steam heeft geen zichtbare games teruggegeven; controleer je game details en API-toegang.');
 const games=(res.response.games||[]).map(g=>({appid:String(g.appid),name:g.name||'Steam '+g.appid,minutes:Number(g.playtime_forever)||0,recentMinutes:Number(g.playtime_2weeks)||0,achievements:null}));
 const selected=games.filter(g=>all||ids.has(g.appid));if(selected.length>100)throw Error('Maximaal 100 achievement-apps per run; gebruik --achievements= met een selectie.');
 for(const g of selected){try{const r=await api('ISteamUserStats/GetPlayerAchievements/v1',{appid:g.appid,l:'english'});if(r.playerstats?.success&&Array.isArray(r.playerstats.achievements))g.achievements=r.playerstats.achievements.map(a=>({id:String(a.apiname),name:a.name||a.apiname,unlocked:a.achieved===1,description:a.description||''}));}catch(e){console.warn(g.name+': achievements niet beschikbaar ('+e.message+')')}await new Promise(r=>setTimeout(r,350))}
 const name='steam-library-private.json';await writeFile(name,JSON.stringify({format:'gaming-command-steam-v1',exportedAt:new Date().toISOString(),games},null,2),{flag:'w',mode:0o600});console.log(games.length+' games opgeslagen in '+name+'. Importeer uitsluitend lokaal in het dashboard. Upload dit bestand niet naar GitHub.');
}catch(e){console.error(e.message);process.exitCode=1}
