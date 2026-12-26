/* v5.2 Animated UI. No tracker state, networking, account data or webhook access. */
const root=document.documentElement;
const content=document.querySelector('#content');
const prefKey='gaming-command-motion-v5.2';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const fine=matchMedia('(hover: hover) and (pointer: fine)');
let preference=true;
try{preference=localStorage.getItem(prefKey)!=='off'}catch{}
const active=()=>preference&&!reduced.matches&&document.visibilityState!=='hidden';
const cardSelector='.module-card,.gamecard,.market-card,.codecard,.dropcard,.personal-card,.achievement-card,.stat';
const ambient=document.createElement('div');
ambient.className='ui-ambient';
ambient.setAttribute('aria-hidden','true');
const mouseGlow=document.createElement('div');
mouseGlow.className='ui-cursor-glow';
ambient.append(mouseGlow);
document.body.prepend(ambient);

let activeCard=null,pointerFrame=0,pointerEvent=null,transitionTimer=0,previousRoute=null;
const counterFrames=new Map();
let seenStats=new WeakSet(),seenBars=new WeakSet();
const recentNumbers=new Map();
let progressObserver=null;
const bursts=new Set();

function stopPointer(){
 if(pointerFrame)cancelAnimationFrame(pointerFrame);
 pointerFrame=0;pointerEvent=null;
 activeCard?.classList.remove('ui-pointer-active');
 activeCard=null;mouseGlow.classList.remove('is-visible');
}
function stopMotion(){
 stopPointer();
 for(const [el,state] of counterFrames){cancelAnimationFrame(state.frame);state.display.textContent=state.final}
 counterFrames.clear();
 for(const b of bursts)b.remove();
 bursts.clear();
 progressObserver?.disconnect();
 progressObserver=null;
 content?.classList.remove('ui-view-enter');
 if(transitionTimer)clearTimeout(transitionTimer);
 transitionTimer=0;
}
const motionEnglish=()=>document.documentElement.lang==='en';
function syncControls(){
 const on=active(),en=motionEnglish(),label=preference?(en?'On':'Aan'):(en?'Off':'Uit');
 for(const b of document.querySelectorAll('[data-motion-toggle]')){
  const labelEl=b.querySelector('[data-aurora-motion-label]');if(labelEl)labelEl.textContent=(en?'Animations: ':'Animaties: ')+label;else b.textContent=(en?'Animations: ':'Animaties: ')+label;
  b.setAttribute('aria-pressed',String(preference));
  const tip=preference?(en?'Disable animations':'Animaties uitschakelen'):(en?'Enable animations':'Animaties inschakelen');b.setAttribute('aria-label',tip);b.setAttribute('data-aurora-tip',tip);
 }
 const note=document.querySelector('#ui-motion-note');
 if(note)note.textContent=en?(reduced.matches?'Your system requests reduced motion. Animated effects remain off.':on?'Hover and card animations are active. Your choice is saved locally.':'Extra motion is disabled. Your choice is saved locally.'):reduced.matches?'Je systeem vraagt om minder beweging. Bewegende effecten blijven daarom uit.':on?'Hover, aftel- en kaartanimaties zijn actief. Je keuze wordt lokaal bewaard.':'De extra bewegingen zijn uitgeschakeld. Je keuze wordt lokaal bewaard.';
}
function applyPreference(){
 root.dataset.motion=active()?'on':preference&&!reduced.matches&&document.visibilityState==='hidden'?'paused':'off';
 if(!active())stopMotion();
 syncControls();
}
function toggleMotion(){
 preference=!preference;
 try{localStorage.setItem(prefKey,preference?'on':'off')}catch{}
 applyPreference();
 if(active())scanAnimations(false);
}
function route(){return location.hash.slice(1)||'home'}
function settingsPanel(){
 if(!content||route()!=='settings'||content.querySelector('.ui-motion-panel'))return;
 const section=document.createElement('section');
 section.className='surface ui-motion-panel';
 section.innerHTML=motionEnglish()?'<div class="sectiontop"><div><h3>Animations &amp; effects</h3><p class="muted">Enable or disable ambient animations, hover glow, confetti and other movement.</p></div><button type="button" class="secondary ui-motion-switch" data-motion-toggle aria-pressed="false">Animations</button></div><small class="ui-motion-note" id="ui-motion-note"></small>':'<div class="sectiontop"><div><h3>Animaties &amp; effecten</h3><p class="muted">Schakel de achtergrondanimatie, hover glow, confetti en andere bewegende effecten in of uit.</p></div><button type="button" class="secondary ui-motion-switch" data-motion-toggle aria-pressed="false">Animaties</button></div><small class="ui-motion-note" id="ui-motion-note"></small>';
 content.prepend(section);syncControls();
}
// Use an accessible final value while the purely visual number counts up.
function numberParts(s){
 const m=s.match(/^([0-9]+(?:[.,][0-9]+)?)(.*)$/);
 if(!m)return null;
 const n=Number(m[1].replace(',','.')),decimal=m[1].includes('.')?'.':m[1].includes(',')?',':'',digits=decimal?m[1].split(decimal)[1].length:0;
 if(!Number.isFinite(n)||digits>4||n>1e9)return null;
 return {value:n,suffix:m[2],decimal,digits};
}
function formatted(n,p){let x=n.toFixed(p.digits);if(p.decimal===',')x=x.replace('.',',');return x+p.suffix}
function animateCounters(newRoute){
 if(!active()||!content)return;
 for(const el of content.querySelectorAll('.stat strong')){
  if(seenStats.has(el))continue;seenStats.add(el);
  const final=el.textContent.trim(),p=numberParts(final);
  const label=el.parentElement?.querySelector('span')?.textContent?.trim()||'';
  const key=route()+':'+label,old=recentNumbers.get(key);
  if(p)recentNumbers.set(key,p.value);
  if(!p||p.value===0||(!newRoute&&old===p.value))continue;
  const from=newRoute?0:(old??0);
  const display=document.createElement('span');
  display.className='ui-counter-display';display.setAttribute('aria-hidden','true');display.textContent=formatted(from,p);
  const screen=document.createElement('span');screen.className='ui-sr-only';screen.textContent=final;
  el.replaceChildren(display,screen);
  const state={display,final,frame:0};counterFrames.set(el,state);
  const start=performance.now(),duration=600;
  const step=now=>{
   if(!el.isConnected||!active()){display.textContent=final;counterFrames.delete(el);return}
   const t=Math.max(0,Math.min(1,(now-start)/duration)),ease=1-Math.pow(1-t,3);
   display.textContent=t>=1?final:formatted(from+(p.value-from)*ease,p);
   if(t<1)state.frame=requestAnimationFrame(step);else counterFrames.delete(el);
  };
  state.frame=requestAnimationFrame(step);
 }
}
function animateBar(el){if(!active()||!el.isConnected)return;el.classList.add('ui-progress-in')}
function animateBars(){
 if(!active()||!content)return;
 if('IntersectionObserver' in window&&!progressObserver){
  progressObserver=new IntersectionObserver(entries=>{
   for(const e of entries)if(e.isIntersecting){progressObserver?.unobserve(e.target);animateBar(e.target)}
  },{threshold:.12});
 }
 for(const i of content.querySelectorAll('.progressbar i,.stat-bar i,.price-bar i')){
  if(seenBars.has(i))continue;seenBars.add(i);
  if(progressObserver)progressObserver.observe(i);else animateBar(i);
 }
}
function scanAnimations(newRoute){
 if(!content)return;
 settingsPanel();
 if(!active())return;
 animateCounters(newRoute);animateBars();
 if(newRoute){
  content.classList.remove('ui-view-enter');
  // Force style resolution only on navigation, not on countdown or filter updates.
  void content.offsetWidth;
  content.classList.add('ui-view-enter');
  if(transitionTimer)clearTimeout(transitionTimer);
  transitionTimer=setTimeout(()=>{content.classList.remove('ui-view-enter');transitionTimer=0},380);
 }
}
function contentChanged(){
 const nowRoute=route();
 // Ignore the initial loading message; wait until the tracker has rendered a route.
 if(!content?.querySelector('.surface,.stats,.market-grid,.games,.codegrid,.dropgrid,.module-grid,.personal-grid'))return;
 const newRoute=previousRoute!==nowRoute;
 previousRoute=nowRoute;
 scanAnimations(newRoute);
}
if(content){
 const observer=new MutationObserver(records=>{
  // The settings panel is inserted by this module; don't trigger a second render loop.
  if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>!(n.nodeType===1&&n.classList.contains('ui-motion-panel')))))contentChanged();
 });
 observer.observe(content,{childList:true});
 contentChanged();
}
document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-motion-toggle]');
 if(button){toggleMotion();return}
 const star=e.target.closest?.('button[data-favorite]');
 if(star&&star.getAttribute('aria-pressed')==='false')burst(star,'favorite');
},true);
document.addEventListener('change',e=>{
 const checkbox=e.target;
 if(checkbox.matches?.('input[data-claim],input[data-ach-id]')&&checkbox.checked)burst(checkbox,'claim');
},true);
function burst(anchor,kind){
 if(!active()||!anchor.isConnected||bursts.size>=4)return;
 const rect=anchor.getBoundingClientRect();
 const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
 if(!rect.width||!rect.height||x<0||y<0||x>innerWidth||y>innerHeight)return;
 const container=document.createElement('div');
 container.className='ui-burst';container.setAttribute('aria-hidden','true');
 container.style.left=x+'px';container.style.top=y+'px';
 const colors=['#a78bfa','#4ade80','#60a5fa','#fbbf24','#f472b6'];
 const count=kind==='favorite'?8:15;
 for(let i=0;i<count;i++){
  const p=document.createElement('i'),angle=(i/count)*Math.PI*2+(Math.random()-.5)*.24,magnitude=(kind==='favorite'?36:55)+Math.random()*40;
  p.style.setProperty('--dx',(Math.cos(angle)*magnitude).toFixed(1)+'px');
  p.style.setProperty('--dy',(Math.sin(angle)*magnitude-13).toFixed(1)+'px');
  p.style.setProperty('--spin',(Math.random()*440-220).toFixed(0)+'deg');
  p.style.setProperty('--particle',kind==='favorite'?'#fbbf24':colors[i%colors.length]);
  container.append(p);
 }
 if(kind==='favorite'){const star=document.createElement('span');star.className='ui-burst-star';star.textContent='★';container.append(star)}
 document.body.append(container);bursts.add(container);
 setTimeout(()=>{container.remove();bursts.delete(container)},820);
}
function onPointer(e){
 if(!active()||!fine.matches||e.pointerType==='touch')return;
 pointerEvent=e;
 if(pointerFrame)return;
 pointerFrame=requestAnimationFrame(()=>{
  pointerFrame=0;const ev=pointerEvent;pointerEvent=null;
  if(!ev||!active()||!fine.matches)return;
  mouseGlow.style.transform='translate3d('+(ev.clientX-220)+'px,'+(ev.clientY-220)+'px,0)';
  mouseGlow.classList.add('is-visible');
  const card=ev.target.closest?.(cardSelector);
  if(card!==activeCard){activeCard?.classList.remove('ui-pointer-active');activeCard=card||null;activeCard?.classList.add('ui-pointer-active')}
  if(activeCard?.isConnected){const r=activeCard.getBoundingClientRect();activeCard.style.setProperty('--ui-pointer-x',(ev.clientX-r.left)+'px');activeCard.style.setProperty('--ui-pointer-y',(ev.clientY-r.top)+'px')}
 });
}
document.addEventListener('pointermove',onPointer,{passive:true});
document.addEventListener('pointerout',e=>{if(!e.relatedTarget)stopPointer()},{passive:true});
window.addEventListener('blur',stopPointer);
document.addEventListener('visibilitychange',()=>{applyPreference();if(active())scanAnimations(false)});
function watchMedia(query,fn){if(query.addEventListener)query.addEventListener('change',fn);else query.addListener?.(fn)}
watchMedia(reduced,()=>{applyPreference();if(active())scanAnimations(false)});
watchMedia(fine,()=>{if(!fine.matches)stopPointer()});
applyPreference();

document.addEventListener('gaming-language-change',()=>{syncControls()});
