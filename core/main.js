// Nutty Audiobooks desktop: an unofficial, personal desktop window for https://nutty-audiobooks.app
// It loads the real site (your account, Premium, downloads and read-along all come from the site itself).
const { app, BrowserWindow, Menu, Tray, shell, nativeImage, nativeTheme, session, ipcMain, dialog } = require('electron');
const { DiscordPresence } = require('./discord');
const path = require('path');
const fs = require('fs');

const SITE = process.env.NUTTY_URL || 'https://nutty-audiobooks.app';
const IS_MAC = process.platform === 'darwin';
const START = SITE + '/home';
const SITE_HOST = new URL(SITE).hostname;

// Hosts allowed to open inside the app window (the site itself plus common sign-in / checkout pages).
// Anything else opens in your normal browser.
const INSIDE = [SITE_HOST, 'accounts.google.com', 'discord.com', 'appleid.apple.com', 'checkout.stripe.com', 'billing.stripe.com', 'js.stripe.com', 'hooks.stripe.com', 'www.paypal.com'];
const isInside = (u) => {
  try {
    const { hostname, protocol } = new URL(u);
    if (protocol !== 'https:' && !(protocol === 'http:' && hostname === 'localhost')) return false;
    return INSIDE.some((h) => hostname === h || hostname.endsWith('.' + h));
  } catch { return false; }
};
const isSite = (u) => { try { const h = new URL(u).hostname; return h === SITE_HOST || h.endsWith('.' + SITE_HOST); } catch { return false; } };

// ---------- saved settings ----------
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
let state = { width: 1280, height: 820, maximized: false, lastUrl: START, closeToTray: true, zoom: 0, discord: {} };
const dcfg = () => ({ enabled: false, appId: '', show: 'name', showPaused: false, button: true, ...(state.discord || {}) });
function loadState() { try { state = { ...state, ...JSON.parse(fs.readFileSync(stateFile(), 'utf8')) }; } catch {} }
let saveTimer;
function saveState() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch {} }, 400); }

let win = null, tray = null, quitting = false, playing = false, poller = null, presenceTimer = null;
const ICON = path.join(__dirname, 'assets', 'icon.png');
const img = (n) => nativeImage.createFromPath(path.join(__dirname, 'assets', n));

// ---------- only one copy of the app ----------
if (!app.requestSingleInstanceLock()) { app.quit(); }
else app.on('second-instance', () => showWindow());

app.setAppUserModelId('app.nutty-audiobooks.desktop');

function showWindow() { if (!win) return createWindow(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// Small helpers run inside the page to control whatever audio element the site's player uses.
const mediaJS = {
  toggle: `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(!a)return null;a.paused?a.play():a.pause();return !a.paused})()`,
  back: `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(a)a.currentTime=Math.max(0,a.currentTime-10)})()`,
  fwd: `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(a)a.currentTime=a.currentTime+10})()`,
  status: `(()=>{try{window.__nd&&window.__nd.apply&&window.__nd.apply()}catch(e){}const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);return {has:!!a,playing:!!a&&!a.paused,h:window.__nd&&window.__nd.h,sx:window.__nd&&window.__nd.sx}})()`,
};
const run = (js) => (win && !win.isDestroyed() ? win.webContents.executeJavaScript(js, true).catch(() => null) : Promise.resolve(null));

// ---------- Spotify-style title bar ----------
// The Windows title bar is hidden; the site's own top bar becomes the draggable bar and the
// minimise / maximise / close buttons are drawn into its right end.
const BAR_CSS = `
[data-nd-bar]{-webkit-app-region:drag}
[data-nd-bar] a,[data-nd-bar] button,[data-nd-bar] input,[data-nd-bar] select,[data-nd-bar] textarea,
[data-nd-bar] [role=button],[data-nd-bar] [role=search],[data-nd-bar] [role=menu],[data-nd-bar] [tabindex]{-webkit-app-region:no-drag}
[role=dialog],dialog,[aria-modal=true],[data-nd-ov]{-webkit-app-region:no-drag}
/* overlay scrollbar: the page's own scrollbar is hidden so everything reaches the window edge */
html{scrollbar-width:none !important}
html::-webkit-scrollbar{display:none !important;width:0 !important}
#nd-sb{position:fixed;right:0;width:14px;z-index:110;opacity:0;transition:opacity .35s;-webkit-app-region:no-drag}
#nd-sb.show,#nd-sb:hover,#nd-sb.drag{opacity:1;transition-duration:.1s}
#nd-sb i{position:absolute;top:0;right:3px;width:6px;border-radius:6px;background:rgba(255,255,255,.38);transition:width .15s,background-color .15s}
#nd-sb:hover i,#nd-sb.drag i{width:9px;background:rgba(255,255,255,.55)}
/* read-along full window: the side panel fills the window over a blurred cover of the book */
#nd-ra-btn{position:absolute;right:16px;bottom:16px;z-index:30;width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(20,20,20,.72);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0;backdrop-filter:blur(12px);-webkit-app-region:no-drag;transition:background-color .15s,transform .15s}
#nd-ra-btn:hover{background:rgba(60,60,60,.85);transform:scale(1.05)}
#nd-ra-btn:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media (min-width:1024px){
  .nd-ra-full .nk-np{left:var(--sidebar-w,0px) !important;right:0 !important;width:auto !important;top:var(--topbar-size,60px) !important;z-index:90 !important;background:rgba(0,0,0,.32) !important;border:0 !important;border-radius:0 !important;isolation:isolate;overflow:hidden !important;animation:none !important}
  .nd-ra-full .nk-np::before{content:"";position:absolute;inset:-90px;z-index:-2;background:var(--nd-cover,none) center/cover no-repeat;filter:blur(72px) saturate(1.45) brightness(.55);transform:scale(1.12)}
  .nd-ra-full .nk-np::after{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse at 50% 30%,rgba(0,0,0,.05),rgba(0,0,0,.55))}
  .nd-ra-full .nk-np [class*="nk-np__"],.nd-ra-full .nk-np .nk-ra,.nd-ra-full .nk-np .nk-plist{background-color:transparent !important}
  .nd-ra-full .nk-np__tabs{background:rgba(0,0,0,.22) !important;backdrop-filter:blur(18px);justify-content:center}
  .nd-ra-full .nk-np .nk-ra__lines{max-width:880px;margin-inline:auto !important;padding-inline:40px !important;font-size:calc(24px * var(--cue-scale,1)) !important;line-height:1.5}
  .nd-ra-full .nk-np .nk-plist,.nd-ra-full .nk-np__hero,.nd-ra-full .nk-np__head{max-width:880px;margin-inline:auto}
  .nd-ra-full #nd-np-grip{display:none}
  .nd-ra-full.nd-has-side .nk-np{padding-right:var(--nd-side-w,360px) !important}
  .nd-ra-full.nd-has-side #nd-ra-btn{right:calc(var(--nd-side-w,360px) + 16px)}
  .nd-ra-full .nd-hide{display:none !important}
  .nd-ra-full .nk-np,.nd-ra-full .nk-np *{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent}
  .nd-ra-full.nd-has-side #nd-side{display:flex}
  .nd-ra-full .nk-sidebar{z-index:95 !important}
}
/* full-window read-along: Up next / Chapters column on the right */
#nd-side{display:none;flex-direction:column;position:absolute;top:0;right:0;bottom:0;width:var(--nd-side-w,360px);z-index:25;border-left:1px solid rgba(255,255,255,.08);background:rgba(0,0,0,.24);backdrop-filter:blur(18px);color:#e4e4e7;font:14px/1.4 interExt,inter,"Segoe UI",system-ui,sans-serif}
#nd-side .tabs{display:flex;gap:8px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.08)}
#nd-side .tabs button{height:34px;padding:0 15px;border-radius:17px;border:0;background:rgba(255,255,255,.06);color:#d4d4d8;font:600 14px interExt,inter,"Segoe UI",sans-serif;cursor:pointer}
#nd-side .tabs button:hover{background:rgba(255,255,255,.12)}
#nd-side .tabs button.on{background:#fff;color:#000}
#nd-side .list{flex:1;overflow:auto;padding:8px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent}
#nd-side .row{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;text-align:left;padding:10px 10px;border-radius:8px;border:0;background:none;color:#d4d4d8;cursor:pointer;font:14px/1.35 interExt,inter,"Segoe UI",sans-serif}
#nd-side .row:hover{background:rgba(255,255,255,.08)}
#nd-side .row.cur{background:rgba(255,255,255,.15);color:#fff;font-weight:600}
#nd-side .row .n{color:#8b8b93;font-size:12px;text-align:center;font-variant-numeric:tabular-nums}
#nd-side .row.cur .n{color:#fff}
#nd-side .row small{color:#9a9aa3;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
#nd-side .row .tt{overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#nd-side .row.locked{opacity:.55}
#nd-side .empty{padding:28px 16px;color:#9a9aa3;text-align:center}
/* word-by-word read-along: the active sentence dims and words light up as they're read */
.nd-wbw-active .nk-ra__line[data-active]{color:rgba(255,255,255,.42) !important}
::highlight(nd-spoken){color:#fff}
::highlight(nd-word){color:#fff;background-color:rgba(255,255,255,.16)}
/* the top bar and everything it opens (account menu, notifications, search) stay above the app's additions */
.nk-topbar{z-index:125 !important}
.nk-menu,.nk-notepop,.nk-search-panel,.nk-sheet,[role=dialog],[role=menu],[role=listbox],[aria-modal=true]{z-index:2147483000 !important}
/* search box centred in the window, like Spotify */
@media (min-width:1024px){
  .nk-topbar__search{position:absolute !important;top:50% !important;left:calc(50vw - var(--nd-tb-left,0px)) !important;transform:translate(-50%,-50%) !important;width:min(480px,calc(100vw - var(--nd-tb-left,0px) - 520px)) !important;max-width:none !important;margin:0 !important}
}
/* desktop-app section in the profile dropdown */
#nd-acct{border-top:1px solid var(--rule-edge,#383838);margin-top:6px;padding-top:6px}
#nd-acct .nd-acct-head{padding:6px 12px 4px;font-size:11px;letter-spacing:.02em;color:var(--ink-3,#808080)}
#nd-acct .nd-acct-item{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:36px;padding:8px 12px;border-radius:6px;text-align:left;background:none;border:0;color:inherit;font:inherit;font-size:14px;cursor:pointer}
#nd-acct .nd-acct-item:hover,#nd-acct .nd-acct-item:focus-visible{background:var(--hover-fill,#ffffff0f);outline:none}
#nd-acct .nd-acct-item small{color:var(--ink-3,#808080);font-size:11px}
/* macOS: room for the red/yellow/green buttons above the sidebar, and that strip drags the window */
.nd-mac .nk-sidebar{padding-top:50px !important}
.nd-mac .nk-sidebar::before{content:"";position:absolute;top:0;left:0;right:0;height:44px;-webkit-app-region:drag;z-index:1}
.nd-mac #nd-strip{left:80px}
/* the sidebar never scrolls sideways */
.nk-sidebar{overflow-x:hidden !important}
/* the Nutty Audiobooks logo/name doesn't navigate in the app */
.nk-sidebar__brand{pointer-events:none !important;cursor:default !important}
/* resizable side panel (Up next / Chapters / Read-along) */
#nd-np-grip{position:absolute;left:0;top:0;bottom:0;width:8px;cursor:col-resize;z-index:20;-webkit-app-region:no-drag;touch-action:none}
#nd-np-grip::after{content:"";position:absolute;left:2px;top:0;bottom:0;width:2px;background:transparent;transition:background .15s}
#nd-np-grip:hover::after,.nd-resizing #nd-np-grip::after{background:rgba(255,255,255,.35)}
.nd-resizing,.nd-resizing *{cursor:col-resize !important;user-select:none !important}
.nd-resizing .nk-np,.nd-resizing .nk-main,.nd-resizing .nk-topbar{transition:none !important}
/* keep Nutty's top bar one piece across the window when the side panel (up next / read-along) is open */
@media (min-width:1024px){.nk-topbar{right:0 !important}.nk-np{top:var(--topbar-size,60px) !important}}
#nd-strip{position:fixed;top:0;left:0;right:0;height:var(--nd-h,36px);-webkit-app-region:drag;z-index:2147483646}
#nd-menu{position:fixed;z-index:2147483647;width:36px;height:36px;border-radius:50%;border:0;padding:0;margin:0;background:transparent;color:#d4d4d8;display:grid;place-items:center;cursor:pointer;-webkit-app-region:no-drag}
#nd-menu:hover{background:rgba(255,255,255,.1);color:#fff}
#nd-menu:focus-visible{outline:2px solid #e8a15f;outline-offset:1px}
`;
const BAR_JS = `(()=>{
const W=window;W.__nd=W.__nd||{};
const gap=()=>{const o=navigator.windowControlsOverlay;if(o&&o.visible){const r=o.getTitlebarAreaRect();return Math.max(0,innerWidth-(r.x+r.width))}return ${process.platform === 'win32' ? 140 : 0}};
const find=()=>{const tb=document.querySelector('.nk-topbar');if(tb){const r=tb.getBoundingClientRect();if(r.height>=36&&r.top<=2&&r.width>=innerWidth*.4)return tb}
  const s=document.querySelector('button[aria-label="Search books"],button[aria-label*="search" i],input[type=search],input[placeholder*="Search" i]');let el=s;
  while(el&&el!==document.body){const r=el.getBoundingClientRect();if(r.top<=2&&r.height>=36&&r.height<=120&&r.width>=innerWidth*.5)return el;el=el.parentElement}return null};
// read-along full window
const RA_EXPAND='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
const RA_SHRINK='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>';
const raOn=()=>document.documentElement.classList.contains('nd-ra-full');
function coverUrl(){const md=navigator.mediaSession&&navigator.mediaSession.metadata;let src='';
  if(md&&md.artwork&&md.artwork.length){const a=[...md.artwork].filter(x=>x.src).sort((x,y)=>(parseInt(y.sizes)||0)-(parseInt(x.sizes)||0))[0];src=a?a.src:''}
  if(!src){const im=document.querySelector('.nk-bar__cover img,.nk-np img,.nk-mini__cover img');src=im?(im.currentSrc||im.src||''):''}
  return src}
function syncCover(){const src=coverUrl();const r=document.documentElement;const v=src?'url("'+src.split('"').join('%22').split(String.fromCharCode(92)).join('')+'")':'none';if(r.style.getPropertyValue('--nd-cover')!==v)r.style.setProperty('--nd-cover',v)}
function setRaFull(on){const r=document.documentElement;
  if(on){if(!document.querySelector('.nk-np'))return;syncCover();r.classList.add('nd-ra-full');
    const tab=[...document.querySelectorAll('.nk-np button,.nk-np [role=tab]')].find(b=>(b.textContent||'').trim().toLowerCase()==='read-along');
    if(tab&&tab.getAttribute('aria-selected')!=='true'&&!tab.matches('[data-active],[aria-pressed=true]'))tab.click()}
  else r.classList.remove('nd-ra-full','nd-has-side');
  W.__nd.sideKey='';try{renderSide()}catch(e){}
  const b=document.getElementById('nd-ra-btn');if(b){b.innerHTML=raOn()?RA_SHRINK:RA_EXPAND;b.title=raOn()?'Exit full window (Esc)':'Read-along full window';b.setAttribute('aria-label',b.title)}}
W.__nd.toggleRaFull=()=>{if(!document.querySelector('.nk-np')){const ub=document.querySelector('.nk-bar button[aria-label*="Read-along" i],.nk-bar button[aria-label="Up next"]');if(ub)ub.click();setTimeout(()=>setRaFull(true),400);return}setRaFull(!raOn())};
// read Nutty's own player data (parts list, chapter markers) from its components
function ndCtx(){const np=document.querySelector('.nk-np');if(!np)return null;
  const k=Object.keys(np).find(x=>x.indexOf('__reactFiber$')===0);if(!k)return null;
  const out={};let f=np[k];
  const take=o=>{if(!o||typeof o!=='object')return;
    if(!out.engine&&o.engine&&typeof o.engine.seekTo==='function')out.engine=o.engine;
    if(!out.engine&&Array.isArray(o.chapterMarks)&&typeof o.seekTo==='function')out.engine=o;
    if(!out.parts&&Array.isArray(o.chapters)&&typeof o.onPlayPart==='function'){out.parts=o.chapters;out.playPart=o.onPlayPart}
    if(!out.track&&o.track&&o.track.chapterId)out.track=o.track};
  for(let i=0;f&&i<250&&!(out.engine&&out.parts&&out.track);i++,f=f.return){const p=f.memoizedProps;if(p){take(p);take(p.value)}}
  return out.engine||out.parts?out:null}
const fmtT=t=>{t=Math.max(0,Math.floor(t||0));const h=Math.floor(t/3600),m=Math.floor(t%3600/60),x=String(t%60).padStart(2,'0');return h?h+':'+String(m).padStart(2,'0')+':'+x:m+':'+x};
const fmtMin=m=>{m=Math.round(m||0);return m>=60?Math.floor(m/60)+'h '+(m%60)+'m':m+'m'};
function sideRow(n,title,meta,cur,locked,onClick){const b=document.createElement('button');b.type='button';b.className='row'+(cur?' cur':'')+(locked?' locked':'');
  const a=document.createElement('span');a.className='n';a.textContent=n;const t=document.createElement('span');t.className='tt';t.textContent=title;
  const m=document.createElement('small');m.textContent=meta;b.append(a,t,m);b.addEventListener('click',onClick);return b}
function renderSide(){const np=document.querySelector('.nk-np');const r=document.documentElement;
  if(!np||!raOn()){r.classList.remove('nd-has-side');return}
  const ctx=ndCtx();if(!ctx){r.classList.remove('nd-has-side');return}
  r.classList.add('nd-has-side');
  let side=np.querySelector('#nd-side');
  if(!side){side=document.createElement('div');side.id='nd-side';
    const tabs=document.createElement('div');tabs.className='tabs';
    for(const [id,label] of [['queue','Up next'],['chapters','Chapters']]){const b=document.createElement('button');b.type='button';b.dataset.t=id;b.textContent=label;
      b.addEventListener('click',()=>{W.__nd.sideTab=id;W.__nd.sideKey='';renderSide()});tabs.appendChild(b)}
    const list=document.createElement('div');list.className='list';side.append(tabs,list);np.appendChild(side)}
  const marks=(ctx.engine&&Array.isArray(ctx.engine.chapterMarks))?ctx.engine.chapterMarks:[];
  if(!W.__nd.sideTab)W.__nd.sideTab=marks.length>1?'chapters':'queue';
  const tab=W.__nd.sideTab;for(const b of side.querySelectorAll('.tabs button'))b.classList.toggle('on',b.dataset.t===tab);
  const a=document.querySelector('audio');const now=a?a.currentTime:0;
  const parts=ctx.parts||[];const curPart=ctx.track?ctx.track.chapterId:null;
  let curMark=-1;for(let i=0;i<marks.length;i++){if(marks[i].t<=now+0.5)curMark=i;else break}
  const key=tab+'|'+curPart+'|'+parts.length+'|'+marks.length+'|'+(tab==='chapters'?curMark:'');
  if(W.__nd.sideKey===key)return;W.__nd.sideKey=key;
  const list=side.querySelector('.list');list.textContent='';
  if(tab==='chapters'){
    if(marks.length<1){const e=document.createElement('div');e.className='empty';e.textContent='No chapter markers for this part.';list.appendChild(e)}
    marks.forEach((mk,i)=>list.appendChild(sideRow(i+1,mk.title||('Chapter '+(i+1)),fmtT(mk.t),i===curMark,false,()=>{try{ctx.engine.seekTo(mk.t)}catch(e){}W.__nd.sideKey='';setTimeout(renderSide,150)})));
  }else{
    if(!parts.length){const e=document.createElement('div');e.className='empty';e.textContent='Nothing up next.';list.appendChild(e)}
    parts.forEach((p,i)=>list.appendChild(sideRow(i+1,p.title||('Part '+(i+1)),p.locked?'Locked':(p.duration_minutes?fmtMin(p.duration_minutes):''),p.id===curPart,!!p.locked,()=>{try{ctx.playPart(p)}catch(e){}W.__nd.sideKey='';setTimeout(renderSide,400)})));
  }
  const cur=list.querySelector('.row.cur');if(cur)cur.scrollIntoView({block:'center'});
}
W.__nd.renderSide=renderSide;
function ensureRa(){const np=document.querySelector('.nk-np');
  // leaving the page (any navigation) also shrinks it
  if(W.__nd.raPath!==location.pathname){const was=W.__nd.raPath;W.__nd.raPath=location.pathname;if(was&&raOn())setRaFull(false)}
  if(!np){if(raOn())setRaFull(false);return}
  if(raOn())syncCover();
  for(const b of np.querySelectorAll('button,[role=tab]')){if(b.closest('#nd-side'))continue;const t=(b.textContent||'').trim().toLowerCase();if(t==='up next'||t==='chapters')b.classList.add('nd-hide')}
  try{renderSide()}catch(e){}
  if(np.querySelector('#nd-ra-btn'))return;
  const b=document.createElement('button');b.id='nd-ra-btn';b.type='button';np.appendChild(b);
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();setRaFull(!raOn())});
  setRaFull(raOn());
  if(!W.__nd.raKeys){W.__nd.raKeys=1;addEventListener('keydown',e=>{if(e.key==='Escape'&&raOn()){e.preventDefault();e.stopPropagation();setRaFull(false)}},true);
    // sidebar links (Home, Browse, Library ...) shrink full-window read-along back to the side panel
    addEventListener('click',e=>{if(raOn()&&e.target&&e.target.closest&&e.target.closest('.nk-sidebar a,.nk-side-link,.nk-tabbar a'))setRaFull(false)},true)}}
// word-by-word read-along: Nutty times each sentence; words inside it are timed by length,
// with small pauses after commas and full stops. Drawn with CSS highlights, so the page isn't changed.
let wbwOn=true;try{wbwOn=localStorage.getItem('nd:wbw')!=='0'}catch(e){}
W.__nd.setWbw=on=>{wbwOn=!!on;try{localStorage.setItem('nd:wbw',on?'1':'0')}catch(e){}if(!on)wbwClear();else wbwStart()};
function getCues(){const box=document.querySelector('.nk-ra__lines');if(!box)return null;
  const k=Object.keys(box).find(x=>x.indexOf('__reactFiber$')===0);if(!k)return null;
  let f=box[k];for(let i=0;f&&i<40;i++,f=f.return){const p=f.memoizedProps;if(p&&Array.isArray(p.cues)&&p.cues.length&&typeof p.cues[0].start==='number')return p.cues}
  return null}
function wbwClear(){try{CSS.highlights.delete('nd-spoken');CSS.highlights.delete('nd-word')}catch(e){}document.documentElement.classList.remove('nd-wbw-active');W.__nd.wbwKey=''}
const wordCache=new Map();
function wordsOf(text){let w=wordCache.get(text);if(w)return w;w=[];let tot=0;const L=text.length;let i=0;
  while(i<L){while(i<L&&text.charCodeAt(i)<=32)i++;if(i>=L)break;const st=i;while(i<L&&text.charCodeAt(i)>32)i++;
    const tok=text.slice(st,i),last=tok.charAt(tok.length-1);let wt=tok.length+1.2;
    if(',;:'.indexOf(last)>=0||last==='—')wt+=3;else if('.!?…'.indexOf(last)>=0)wt+=5;
    w.push({s:st,e:i,a:tot});tot+=wt;w[w.length-1].b=tot}
  w.total=tot;if(wordCache.size>400)wordCache.clear();wordCache.set(text,w);return w}
function textRange(el,from,to){const r=document.createRange();const tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let pos=0,n,set=0;
  while((n=tw.nextNode())){const len=n.data.length;
    if(!set&&from<=pos+len){r.setStart(n,Math.max(0,from-pos));set=1}
    if(set&&to<=pos+len){r.setEnd(n,Math.max(0,to-pos));return r}
    pos+=len}
  return set?r:null}
function wbwTick(){
  if(!wbwOn||!window.CSS||!CSS.highlights){wbwClear();return}
  const a=document.querySelector('audio');const line=document.querySelector('.nk-ra__line[data-active]');
  if(!a||!line){wbwClear();return}
  const cues=getCues();if(!cues){wbwClear();return}
  const text=line.textContent||'';const t=a.currentTime;
  let cue=null;for(const c of cues){if(c.text===text&&t>=c.start-0.3&&t<=(c.end||c.start)+0.6){cue=c;break}}
  if(!cue)cue=cues.find(c=>c.text===text)||null;
  if(!cue||!(cue.end>cue.start)){wbwClear();return}
  const ws=wordsOf(text);if(!ws.length){wbwClear();return}
  const frac=Math.max(0,Math.min(1,(t-cue.start)/(cue.end-cue.start)));const target=frac*ws.total;
  let k=0;while(k<ws.length-1&&ws[k].b<=target)k++;
  const key=cue.start+'|'+k;if(W.__nd.wbwKey===key&&line===W.__nd.wbwLine)return;
  W.__nd.wbwKey=key;W.__nd.wbwLine=line;
  const spoken=k>0?textRange(line,0,ws[k].s):null,word=textRange(line,ws[k].s,ws[k].e);
  try{if(spoken)CSS.highlights.set('nd-spoken',new Highlight(spoken));else CSS.highlights.delete('nd-spoken');
    if(word)CSS.highlights.set('nd-word',new Highlight(word));}catch(e){}
  document.documentElement.classList.add('nd-wbw-active')}
function wbwStart(){if(W.__nd.wbwLoop)return;W.__nd.wbwLoop=1;
  const loop=()=>{try{wbwTick()}catch(e){}if(document.querySelector('.nk-ra__lines'))requestAnimationFrame(loop);else{wbwClear();W.__nd.wbwLoop=0}};
  requestAnimationFrame(loop)}
// pressing play brings the read-along back to the narrator if you scrolled away
if(!W.__nd.raPlayHook){W.__nd.raPlayHook=1;
  document.addEventListener('play',e=>{if(!e.target||e.target.tagName!=='AUDIO'&&e.target.tagName!=='VIDEO')return;
    setTimeout(()=>{const jump=document.querySelector('.nk-ra__jump');
      if(jump&&jump.getClientRects().length&&getComputedStyle(jump).visibility!=='hidden'){jump.click();return}
      const line=document.querySelector('.nk-ra__line[data-active]');if(!line)return;
      let box=line.parentElement;while(box&&box!==document.body){const cs=getComputedStyle(box);if(/(auto|scroll)/.test(cs.overflowY)&&box.scrollHeight>box.clientHeight)break;box=box.parentElement}
      const r=line.getBoundingClientRect(),v=box&&box!==document.body?box.getBoundingClientRect():{top:0,bottom:innerHeight};
      if(r.bottom<v.top+40||r.top>v.bottom-40)line.scrollIntoView({block:'center',behavior:'smooth'})},120)},true)}
// app settings live in the profile-picture dropdown
function ensureAcct(){const btn=document.querySelector('[aria-label="Account menu"]');
  if(!btn||btn.getAttribute('aria-expanded')!=='true')return;
  let menu=null;const cid=btn.getAttribute('aria-controls');if(cid)menu=document.getElementById(cid);
  if(!menu){let p=btn.parentElement;for(let i=0;p&&i<4&&!menu;i++,p=p.parentElement)menu=p.querySelector('.nk-menu,[role=menu]')}
  if(!menu)menu=document.querySelector('.nk-menu--drop,[role=menu],.nk-menu');
  if(!menu||menu.querySelector('#nd-acct'))return;
  const sec=document.createElement('div');sec.id='nd-acct';sec.setAttribute('role','group');sec.setAttribute('aria-label','Desktop app');
  const head=document.createElement('div');head.className='nd-acct-head';head.textContent='Desktop app'+(W.__nd.appVersion?' · v'+W.__nd.appVersion:'');sec.appendChild(head);
  const item=(label,act,hint)=>{const b=document.createElement('button');b.type='button';b.className='nk-menu__item nd-acct-item';b.setAttribute('role','menuitem');
    const l=document.createElement('span');l.textContent=label;b.appendChild(l);if(hint){const h=document.createElement('small');h.textContent=hint;b.appendChild(h)}
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const r=b.getBoundingClientRect();
      try{if(act==='ra')W.__nd.toggleRaFull();else if(window.ndApp)window.ndApp.action(act,Math.round(r.left),Math.round(r.bottom))}catch(_){}
      try{if(btn.getAttribute('aria-expanded')==='true')btn.click()}catch(_){}});
    return b};
  sec.append(item('App settings…','menu'),item('Themes…','themes','Ctrl+Shift+T'),item('Discord status…','discord','Ctrl+,'),item('Read-along full window','ra','F10'),item('Check for updates','updates'));
  menu.appendChild(sec)}
// overlay scrollbar for the page (sits on top of the content, fades out when idle)
function ensureSb(){
  if(W.__nd.sbUpdate){W.__nd.sbUpdate();return}
  const sb=document.createElement('div');sb.id='nd-sb';sb.setAttribute('aria-hidden','true');
  const th=document.createElement('i');sb.appendChild(th);document.documentElement.appendChild(sb);
  const se=()=>document.scrollingElement||document.documentElement;
  let hideT=0,geo={top:0,track:0,h:0,max:0};
  const update=()=>{
    const tb=document.querySelector('.nk-topbar,[data-nd-bar]');const tr=tb&&tb.getBoundingClientRect();
    const top=tr&&tr.top<=2&&tr.height<130?Math.round(tr.bottom):(W.__nd.h||0);
    const bar=document.querySelector('.nk-bar');const br=bar&&bar.getBoundingClientRect();
    const bottom=br&&br.height&&br.bottom>=innerHeight-2?Math.round(innerHeight-br.top):0;
    const el=se(),sh=el.scrollHeight,ch=innerHeight,max=sh-ch;
    if(max<=1){sb.style.display='none';return}
    sb.style.display='';sb.style.top=top+'px';sb.style.bottom=bottom+'px';
    const track=Math.max(0,ch-top-bottom),h=Math.max(36,Math.round(track*ch/sh)),y=Math.round((track-h)*Math.min(1,el.scrollTop/max));
    th.style.height=h+'px';th.style.transform='translateY('+y+'px)';geo={top,track,h,max};
  };
  const flash=()=>{sb.classList.add('show');clearTimeout(hideT);hideT=setTimeout(()=>sb.classList.remove('show'),1000)};
  addEventListener('scroll',()=>{update();flash()},{passive:true});
  addEventListener('resize',update);
  try{const ro=new ResizeObserver(update);ro.observe(document.body)}catch(e){}
  th.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();
    sb.classList.add('drag');const y0=e.clientY,s0=se().scrollTop;
    const mv=ev=>{const span=geo.track-geo.h;if(span>0)se().scrollTop=s0+(ev.clientY-y0)*geo.max/span};
    const up=()=>{sb.classList.remove('drag');removeEventListener('pointermove',mv,true);removeEventListener('pointerup',up,true);flash()};
    addEventListener('pointermove',mv,true);addEventListener('pointerup',up,true)});
  sb.addEventListener('pointerdown',e=>{if(e.target!==sb||e.button!==0)return;e.preventDefault();
    const f=(e.clientY-geo.top-geo.h/2)/Math.max(1,geo.track-geo.h);se().scrollTo({top:Math.max(0,Math.min(1,f))*geo.max,behavior:'smooth'})});
  sb.addEventListener('wheel',e=>{se().scrollBy({top:e.deltaY})},{passive:true});
  W.__nd.sbUpdate=update;update();
}
// resizable side panel: drag its left edge, double-click it for wide; remembered between launches
const NPK='nd:np-size';
const npStyle=()=>{let s=document.getElementById('nd-np-size');if(!s){s=document.createElement('style');s.id='nd-np-size';(document.head||document.documentElement).appendChild(s)}return s};
const clampNp=w=>{const sb=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w'))||76;return Math.round(Math.max(300,Math.min(w,innerWidth*0.7,innerWidth-sb-520)))};
function setNp(w,save){if(w){w=clampNp(w);npStyle().textContent='@media (min-width:1024px){:root{--np-size:'+w+'px !important}}'}else npStyle().textContent='';
  if(save){try{w?localStorage.setItem(NPK,String(w)):localStorage.removeItem(NPK)}catch(e){}}return w}
W.__nd.setNp=setNp;W.__nd.setNpFrac=f=>setNp(f?innerWidth*f:0,true);
function ensureGrip(){
  if(!document.getElementById('nd-np-size')){let v=0;try{v=parseInt(localStorage.getItem(NPK))||0}catch(e){}setNp(v,false)}
  const np=document.querySelector('.nk-np');if(!np||np.querySelector('#nd-np-grip'))return;
  const g=document.createElement('div');g.id='nd-np-grip';g.title='Drag to resize. Double-click to switch between normal and wide.';np.appendChild(g);
  g.addEventListener('mousedown',e=>e.preventDefault());
  let lastDown=0;
  const toggleWide=()=>{let cur=0;try{cur=parseInt(localStorage.getItem(NPK))||0}catch(e){}setNp(cur&&cur>innerWidth*0.45?0:innerWidth*0.55,true)};
  g.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();
    const now=Date.now();if(now-lastDown<400){lastDown=0;toggleWide();return}lastDown=now;
    try{g.setPointerCapture(e.pointerId)}catch(_){}
    document.documentElement.classList.add('nd-resizing');
    const r=np.getBoundingClientRect(),off=r.width-(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--np-size'))||r.width);let raf=0,x=e.clientX;
    const x0=x;let moved=false;
    const mv=ev=>{x=ev.clientX;if(Math.abs(x-x0)>2)moved=true;if(moved&&!raf)raf=requestAnimationFrame(()=>{raf=0;setNp(r.right-x-off,false)})};
    const up=()=>{removeEventListener('pointermove',mv,true);removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true);
      document.documentElement.classList.remove('nd-resizing');if(moved){lastDown=0;setNp(r.right-x-off,true)}};
    addEventListener('pointermove',mv,true);addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true)});
}
function apply(){
  try{ensureGrip()}catch(e){}
  try{ensureAcct()}catch(e){}
  try{if(wbwOn&&document.querySelector('.nk-ra__lines'))wbwStart()}catch(e){}
  try{ensureRa()}catch(e){}
  try{ensureSb()}catch(e){}
  const sb=document.querySelector('.nk-sidebar');if(sb&&sb.scrollLeft)sb.scrollLeft=0;
  const bar=find(),old=document.querySelector('[data-nd-bar]');
  if(old&&old!==bar){old.removeAttribute('data-nd-bar');old.style.removeProperty('padding-right')}
  let strip=document.getElementById('nd-strip');
  if(bar){
    if(!bar.hasAttribute('data-nd-bar')){bar.dataset.ndPad=parseFloat(getComputedStyle(bar).paddingRight)||0;bar.setAttribute('data-nd-bar','')}
    const needMenu=gap()&&!document.querySelector('[aria-label="Account menu"]');
    bar.style.setProperty('padding-right',(+bar.dataset.ndPad+gap()+(needMenu?48:6))+'px','important');
    if(strip)strip.remove();
    const br=bar.getBoundingClientRect();W.__nd.h=Math.round(br.height);
    if(document.documentElement.style.getPropertyValue('--nd-tb-left')!==Math.round(br.left)+'px')document.documentElement.style.setProperty('--nd-tb-left',Math.round(br.left)+'px');
  }else{
    if(!strip){strip=document.createElement('div');strip.id='nd-strip';document.documentElement.appendChild(strip)}
    W.__nd.h=36;
  }
  document.documentElement.style.setProperty('--nd-h',W.__nd.h+'px');
  const hasAcct=!!document.querySelector('[aria-label="Account menu"]');
  W.__nd.sx=Math.max(0,innerWidth-gap()-(gap()&&!hasAcct?50:3));
  // the app's own menu button (like Spotify's), just left of the window buttons
  let mb=document.getElementById('nd-menu');
  if(gap()&&window.ndApp&&!hasAcct){
    if(!mb){mb=document.createElement('button');mb.id='nd-menu';mb.type='button';mb.title='App menu (Discord status, zoom, shortcuts)';mb.setAttribute('aria-label','App menu');
      mb.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
      mb.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const r=mb.getBoundingClientRect();window.ndApp.menu(Math.round(r.left),Math.round(r.bottom+4))});
      document.documentElement.appendChild(mb)}
    mb.style.right=(gap()+8)+'px';mb.style.top=Math.max(0,Math.round((W.__nd.h-36)/2))+'px';
  }else if(mb)mb.remove();
  // panels that reach the top-right corner (full-screen player, read-along drawer, ...) are moved
  // down below the bar so the window buttons never cover their controls
  const g=gap(),H=W.__nd.h;
  if(g){const e=document.elementsFromPoint(innerWidth-g/2,Math.min(20,H/2))[0];
    if(e&&e.id!=='nd-strip'&&e.id!=='nd-menu'&&!e.closest('#nd-menu')&&!e.closest('[data-nd-bar]')&&e!==document.body&&e!==document.documentElement){
      let pick=null,positioned=false,f=e;
      while(f&&f!==document.body&&f!==document.documentElement){const cs=getComputedStyle(f);
        if(cs.position==='fixed'||cs.position==='absolute'){positioned=true;if(f.getBoundingClientRect().top<=2)pick=f}
        f=f.parentElement}
      if(pick){if(!pick.hasAttribute('data-nd-ov')){pick.setAttribute('data-nd-ov','');const t=parseFloat(getComputedStyle(pick).top);pick.style.setProperty('top',((Number.isFinite(t)?t:0)+H)+'px','important')}}
      else if(!positioned){let col=e;const bar=document.querySelector('[data-nd-bar]');
        while(col.parentElement&&col.parentElement!==document.body&&col.parentElement.getBoundingClientRect().top<=2&&!(bar&&col.parentElement.contains(bar)))col=col.parentElement;
        if(!col.hasAttribute('data-nd-ov')){col.setAttribute('data-nd-ov','');col.style.setProperty('padding-top',((parseFloat(getComputedStyle(col).paddingTop)||0)+H)+'px','important')}}
    }}
  return W.__nd.h}
W.__nd.apply=apply;
if(!W.__nd.mo){let t=0,last=0;const later=()=>{if(t)return;const wait=Math.max(0,250-(Date.now()-last));t=setTimeout(()=>{t=0;last=Date.now();apply()},wait)};
  W.__nd.mo=new MutationObserver(later);W.__nd.mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','open','hidden','aria-hidden','aria-expanded']});
  addEventListener('resize',later);addEventListener('scroll',later,true);navigator.windowControlsOverlay&&navigator.windowControlsOverlay.addEventListener('geometrychange',later)}
apply();return {h:W.__nd.h,sx:W.__nd.sx}})()`;
let barH = 0, barColor = '#000000';
// Window buttons: see-through by default, so Nutty's glass top bar shows behind them.
// 'Solid' paints them the bar's sampled colour instead (fallback if see-through ever looks wrong).
const solidButtons = () => state.buttonsStyle === 'solid';
function applyOverlay() { if (IS_MAC) return; try { win.setTitleBarOverlay({ color: solidButtons() ? barColor : '#00000000', symbolColor: '#e4e4e7', height: barH || 58 }); } catch {} }
function setBarHeight(h) {
  h = Math.max(32, Math.min(90, Math.round(h || 0)));
  if (!win || h === barH) return;
  barH = h; applyOverlay();
}
// paint the button area the same colour as the site's bar right next to it
let sampling = false;
async function matchBarColor(sx) {
  if (!solidButtons()) return;
  if (!win || win.isDestroyed() || sx == null || sampling || !win.isVisible() || win.isMinimized()) return;
  sampling = true;
  try {
    const im = await win.webContents.capturePage({ x: Math.round(sx), y: 3, width: 1, height: 1 });
    const b = im.toBitmap();
    if (b.length >= 4) {
      const hex = '#' + [b[2], b[1], b[0]].map((v) => v.toString(16).padStart(2, '0')).join('');
      if (hex !== barColor) { barColor = hex; applyOverlay(); }
    }
  } catch {} finally { sampling = false; }
}
let barCssKey = null;
function fitTitleBar() {
  if (!win || win.isDestroyed()) return;
  if (!barCssKey) { barCssKey = 'pending'; win.webContents.insertCSS(BAR_CSS).then((k) => { barCssKey = k; }).catch(() => { barCssKey = null; }); }
  if (IS_MAC) run("document.documentElement.classList.add('nd-mac')");
  run(BAR_JS).then((r) => { if (r) { setBarHeight(r.h - 1); matchBarColor(r.sx); } run(`window.__nd&&window.__nd.setWbw(${state.wbw !== false});if(window.__nd)window.__nd.appVersion=${JSON.stringify(BOOT ? BOOT.version : require('./package.json').version)}`); });
}

// ---------- taskbar thumbnail buttons (like Spotify's) ----------
function updateThumbar(has) {
  if (!win || process.platform !== 'win32') return;
  if (!has) { win.setThumbarButtons([]); return; }
  win.setThumbarButtons([
    { tooltip: 'Back 10 seconds', icon: img('back10.png'), click: () => run(mediaJS.back) },
    { tooltip: playing ? 'Pause' : 'Play', icon: img(playing ? 'pause.png' : 'play.png'), click: () => run(mediaJS.toggle).then(pollStatus) },
    { tooltip: 'Forward 10 seconds', icon: img('fwd10.png'), click: () => run(mediaJS.fwd) },
  ]);
}
let lastSig = '';
async function pollStatus() {
  const s = await run(mediaJS.status);
  if (!s) return;
  playing = s.playing;
  if (s.h) setBarHeight(s.h - 1);
  matchBarColor(s.sx);
  const sig = s.has + ':' + s.playing;
  if (sig !== lastSig) { lastSig = sig; updateThumbar(s.has); buildTray(); }
}

// ---------- Discord Rich Presence ----------
// Reads what the site's player is showing (book, part, current chapter, chapter ticks on the seek bar)
const NOW_JS = `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(!a)return null;
const md=navigator.mediaSession&&navigator.mediaSession.metadata;
const tEl=document.querySelector('.nk-bar__title'),sEl=document.querySelector('.nk-bar__sub');
const part=((tEl&&tEl.textContent)||(md&&md.title)||'').trim();
const book=((md&&md.album)||'').trim();
let chapter=sEl?sEl.textContent.trim():'';if(chapter===book||chapter===part)chapter='';
const d=Number.isFinite(a.duration)?a.duration:0,t=a.currentTime||0;
let ticks=[...document.querySelectorAll('.nk-bar .nk-scrub__tick')];if(!ticks.length)ticks=[...document.querySelectorAll('.nk-scrub__tick')];
const marks=[...new Set(ticks.map(e=>parseFloat(e.style.left)/100*d))].filter(x=>x>0&&x<d).sort((x,y)=>x-y);
let cs=0,ce=d;for(const x of marks){if(x<=t+0.5)cs=x;else{ce=x;break}}
let art=null;if(md&&md.artwork){const l=[...md.artwork].filter(x=>x.src&&x.src.length<=256&&/^https:/.test(x.src)).sort((x,y)=>(parseInt(y.sizes)||0)-(parseInt(x.sizes)||0));art=l.length?l[0].src:null}
return {book,part,chapter,t,d,cs,ce,hasMarks:marks.length>0,rate:a.playbackRate||1,playing:!a.paused&&!a.ended,preview:/\\(preview\\)/i.test(part),art,href:tEl&&tEl.href?tEl.href:location.href}})()`;
let discordStatus = 'off', settingsWin = null;
const presence = new DiscordPresence((st) => { discordStatus = st; if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('discord:status', st); buildTray(); });
const clip = (s, n = 128) => { s = String(s || '').trim(); if (s.length > n) s = s.slice(0, n - 1) + '…'; return s.length >= 2 ? s : (s ? s + ' ' : undefined); };
let pausedSince = 0, lastSend = 0, lastKey = '', lastExpect = null, sendTimer = null;
function buildActivity(n) {
  const c = dcfg();
  if (!n || !n.part) return null;
  if (!n.playing) { pausedSince = pausedSince || Date.now(); if (!c.showPaused || Date.now() - pausedSince > 10 * 60000) return null; }
  else pausedSince = 0;
  const book = n.book || n.part;
  const act = {
    type: 2, // "Listening to"
    status_display_type: c.show === 'book' ? 2 : 0,
    details: clip(book),
    state: clip((n.playing ? '' : 'Paused · ') + (n.chapter || (n.book ? n.part : ''))) ,
    assets: {},
    instance: false,
  };
  if (!act.state) delete act.state;
  if (n.art) { act.assets.large_image = n.art; act.assets.large_text = clip(n.part); }
  else { act.assets.large_text = clip(n.part); }
  if (n.playing && n.d > 0) {
    const rate = n.rate || 1, now = Date.now();
    const start = n.hasMarks ? n.cs : 0, end = n.hasMarks ? n.ce : n.d;
    act.timestamps = { start: Math.round(now - ((n.t - start) / rate) * 1000), end: Math.round(now + ((end - n.t) / rate) * 1000) };
  }
  if (c.button && /^https:\/\//.test(n.href || '') && !n.preview) act.buttons = [{ label: 'Listen on Nutty Audiobooks', url: n.href.slice(0, 512) }];
  return act;
}
async function presenceTick() {
  const c = dcfg();
  if (!c.enabled || !c.appId) { if (discordStatus !== 'off' && discordStatus !== 'no-id') presence.stop(); return; }
  presence.start(c.appId);
  const n = await run(NOW_JS);
  const act = buildActivity(n);
  // only resend when something meaningful changed (Discord allows ~5 updates per 20 seconds)
  const key = act ? JSON.stringify([act.details, act.state, act.assets, act.status_display_type, !!act.timestamps, act.buttons]) : 'none';
  let drift = false;
  if (act && act.timestamps && lastExpect) drift = Math.abs(act.timestamps.end - lastExpect) > 4000;
  if (key === lastKey && !drift) return;
  const wait = Math.max(0, 5000 - (Date.now() - lastSend));
  clearTimeout(sendTimer);
  sendTimer = setTimeout(() => {
    lastSend = Date.now(); lastKey = key; lastExpect = act && act.timestamps ? act.timestamps.end : null;
    presence.set(act);
  }, wait);
}
function openDiscordSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 520, height: 690, useContentSize: true, resizable: false, minimizable: false, maximizable: false, parent: win || undefined,
    title: 'Discord status', backgroundColor: '#0b0b0c', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'settings-preload.js'), contextIsolation: true, sandbox: true },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(__dirname, 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}
ipcMain.handle('discord:get', () => ({ ...dcfg(), status: discordStatus }));
ipcMain.handle('discord:save', (_e, cfg) => {
  state.discord = { ...dcfg(), ...cfg }; saveState();
  lastKey = ''; // force a fresh update
  if (!state.discord.enabled) presence.stop(); else if (!state.discord.appId) { presence.stop(); presence.setStatus('no-id'); } else presence.start(state.discord.appId);
  presenceTick(); buildTray();
  return discordStatus;
});
ipcMain.handle('open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

// ---------- themes (user styles, like the Stylus extension) ----------
const BUILTIN_STYLES = [
  { id: 'builtin:almond-logo', name: 'Almond logo', defaultOn: true, css: () => {
    let uri = ''; try { uri = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'icon-128.png')).toString('base64'); } catch {}
    return uri ? `/* Replaces Nutty's logo with the app's almond icon */\nimg[src$="/almond.png"], img[src*="/almond.png?"], .nk-sidebar__logo {\n  content: url("${uri}");\n  object-fit: contain;\n  border-radius: 22%;\n}\n` : '';
  } },
  { id: 'builtin:spotify-style', name: 'Spotify-style', file: path.join(__dirname, 'themes', 'spotify-style.css') },
  { id: 'builtin:translucent', name: 'Translucent (Windows 11)', file: path.join(__dirname, 'themes', 'translucent.css'), material: true },
];
const stylesDir = () => path.join(app.getPath('userData'), 'styles');
function sState() {
  if (!state.styles) state.styles = { user: [], enabled: {} };
  state.styles.user = state.styles.user || []; state.styles.enabled = state.styles.enabled || {};
  // built-in styles added in an update start in their default state once
  state.styles.seen = state.styles.seen || [];
  for (const b of BUILTIN_STYLES) if (!state.styles.seen.includes(b.id)) { state.styles.seen.push(b.id); if (b.defaultOn) state.styles.enabled[b.id] = true; }
  return state.styles;
}
function allStyles() {
  const s = sState();
  return [
    ...BUILTIN_STYLES.map((b) => ({ id: b.id, name: b.name, builtin: true, enabled: !!s.enabled[b.id] })),
    ...s.user.map((u) => ({ id: u.id, name: u.name, builtin: false, enabled: !!s.enabled[u.id] })),
  ];
}
const safeId = (id) => /^u[a-z0-9]+$/.test(String(id));
function readCss(id) {
  const b = BUILTIN_STYLES.find((x) => x.id === id);
  if (b && b.css) return b.css();
  try { return fs.readFileSync(b ? b.file : path.join(stylesDir(), (safeId(id) ? id : 'x') + '.css'), 'utf8'); } catch { return ''; }
}
// Stylus/Stylish exports wrap rules in @-moz-document, which Chromium ignores: unwrap them
function unwrapMoz(css) {
  let out = '', i = 0; const re = /@-moz-document[^{]*\{/g; let m;
  while ((m = re.exec(css))) {
    out += css.slice(i, m.index);
    let depth = 1, j = re.lastIndex;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    out += css.slice(re.lastIndex, j - 1); i = j; re.lastIndex = j;
  }
  return out + css.slice(i);
}
let previewOverride = null, themesWin = null;
function combinedCss() {
  let out = '';
  for (const st of allStyles()) {
    const css = previewOverride && previewOverride.id === st.id ? previewOverride.css : (st.enabled ? readCss(st.id) : '');
    if (css && css.trim()) out += `\n/* ${st.name.replace(/\*\//g, '')} */\n` + unwrapMoz(css);
  }
  return out;
}
// Windows 11 acrylic / mica backdrop behind the page, used by the Translucent theme
function applyBackdrop() {
  if (!win || win.isDestroyed()) return;
  const on = allStyles().some((st) => st.enabled && BUILTIN_STYLES.find((b) => b.id === st.id && b.material));
  if (IS_MAC) { try { win.setVibrancy(on ? 'under-window' : null); win.setBackgroundColor(on ? '#00000000' : '#000000'); } catch {} return; }
  if (process.platform !== 'win32' || typeof win.setBackgroundMaterial !== 'function') return;
  try {
    win.setBackgroundMaterial(on ? (state.backdrop === 'mica' ? 'mica' : 'acrylic') : 'none');
    win.setBackgroundColor(on ? '#00000000' : '#000000');
  } catch {}
}
function pushStyles() {
  if (win && !win.isDestroyed()) { applyBackdrop(); win.webContents.send('styles:set', combinedCss()); setTimeout(fitTitleBar, 250); }
}
function stylesChanged() { saveState(); pushStyles(); if (themesWin && !themesWin.isDestroyed()) themesWin.webContents.send('styles:changed'); buildTray(); }
function setStyleOn(id, on) { sState().enabled[id] = !!on; stylesChanged(); }
function openThemes() {
  if (themesWin && !themesWin.isDestroyed()) { themesWin.show(); themesWin.focus(); return; }
  themesWin = new BrowserWindow({
    width: 1000, height: 700, minWidth: 760, minHeight: 520, title: 'Themes', backgroundColor: '#0b0b0c', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'themes-preload.js'), contextIsolation: true, sandbox: true },
  });
  themesWin.setMenu(null);
  themesWin.loadFile(path.join(__dirname, 'themes.html'));
  themesWin.on('closed', () => { themesWin = null; if (previewOverride) { previewOverride = null; pushStyles(); } });
}
ipcMain.on('styles:current', (e) => { e.returnValue = win && e.sender === win.webContents ? combinedCss() : ''; });
const fromThemes = (e) => themesWin && !themesWin.isDestroyed() && e.sender === themesWin.webContents;
ipcMain.handle('styles:list', (e) => (fromThemes(e) ? allStyles() : []));
ipcMain.handle('styles:get', (e, id) => {
  if (!fromThemes(e)) return null;
  const st = allStyles().find((x) => x.id === id); if (!st) return null;
  return { ...st, css: readCss(id) };
});
ipcMain.handle('styles:save', (e, { id, name, css, enabled }) => {
  if (!fromThemes(e)) return null;
  const s = sState(); fs.mkdirSync(stylesDir(), { recursive: true });
  name = String(name || 'Untitled style').slice(0, 80);
  let u = id && s.user.find((x) => x.id === id);
  if (!u) { u = { id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name }; s.user.push(u); if (enabled !== undefined) s.enabled[u.id] = !!enabled; }
  u.name = name;
  fs.writeFileSync(path.join(stylesDir(), u.id + '.css'), String(css || ''), 'utf8');
  stylesChanged();
  return { id: u.id, name: u.name };
});
ipcMain.handle('styles:toggle', (e, id, on) => { if (!fromThemes(e)) return []; setStyleOn(id, on); return allStyles(); });
ipcMain.handle('styles:delete', (e, id) => {
  if (!fromThemes(e) || !safeId(id)) return false;
  const s = sState(); s.user = s.user.filter((x) => x.id !== id); delete s.enabled[id];
  try { fs.unlinkSync(path.join(stylesDir(), id + '.css')); } catch {}
  stylesChanged(); return true;
});
ipcMain.handle('styles:import', async (e) => {
  if (!fromThemes(e)) return [];
  const r = await dialog.showOpenDialog(themesWin, { title: 'Import styles', properties: ['openFile', 'multiSelections'], filters: [{ name: 'CSS styles', extensions: ['css', 'user.css'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return [];
  const s = sState(), ids = []; fs.mkdirSync(stylesDir(), { recursive: true });
  for (const f of r.filePaths) {
    let css = ''; try { css = fs.readFileSync(f, 'utf8'); } catch { continue; }
    const nm = (css.match(/@name\s+([^\r\n]+)/) || [])[1] || path.basename(f).replace(/(\.user)?\.css$/i, '');
    const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    fs.writeFileSync(path.join(stylesDir(), id + '.css'), css, 'utf8');
    s.user.push({ id, name: nm.trim().slice(0, 80) }); s.enabled[id] = true; ids.push(id);
  }
  stylesChanged(); return ids;
});
ipcMain.handle('styles:export', async (e, id, css, name) => {
  if (!fromThemes(e)) return false;
  const r = await dialog.showSaveDialog(themesWin, { title: 'Export style', defaultPath: String(name || 'style').replace(/[^\w .-]+/g, '').trim() + '.css', filters: [{ name: 'CSS', extensions: ['css'] }] });
  if (r.canceled || !r.filePath) return false;
  try { fs.writeFileSync(r.filePath, String(css || ''), 'utf8'); return true; } catch { return false; }
});
ipcMain.handle('styles:preview', (e, p) => {
  if (!fromThemes(e)) return;
  previewOverride = p && p.id ? { id: String(p.id), css: String(p.css || '') } : null;
  pushStyles();
});
ipcMain.handle('styles:folder', (e) => { if (!fromThemes(e)) return; fs.mkdirSync(stylesDir(), { recursive: true }); shell.openPath(stylesDir()); });
ipcMain.handle('styles:confirm', async (e, message) => {
  if (!fromThemes(e)) return false;
  const r = await dialog.showMessageBox(themesWin, { type: 'question', buttons: ['OK', 'Cancel'], defaultId: 1, cancelId: 1, message: String(message).slice(0, 300) });
  return r.response === 0;
});
ipcMain.handle('styles:vars', async (e, names) => {
  if (!fromThemes(e) || !Array.isArray(names)) return [];
  const list = names.filter((n) => /^--[\w-]+$/.test(n)).slice(0, 60);
  return (await run(`(()=>{const c=getComputedStyle(document.documentElement);return ${JSON.stringify(list)}.map(n=>c.getPropertyValue(n).trim())})()`)) || [];
});

// ---------- app menu (the ⋯ button) ----------
function appMenu() {
  const wc = win && win.webContents;
  const zoom = (d) => { if (!wc) return; state.zoom = d === 0 ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + d)); wc.setZoomLevel(state.zoom); saveState(); };
  return Menu.buildFromTemplate([
    ...(pendingUpdate ? [{ label: `Restart to update (${pendingUpdate})`, click: () => BOOT.restart() }, { type: 'separator' }] : []),
    { label: 'Themes', submenu: [
      ...allStyles().map((st) => ({ label: st.name, type: 'checkbox', checked: st.enabled, click: (m) => setStyleOn(st.id, m.checked) })),
      { type: 'separator' },
      { label: 'Manage themes…', accelerator: 'CmdOrCtrl+Shift+T', click: openThemes },
    ] },
    { label: 'Window buttons', submenu: [
      { label: 'See-through (blend with the top bar)', type: 'radio', checked: !solidButtons(), click: () => { state.buttonsStyle = 'clear'; saveState(); applyOverlay(); } },
      { label: 'Solid', type: 'radio', checked: solidButtons(), click: () => { state.buttonsStyle = 'solid'; saveState(); barColor = '#000000'; applyOverlay(); fitTitleBar(); } },
    ] },
    { label: 'Translucent backdrop (Windows 11)', submenu: [
      { label: 'Acrylic (frosted)', type: 'radio', checked: state.backdrop !== 'mica', click: () => { state.backdrop = 'acrylic'; saveState(); applyBackdrop(); } },
      { label: 'Mica (subtle)', type: 'radio', checked: state.backdrop === 'mica', click: () => { state.backdrop = 'mica'; saveState(); applyBackdrop(); } },
      { type: 'separator' },
      { label: 'Used by the "Translucent (Windows 11)" theme', enabled: false },
    ] },
    { label: 'Read-along full window', accelerator: 'F10', click: () => run('window.__nd&&window.__nd.toggleRaFull()') },
    { label: 'Word-by-word read-along highlight', type: 'checkbox', checked: state.wbw !== false, click: (m) => { state.wbw = m.checked; saveState(); run(`window.__nd&&window.__nd.setWbw(${m.checked})`); } },
    { label: 'Side panel width', submenu: [
      { label: 'Normal', click: () => run('window.__nd&&window.__nd.setNpFrac(0)') },
      { label: 'Wide', click: () => run('window.__nd&&window.__nd.setNpFrac(0.45)') },
      { label: 'Extra wide', click: () => run('window.__nd&&window.__nd.setNpFrac(0.62)') },
      { type: 'separator' },
      { label: 'Tip: drag the panel\'s left edge, or double-click it', enabled: false },
    ] },
    { type: 'separator' },
    { label: 'Discord status settings…', accelerator: 'CmdOrCtrl+,', click: openDiscordSettings },
    { label: 'Show on Discord', type: 'checkbox', checked: dcfg().enabled && !!dcfg().appId, click: (m) => { if (!dcfg().appId) { openDiscordSettings(); return; } state.discord = { ...dcfg(), enabled: m.checked }; saveState(); if (!m.checked) presence.stop(); lastKey = ''; presenceTick(); buildTray(); } },
    { type: 'separator' },
    { label: 'Home', accelerator: 'Alt+Home', click: () => win && win.loadURL(START) },
    { label: 'Reload', accelerator: 'F5', click: () => wc && wc.reload() },
    { type: 'separator' },
    { label: 'Zoom in', accelerator: 'CmdOrCtrl+=', click: () => zoom(0.5) },
    { label: 'Zoom out', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
    { label: 'Actual size', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
    { label: 'Full screen', accelerator: 'F11', click: () => win && win.setFullScreen(!win.isFullScreen()) },
    { type: 'separator' },
    { label: 'Keep playing in the tray when I close the window', type: 'checkbox', checked: state.closeToTray, click: (m) => { state.closeToTray = m.checked; saveState(); buildTray(); } },
    { type: 'separator' },
    { type: 'separator' },
    ...updateMenuItems().filter((i) => !String(i.label).startsWith('Restart to update')),
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}
ipcMain.on('app-action', (e, name, x, y) => {
  if (!win || e.sender !== win.webContents || !(isSite(e.sender.getURL()) || e.sender.getURL().startsWith('file:'))) return;
  if (name === 'menu') appMenu().popup({ window: win, x: Math.round(Number(x) || 0), y: Math.round(Number(y) || 0) });
  else if (name === 'themes') openThemes();
  else if (name === 'discord') openDiscordSettings();
  else if (name === 'updates') checkUpdates(true);
});
ipcMain.on('app-menu', (e, x, y) => {
  if (!win || e.sender !== win.webContents || !(isSite(e.sender.getURL()) || e.sender.getURL().startsWith('file:'))) return;
  appMenu().popup({ window: win, x: Math.round(Number(x) || 0), y: Math.round(Number(y) || 0) });
});

// ---------- updates (handled by boot.js, Discord-style) ----------
const BOOT = global.__ndBoot || null;
let pendingUpdate = null, lastCheckMsg = '';
async function checkUpdates(manual) {
  if (!BOOT) { lastCheckMsg = 'Updates are off in this build'; return; }
  const r = await BOOT.check();
  if (r.state === 'installed' && r.installed && r.installed !== BOOT.version) {
    if (pendingUpdate !== r.installed) {
      pendingUpdate = r.installed;
      BOOT.notify('Update ready', `Nutty Audiobooks ${r.installed} is ready. Click to restart now, or it'll apply next time you open the app.`, () => BOOT.restart());
    }
    lastCheckMsg = `Version ${r.installed} is ready`;
  } else if (r.state === 'full-download-needed') {
    lastCheckMsg = `Version ${r.latest} needs a full download`;
    if (manual && r.page) shell.openExternal(r.page);
  } else if (r.state === 'up-to-date') lastCheckMsg = 'You have the latest version';
  else if (r.state === 'not-configured') lastCheckMsg = 'No update source set';
  else if (r.state === 'error') lastCheckMsg = "Couldn't check for updates";
  if (manual && BOOT && !pendingUpdate) BOOT.notify('Nutty Audiobooks', lastCheckMsg);
  buildTray();
}
function updateMenuItems() {
  const items = [];
  if (pendingUpdate) items.push({ label: `Restart to update (${pendingUpdate})`, click: () => BOOT.restart() });
  items.push({ label: 'Check for updates', click: () => checkUpdates(true) });
  items.push({ label: `Version ${BOOT ? BOOT.version : require('./package.json').version}${lastCheckMsg ? ' · ' + lastCheckMsg : ''}`, enabled: false });
  return items;
}
if (BOOT) {
  app.whenReady().then(() => {
    const st = BOOT.status;
    if (st.installed && st.installed === BOOT.version) setTimeout(() => BOOT.notify('Nutty Audiobooks updated', `Now on version ${BOOT.version}.`), 4000);
    setTimeout(() => checkUpdates(false), 60 * 1000);
    setInterval(() => checkUpdates(false), 4 * 60 * 60 * 1000);
  });
}

// ---------- tray ----------
function buildTray() {
  try { buildDockMenu(); } catch {}
  if (!tray) return;
  tray.setToolTip(playing ? 'Nutty Audiobooks (playing)' : 'Nutty Audiobooks');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Nutty Audiobooks', click: showWindow },
    { type: 'separator' },
    { label: playing ? 'Pause' : 'Play', click: () => run(mediaJS.toggle).then(pollStatus) },
    { label: 'Back 10 seconds', click: () => run(mediaJS.back) },
    { label: 'Forward 10 seconds', click: () => run(mediaJS.fwd) },
    { type: 'separator' },
    { label: 'Show on Discord', type: 'checkbox', checked: dcfg().enabled && !!dcfg().appId, click: (m) => { if (!dcfg().appId) { openDiscordSettings(); buildTray(); return; } state.discord = { ...dcfg(), enabled: m.checked }; saveState(); if (!m.checked) presence.stop(); lastKey = ''; presenceTick(); } },
    { label: 'Discord status settings…', click: openDiscordSettings },
    { type: 'separator' },
    { label: 'Keep playing in the tray when I close the window', type: 'checkbox', checked: state.closeToTray, click: (m) => { state.closeToTray = m.checked; saveState(); } },
    { type: 'separator' },
    ...updateMenuItems(),
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: state.width, height: state.height, x: state.x, y: state.y,
    minWidth: 760, minHeight: 520,
    backgroundColor: '#000000',
    title: 'Nutty Audiobooks',
    icon: ICON,
    show: false,
    autoHideMenuBar: true,
    ...(IS_MAC
      // macOS: the traffic-light buttons sit at the top-left over the sidebar
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 }, titleBarOverlay: true }
      : { titleBarStyle: 'hidden', titleBarOverlay: { color: state.buttonsStyle === 'solid' ? '#000000' : '#00000000', symbolColor: '#e4e4e7', height: 58 } }),
    webPreferences: {
      partition: 'persist:nutty',      // keeps you signed in between launches
      preload: path.join(__dirname, 'page-preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,     // smooth playback while minimised
      spellcheck: false,
    },
  });
  if (!IS_MAC) win.setMenu(null);
  if (state.maximized) win.maximize();
  applyBackdrop();
  win.once('ready-to-show', () => { win.show(); try { global.__ndBoot && global.__ndBoot.markGood(); } catch {} });

  const wc = win.webContents;
  wc.on('dom-ready', () => { barCssKey = null; fitTitleBar(); });
  wc.on('did-navigate-in-page', () => setTimeout(fitTitleBar, 200));
  win.on('leave-full-screen', fitTitleBar);
  if (state.zoom) wc.on('did-finish-load', () => wc.setZoomLevel(state.zoom));

  const first = isSite(state.lastUrl) ? state.lastUrl : START;
  win.loadURL(first);

  // remember size/position
  const rememberBounds = () => {
    if (!win || win.isDestroyed()) return;
    state.maximized = win.isMaximized();
    if (!state.maximized && !win.isMinimized() && !win.isFullScreen()) Object.assign(state, win.getBounds());
    saveState();
  };
  win.on('resize', rememberBounds); win.on('move', rememberBounds);
  win.on('maximize', rememberBounds); win.on('unmaximize', rememberBounds);

  // remember the page you were on (the site is a single-page app, so watch in-page navigation too)
  const rememberUrl = (_e, url) => { if (isSite(url) && !/\/(login|signup|logout)/.test(url)) { state.lastUrl = url; saveState(); } };
  wc.on('did-navigate', rememberUrl);
  wc.on('did-navigate-in-page', rememberUrl);

  // links: the site stays inside, everything else (Discord invite, outside articles) opens in your browser
  wc.setWindowOpenHandler(({ url }) => {
    if (isSite(url)) { win.loadURL(url); return { action: 'deny' }; }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!isInside(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });

  // offline / can't reach the site
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3 = navigation aborted, harmless
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: url || START, why: desc } });
  });

  // keyboard shortcuts
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key, ctrl = i.control || i.meta;
    const act = (fn) => { e.preventDefault(); fn(); };
    if (i.alt && k === 'ArrowLeft') return act(() => wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack());
    if (i.alt && k === 'ArrowRight') return act(() => wc.navigationHistory.canGoForward() && wc.navigationHistory.goForward());
    if (i.alt && k === 'Home') return act(() => win.loadURL(START));
    if (k === 'F5' || (ctrl && k.toLowerCase() === 'r')) return act(() => wc.reload());
    if (k === 'F11') return act(() => win.setFullScreen(!win.isFullScreen()));
    if (k === 'F10') return act(() => run('window.__nd&&window.__nd.toggleRaFull()'));
    if (ctrl && (k === '=' || k === '+')) return act(() => { state.zoom = Math.min(4, wc.getZoomLevel() + 0.5); wc.setZoomLevel(state.zoom); saveState(); });
    if (ctrl && k === '-') return act(() => { state.zoom = Math.max(-3, wc.getZoomLevel() - 0.5); wc.setZoomLevel(state.zoom); saveState(); });
    if (ctrl && k === '0') return act(() => { state.zoom = 0; wc.setZoomLevel(0); saveState(); });
    if (ctrl && i.shift && k.toLowerCase() === 'i') return act(() => wc.toggleDevTools());
    if (ctrl && k === ',') return act(openDiscordSettings);
    if (ctrl && i.shift && k.toLowerCase() === 't') return act(openThemes);
  });
  // mouse back/forward side buttons
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    if (cmd === 'browser-forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  });

  // closing: keep playing in the tray if something is playing (like Spotify), otherwise quit
  win.on('close', async (e) => {
    if (quitting) return;
    if (IS_MAC) { e.preventDefault(); if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide(); return; }
    if (state.closeToTray && playing) { e.preventDefault(); win.hide(); return; }
  });
  win.on('closed', () => { win = null; if (!quitting) app.quit(); });

  if (!poller) poller = setInterval(pollStatus, 800);
  if (!presenceTimer) presenceTimer = setInterval(presenceTick, 2000);
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark'; // dark title bar to match the site
  loadState();

  const ses = session.fromPartition('persist:nutty');
  // Present as a normal Chrome browser so the site treats this window like any other browser
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|nutty-audiobooks-desktop)\/\S+/g, ''));
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(['fullscreen', 'clipboard-sanitized-write', 'notifications', 'media', 'mediaKeySystem'].includes(perm)));

  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')).resize({ width: IS_MAC ? 18 : 16, height: IS_MAC ? 18 : 16 }));
    tray.on('click', showWindow);
    buildTray();
  } catch {}

  createWindow();
});

// ---------- macOS menu bar and Dock ----------
function buildMacMenus() {
  if (!IS_MAC) return;
  const wc = () => win && win.webContents;
  const zoom = (d) => { const c = wc(); if (!c) return; state.zoom = d === 0 ? 0 : Math.max(-3, Math.min(4, c.getZoomLevel() + d)); c.setZoomLevel(state.zoom); saveState(); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about' },
      { label: 'Check for Updates…', click: () => checkUpdates(true) },
      { type: 'separator' },
      { label: 'Settings…', accelerator: 'Cmd+,', click: (_m, w) => appMenu().popup(w ? { window: w } : undefined) },
      { label: 'Themes…', accelerator: 'Cmd+Shift+T', click: openThemes },
      { label: 'Discord Status…', click: openDiscordSettings },
      { type: 'separator' }, { role: 'services' }, { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' },
      { label: 'Quit Nutty Audiobooks', accelerator: 'Cmd+Q', click: () => { quitting = true; app.quit(); } },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Home', accelerator: 'Cmd+Shift+H', click: () => win && win.loadURL(START) },
      { label: 'Back', accelerator: 'Cmd+[', click: () => { const c = wc(); if (c && c.navigationHistory.canGoBack()) c.navigationHistory.goBack(); } },
      { label: 'Forward', accelerator: 'Cmd+]', click: () => { const c = wc(); if (c && c.navigationHistory.canGoForward()) c.navigationHistory.goForward(); } },
      { label: 'Reload', accelerator: 'Cmd+R', click: () => wc() && wc().reload() },
      { type: 'separator' },
      { label: 'Read-along Full Window', accelerator: 'Cmd+Shift+F', click: () => run('window.__nd&&window.__nd.toggleRaFull()') },
      { type: 'separator' },
      { label: 'Zoom In', accelerator: 'Cmd+=', click: () => zoom(0.5) },
      { label: 'Zoom Out', accelerator: 'Cmd+-', click: () => zoom(-0.5) },
      { label: 'Actual Size', accelerator: 'Cmd+0', click: () => zoom(0) },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ] },
    { label: 'Playback', submenu: [
      { label: 'Play / Pause', click: () => run(mediaJS.toggle).then(pollStatus) },
      { label: 'Back 10 Seconds', click: () => run(mediaJS.back) },
      { label: 'Forward 10 Seconds', click: () => run(mediaJS.fwd) },
    ] },
    { role: 'windowMenu' },
  ]));
}
function buildDockMenu() {
  if (!IS_MAC || !app.dock) return;
  app.dock.setMenu(Menu.buildFromTemplate([
    { label: playing ? 'Pause' : 'Play', click: () => run(mediaJS.toggle).then(pollStatus) },
    { label: 'Back 10 seconds', click: () => run(mediaJS.back) },
    { label: 'Forward 10 seconds', click: () => run(mediaJS.fwd) },
  ]));
}
if (IS_MAC) {
  app.whenReady().then(() => { buildMacMenus(); buildDockMenu(); });
  app.on('activate', () => showWindow());
}

global.__ndTest = { openThemes: () => openThemes(), openDiscordSettings: () => openDiscordSettings() };
app.on('before-quit', () => { quitting = true; try { presence.stop(); } catch {} });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
