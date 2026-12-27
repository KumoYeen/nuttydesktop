window.__ndFeat="1.7.2";
// Nutty Audiobooks desktop/iOS page features. Shared by the Electron app (core/main.js) and the iOS app.
// Runs inside nutty-audiobooks.app pages. Returns {h,sx} for the desktop title-bar code.
(()=>{
const W=window;
const ND_IOS=!!(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.nd);W.__nd=W.__nd||{};
// Live updates: each version of this script is a "generation". When a newer one runs in the same page,
// the older one's listeners and timers go quiet and its buttons are rebuilt by the new code.
const GEN=String(window.__ndCodeVer||window.__ndFeat||'0');const NEWGEN=W.__nd.gen!==GEN;const HADGEN=!!W.__nd.gen;W.__nd.gen=GEN;
const live=()=>W.__nd.gen===GEN;
const on=(t,type,fn,o)=>{if(t)t.addEventListener(type,function(e){if(!live())return;return fn.call(this,e)},o)};
if(NEWGEN&&HADGEN){try{
  for(const x of document.querySelectorAll('#nd-acct,#nd-app-card,#nd-bar-tools,#nd-bell-badge,#nd-find,#nd-menu,#nd-modal,#nd-np-grip,#nd-np-tools,#nd-pop,#nd-ra-btn,#nd-find-btn,#nd-link,#nd-follow,#nd-sb,#nd-side,#nd-strip,#nd-toast,#nd-wbw-box,.nd-app-note,.nd-app-list'))x.remove();
  if(window.CSS&&CSS.highlights)['nd-spoken','nd-word','nd-find','nd-find-cur'].forEach(k=>CSS.highlights.delete(k));
  document.documentElement.classList.remove('nd-on-other');W.__nd.sideKey='';W.__nd.wbwKey='';W.__nd.popList=null;W.__nd.pageList=null}catch(e){}}
const gap=()=>{const o=navigator.windowControlsOverlay;if(o&&o.visible){const r=o.getTitlebarAreaRect();return Math.max(0,innerWidth-(r.x+r.width))}return (window.__ndGapFallback||0)};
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
  const b=document.createElement('button');b.id='nd-ra-btn';b.type='button';npTools(np).appendChild(b);
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();setRaFull(!raOn())});
  setRaFull(raOn());
  if(W.__nd.raKeys!==GEN){W.__nd.raKeys=GEN;on(W,'keydown',e=>{if(e.key==='Escape'&&raOn()&&!findOpen()&&!document.getElementById('nd-modal')&&!document.getElementById('nd-pop')){e.preventDefault();e.stopPropagation();setRaFull(false)}},true);
    // sidebar links (Home, Browse, Library ...) shrink full-window read-along back to the side panel
    on(W,'click',e=>{if(raOn()&&e.target&&e.target.closest&&e.target.closest('.nk-sidebar a,.nk-side-link,.nk-tabbar a'))setRaFull(false)},true)}}
// word-by-word read-along: Nutty times each sentence; words inside it are timed by length,
// with small pauses after commas and full stops. Drawn with CSS highlights, so the page isn't changed.
let wbwOn=true;try{wbwOn=localStorage.getItem('nd:wbw')!=='0'}catch(e){}
W.__nd.setWbw=on=>{wbwOn=!!on;try{localStorage.setItem('nd:wbw',on?'1':'0')}catch(e){}if(!on)wbwClear();else wbwStart()};
function getCues(){const box=document.querySelector('.nk-ra__lines');if(!box)return null;
  const k=Object.keys(box).find(x=>x.indexOf('__reactFiber$')===0);if(!k)return null;
  let f=box[k];for(let i=0;f&&i<40;i++,f=f.return){const p=f.memoizedProps;if(p&&Array.isArray(p.cues)&&p.cues.length&&typeof p.cues[0].start==='number')return p.cues}
  return null}
function wbwClear(){try{CSS.highlights.delete('nd-spoken');CSS.highlights.delete('nd-word')}catch(e){}const bx=document.getElementById('nd-wbw-box');if(bx)bx.style.display='none';document.documentElement.classList.remove('nd-wbw-active');W.__nd.wbwKey=''}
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
// iOS: WebKit's CSS highlights don't paint reliably in the full-screen player (and aren't there before iOS 17.2),
// so the word being read gets a box drawn over it instead. Redrawn every frame, so it follows scrolling.
function wbwBox(){let b=document.getElementById('nd-wbw-box');
  if(!b){b=document.createElement('div');b.id='nd-wbw-box';b.setAttribute('aria-hidden','true');document.documentElement.appendChild(b)}return b}
function wbwPaintBox(range,line){const b=wbwBox();const rs=range?[...range.getClientRects()].filter(r=>r.width>0&&r.height>0):[];
  const lr=line.getBoundingClientRect();
  if(!rs.length||!lr.width){b.style.display='none';return}
  const box=scrollBoxOf(line),v=box?box.getBoundingClientRect():{top:0,bottom:innerHeight};
  const r=rs[0],top=Math.max(0,v.top),bot=Math.min(innerHeight,v.bottom);
  if(r.bottom<top+2||r.top>bot-2){b.style.display='none';return}
  // sits above the full-screen player (a dialog), so hide it whenever something else covers the word (menus, sheets)
  const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  if(!hit||(hit!==line&&!line.contains(hit))){b.style.display='none';return}
  b.style.display='block';b.style.width=Math.round(r.width+8)+'px';b.style.height=Math.round(r.height+2)+'px';
  b.style.transform='translate('+Math.round(r.left-4)+'px,'+Math.round(r.top-1)+'px)'}
function wbwTick(){
  if(!wbwOn||(!ND_IOS&&(!window.CSS||!CSS.highlights))){wbwClear();return}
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
  if(ND_IOS){wbwPaintBox(textRange(line,ws[k].s,ws[k].e),line);return}
  const key=cue.start+'|'+k;if(W.__nd.wbwKey===key&&line===W.__nd.wbwLine)return;
  W.__nd.wbwKey=key;W.__nd.wbwLine=line;
  const spoken=k>0?textRange(line,0,ws[k].s):null,word=textRange(line,ws[k].s,ws[k].e);
  try{if(spoken)CSS.highlights.set('nd-spoken',new Highlight(spoken));else CSS.highlights.delete('nd-spoken');
    if(word)CSS.highlights.set('nd-word',new Highlight(word));}catch(e){}
  document.documentElement.classList.add('nd-wbw-active')}
function wbwStart(){if(W.__nd.wbwLoop===GEN)return;W.__nd.wbwLoop=GEN;
  const loop=()=>{if(!live())return;try{wbwTick()}catch(e){}if(document.querySelector('.nk-ra__lines'))requestAnimationFrame(loop);else{wbwClear();W.__nd.wbwLoop=0}};
  requestAnimationFrame(loop)}
// pressing play brings the read-along back to the narrator if you scrolled away
if(W.__nd.raPlayHook!==GEN){W.__nd.raPlayHook=GEN;
  on(document,'play',e=>{if(!e.target||e.target.tagName!=='AUDIO'&&e.target.tagName!=='VIDEO')return;
    setTimeout(()=>{const jump=document.querySelector('.nk-ra__jump');
      if(jump&&jump.getClientRects().length&&getComputedStyle(jump).visibility!=='hidden'){jump.click();return}
      const line=document.querySelector('.nk-ra__line[data-active]');if(!line)return;
      let box=line.parentElement;while(box&&box!==document.body){const cs=getComputedStyle(box);if(/(auto|scroll)/.test(cs.overflowY)&&box.scrollHeight>box.clientHeight)break;box=box.parentElement}
      const r=line.getBoundingClientRect(),v=box&&box!==document.body?box.getBoundingClientRect():{top:0,bottom:innerHeight};
      if(r.bottom<v.top+40||r.top>v.bottom-40)line.scrollIntoView({block:'center',behavior:'smooth'})},120)},true)}
// find in read-along: Ctrl+F (Cmd+F on Mac/iPad) or the magnifier button on the read-along panel.
// Searches the whole read-along text (all cues), not just the lines on screen.
const FIND_ICON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
const UP_ICON='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
const DOWN_ICON='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
const PLAY_ICON='<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>';
const X_ICON='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const fd={q:'',src:[],srcKey:null,hits:[],cur:-1,timer:0};
const raLines=()=>Array.from(document.querySelectorAll('.nk-ra__line'));
const findOpen=()=>!!document.getElementById('nd-find');
function scrollBoxOf(el){let b=el&&el.parentElement;while(b&&b!==document.body){const cs=getComputedStyle(b);if((cs.overflowY==='auto'||cs.overflowY==='scroll')&&b.scrollHeight>b.clientHeight)return b;b=b.parentElement}return null}
function findSource(){const cues=getCues();
  if(cues){if(fd.srcKey!==cues){fd.srcKey=cues;fd.src=cues.map(c=>({text:String(c.text||''),start:c.start}))}return}
  const lines=raLines();fd.srcKey=null;fd.src=lines.map(l=>({text:l.textContent||''}))}
// which rendered element shows source line i (the list may only render part of the book)
function lineMap(){const lines=raLines(),m=new Map();
  if(lines.length===fd.src.length&&lines.every((l,i)=>(l.textContent||'')===fd.src[i].text)){lines.forEach((l,i)=>m.set(i,l));return m}
  const byText=new Map();for(const l of lines){const t=l.textContent||'';if(!byText.has(t))byText.set(t,[]);byText.get(t).push(l)}
  const used=new Map();fd.src.forEach((s,i)=>{const arr=byText.get(s.text);if(!arr)return;const u=used.get(s.text)||0;if(u<arr.length){m.set(i,arr[u]);used.set(s.text,u+1)}});
  return m}
function runFind(keepPos){findSource();const q=fd.q.toLowerCase();const prev=fd.hits[fd.cur];fd.hits=[];
  if(q){fd.src.forEach((s,i)=>{const t=s.text.toLowerCase();let p=t.indexOf(q);while(p>=0){fd.hits.push({i:i,from:p,to:p+q.length});p=t.indexOf(q,p+q.length)}})}
  if(!fd.hits.length){fd.cur=-1}
  else if(keepPos&&prev){const k=fd.hits.findIndex(h=>h.i===prev.i&&h.from===prev.from);fd.cur=k>=0?k:0}
  else{// start at the first match at or after the line being read
    const act=document.querySelector('.nk-ra__line[data-active]');let ai=-1;
    if(act){const m=lineMap();for(const [i,l] of m)if(l===act){ai=i;break}}
    const k=fd.hits.findIndex(h=>h.i>=ai);fd.cur=k>=0?k:0}
  paintFind();updFindUi()}
function paintFind(){if(!window.CSS||!CSS.highlights)return;
  try{CSS.highlights.delete('nd-find');CSS.highlights.delete('nd-find-cur')}catch(e){}
  if(!findOpen()||!fd.hits.length)return;
  const m=lineMap();const all=[];let cur=null;
  fd.hits.forEach((h,k)=>{const l=m.get(h.i);if(!l)return;const r=textRange(l,h.from,h.to);if(!r)return;if(k===fd.cur)cur=r;else all.push(r)});
  try{if(all.length){const hl=new Highlight(...all);hl.priority=2;CSS.highlights.set('nd-find',hl)}
    if(cur){const hc=new Highlight(cur);hc.priority=3;CSS.highlights.set('nd-find-cur',hc)}}catch(e){}}
function updFindUi(){const bar=document.getElementById('nd-find');if(!bar)return;
  const n=bar.querySelector('.nd-find-n'),has=!!fd.hits.length;
  n.textContent=!fd.q?'':has?(fd.cur+1)+' of '+fd.hits.length:(fd.src.length?'No matches':'');
  bar.classList.toggle('nd-find-none',!!fd.q&&!has);
  for(const b of bar.querySelectorAll('.nd-find-nav'))b.disabled=!has;
  const hint=bar.querySelector('.nd-find-hint');hint.hidden=!!document.querySelector('.nk-ra__lines')}
function showHit(){const h=fd.hits[fd.cur];if(!h)return;paintFind();updFindUi();
  let l=lineMap().get(h.i);
  if(!l){// not rendered yet: scroll the list to about the right place, then try again
    const any=document.querySelector('.nk-ra__line'),box=scrollBoxOf(any);
    if(box&&fd.src.length){box.scrollTop=box.scrollHeight*(h.i/fd.src.length)-box.clientHeight/2;
      setTimeout(()=>{const l2=lineMap().get(h.i);paintFind();if(l2)l2.scrollIntoView({block:'center'})},90)}
    return}
  const box=scrollBoxOf(l),r=l.getBoundingClientRect(),v=box?box.getBoundingClientRect():{top:0,bottom:innerHeight};
  const bar=document.getElementById('nd-find'),top=Math.max(v.top,bar?bar.getBoundingClientRect().bottom:0);
  if(r.top<top+8||r.bottom>v.bottom-8)l.scrollIntoView({block:'center',behavior:'smooth'})}
function stepFind(d){if(!fd.hits.length)return;fd.cur=(fd.cur+d+fd.hits.length)%fd.hits.length;showHit()}
function playHit(){const h=fd.hits[fd.cur];if(!h)return;const s=fd.src[h.i];
  const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc)||document.querySelector('audio');
  if(typeof s.start==='number'){let done=false;try{const c=ndCtx();if(c&&c.engine){c.engine.seekTo(s.start);done=true}}catch(e){}
    if(!done&&a)a.currentTime=s.start;
    if(a&&a.paused){try{const p=a.play();if(p&&p.catch)p.catch(()=>{})}catch(e){}}}
  else{const l=lineMap().get(h.i);if(l)l.click()}}
function placeFind(){const bar=document.getElementById('nd-find');if(!bar)return;
  const lines=document.querySelector('.nk-ra__lines');const box=lines&&(scrollBoxOf(lines.firstElementChild||lines)||lines);
  const np=document.querySelector('.nk-np');let r=box?box.getBoundingClientRect():np?np.getBoundingClientRect():null;
  const tb=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-size'))||0;
  if(!r||r.width<200)r={left:0,right:innerWidth,top:tb,width:innerWidth};
  const w=Math.max(220,Math.min(440,r.width-24,innerWidth-24));
  if(document.body)bar.style.fontFamily=getComputedStyle(document.body).fontFamily;
  bar.style.width=w+'px';bar.style.left=Math.round(Math.max(12,Math.min(innerWidth-w-12,r.left+(r.width-w)/2)))+'px';bar.style.top=Math.round(Math.max(r.top,tb)+12)+'px'}
function closeFind(){const bar=document.getElementById('nd-find');if(bar)bar.remove();clearInterval(fd.timer);fd.timer=0;
  try{CSS.highlights.delete('nd-find');CSS.highlights.delete('nd-find-cur')}catch(e){}}
function openFind(){let bar=document.getElementById('nd-find');
  if(!bar){bar=document.createElement('div');bar.id='nd-find';bar.setAttribute('role','search');
    bar.innerHTML='<span class="nd-find-ico">'+FIND_ICON+'</span><input type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Find in read-along" aria-label="Find in read-along"><span class="nd-find-n" aria-live="polite"></span>'+
      '<button type="button" class="nd-find-nav" data-a="prev" title="Previous (Shift+Enter)" aria-label="Previous match">'+UP_ICON+'</button>'+
      '<button type="button" class="nd-find-nav" data-a="next" title="Next (Enter)" aria-label="Next match">'+DOWN_ICON+'</button>'+
      '<button type="button" class="nd-find-nav nd-find-play" data-a="play" title="Play from here" aria-label="Play from this match">'+PLAY_ICON+'</button>'+
      '<button type="button" data-a="close" title="Close (Esc)" aria-label="Close find">'+X_ICON+'</button>'+
      '<div class="nd-find-hint" hidden>Open a book’s read-along to search it.</div>';
    document.documentElement.appendChild(bar);
    const inp=bar.querySelector('input');let deb=0;
    inp.value=fd.q;
    inp.addEventListener('input',()=>{fd.q=inp.value;clearTimeout(deb);deb=setTimeout(()=>{runFind(false);showHit()},fd.src.length>3000?160:60)});
    inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();if(e.altKey||e.ctrlKey||e.metaKey)playHit();else stepFind(e.shiftKey?-1:1)}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFind()}});
    bar.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(!b)return;e.preventDefault();e.stopPropagation();
      const a=b.dataset.a;if(a==='prev')stepFind(-1);else if(a==='next')stepFind(1);else if(a==='play')playHit();else if(a==='close')closeFind();
      if(a!=='close'&&!ND_IOS)inp.focus()});
    bar.addEventListener('pointerdown',e=>e.stopPropagation());
    fd.timer=setInterval(()=>{if(!live()||!findOpen())return;placeFind();const k=fd.srcKey;findSource();if(fd.srcKey!==k&&fd.q)runFind(true);else{paintFind();updFindUi()}},400);
    placeFind();runFind(false);if(fd.q)showHit()}
  const inp=bar.querySelector('input');inp.focus();inp.select()}
W.__nd.openFind=openFind;W.__nd.closeFind=closeFind;
if(W.__nd.findKeys!==GEN){W.__nd.findKeys=GEN;
  on(W,'keydown',e=>{const k=(e.key||'').toLowerCase();
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&k==='f'){e.preventDefault();e.stopImmediatePropagation();openFind();return}
    if(!findOpen())return;
    if(k==='escape'){e.preventDefault();e.stopImmediatePropagation();closeFind();return}
    if(k==='f3'||((e.ctrlKey||e.metaKey)&&k==='g')){e.preventDefault();e.stopImmediatePropagation();stepFind(e.shiftKey?-1:1)}},true);
  on(W,'resize',()=>placeFind())}
function ensureFindBtn(){const np=document.querySelector('.nk-np');if(!np)return;
  const has=!!np.querySelector('.nk-ra__lines');let b=np.querySelector('#nd-find-btn');
  if(!has){if(b)b.remove();return}
  if(b)return;
  b=document.createElement('button');b.id='nd-find-btn';b.type='button';b.title='Find in read-along ('+(/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl+')+'F)';b.setAttribute('aria-label','Find in read-along');b.innerHTML=FIND_ICON;npTools(np).appendChild(b);
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();findOpen()?closeFind():openFind()})}
// ---------- Spotify-style extras: sleep timer, listening stats, keyboard shortcuts, miniplayer data ----------
const IS_MACISH=/Mac|iPhone|iPad/.test(navigator.platform)||document.documentElement.classList.contains('nd-mac');
const MOD=IS_MACISH?'⌘':'Ctrl+';
const MOON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
const MINI_ICON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><rect x="11.5" y="11.5" width="7" height="6" rx="1" fill="currentColor" stroke="none"/></svg>';
const MORE_ICON='<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const ndAudio=()=>[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc)||null;
const isTyping=el=>!!el&&(el.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName||''));
const fmtDur=s=>{s=Math.max(0,Math.round(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?(m?h+'h '+m+'m':h+'h'):m?m+'m':s?'<1m':'0m'};
// what's playing: book, part, chapter and the chapter's start/end inside this part
function nowInfo(){const a=ndAudio();if(!a)return null;
  const md=navigator.mediaSession&&navigator.mediaSession.metadata;
  const tEl=document.querySelector('.nk-bar__title'),sEl=document.querySelector('.nk-bar__sub');
  const part=((tEl&&tEl.textContent)||(md&&md.title)||'').trim();
  let book=((md&&md.album)||'').trim();if(!book)book=part.replace(/ +[0-9]+ *[-–] *[0-9]+$/,'').trim()||part;
  let chapter=sEl?sEl.textContent.trim():'';if(chapter===book||chapter===part)chapter='';
  const d=isFinite(a.duration)?a.duration:0,t=a.currentTime||0;
  let ticks=[...document.querySelectorAll('.nk-bar .nk-scrub__tick')];if(!ticks.length)ticks=[...document.querySelectorAll('.nk-scrub__tick')];
  let marks=ticks.map(e=>parseFloat(e.style.left)/100*d);
  try{const c=ndCtx();if(c&&c.engine&&Array.isArray(c.engine.chapterMarks))marks=marks.concat(c.engine.chapterMarks.map(m=>m.t))}catch(e){}
  marks=[...new Set(marks.filter(x=>x>0&&x<d).map(x=>Math.round(x*10)/10))].sort((x,y)=>x-y);
  let cs=0,ce=d;for(const x of marks){if(x<=t+0.5)cs=x;else{ce=x;break}}
  return {a:a,src:a.currentSrc,book:book,part:part,chapter:chapter,t:t,d:d,cs:cs,ce:ce,hasMarks:marks.length>0,rate:a.playbackRate||1,playing:!a.paused&&!a.ended,art:coverUrl()}}
function ndToast(msg){let t=document.getElementById('nd-toast');
  if(!t){t=document.createElement('div');t.id='nd-toast';t.setAttribute('role','status');document.documentElement.appendChild(t)}
  if(document.body)t.style.fontFamily=getComputedStyle(document.body).fontFamily;
  t.textContent=msg;t.classList.add('nd-show');clearTimeout(W.__nd.toastT);W.__nd.toastT=setTimeout(()=>t.classList.remove('nd-show'),2800)}
// small menus and dialogs in the site's style
function closePop(){const p=document.getElementById('nd-pop');if(p)p.remove()}
function popMenu(anchor,title,items){closePop();const p=document.createElement('div');p.id='nd-pop';p.setAttribute('role','menu');
  if(title){const h=document.createElement('div');h.className='nd-pop-head';h.textContent=title;p.appendChild(h)}
  for(const it of items){
    if(it.sep){const s=document.createElement('div');s.className='nd-pop-sep';p.appendChild(s);continue}
    if(it.note){const n=document.createElement('div');n.className='nd-pop-note';n.textContent=it.note;p.appendChild(n);continue}
    const b=document.createElement('button');b.type='button';b.className='nd-pop-item'+(it.on?' nd-on':'');b.setAttribute('role','menuitem');
    const l=document.createElement('span');l.textContent=it.label;b.appendChild(l);
    if(it.hint){const h=document.createElement('small');h.textContent=it.hint;b.appendChild(h)}
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();closePop();try{it.run()}catch(_){}});p.appendChild(b)}
  document.documentElement.appendChild(p);if(document.body)p.style.fontFamily=getComputedStyle(document.body).fontFamily;
  const r=anchor&&anchor.getBoundingClientRect?anchor.getBoundingClientRect():(anchor||{left:innerWidth/2,right:innerWidth/2,top:innerHeight/2,bottom:innerHeight/2,width:0});
  const pr=p.getBoundingClientRect();let x=r.left+(r.width||0)/2-pr.width/2;x=Math.max(8,Math.min(innerWidth-pr.width-8,x));
  let y=r.top-pr.height-8;if(y<8)y=Math.max(8,Math.min(innerHeight-pr.height-8,r.bottom+8));
  p.style.left=Math.round(x)+'px';p.style.top=Math.round(y)+'px';
  const f=p.querySelector('.nd-pop-item');if(f&&!ND_IOS)f.focus({preventScroll:true});return p}
function closeModal(){const m=document.getElementById('nd-modal');if(m)m.remove()}
function ndModal(title,sub){closePop();closeModal();const m=document.createElement('div');m.id='nd-modal';
  m.innerHTML='<div class="nd-modal-card" role="dialog" aria-modal="true"><button type="button" class="nd-modal-x" aria-label="Close">'+X_ICON+'</button><h2></h2><p class="nd-modal-sub"></p><div class="nd-modal-body"></div></div>';
  m.querySelector('h2').textContent=title;const sp=m.querySelector('.nd-modal-sub');if(sub)sp.textContent=sub;else sp.remove();
  m.addEventListener('pointerdown',e=>{if(e.target===m)closeModal()});m.querySelector('.nd-modal-x').addEventListener('click',closeModal);
  document.documentElement.appendChild(m);if(document.body)m.style.fontFamily=getComputedStyle(document.body).fontFamily;
  return m.querySelector('.nd-modal-body')}
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
// ---- sleep timer (Spotify: Now playing ... > Sleep timer) ----
if(W.__nd.sleepGen!==GEN){W.__nd.sleepGen=GEN;const S=W.__nd.sleepS||(W.__nd.sleepS={mode:'',end:0,src:'',cs:0,ce:0,vol:null,fadeA:null});const FADE=8;
  const restore=()=>{if(S.fadeA&&S.vol!=null){try{S.fadeA.volume=S.vol}catch(e){}}S.fadeA=null;S.vol=null};
  const fade=(a,rem)=>{if(ND_IOS||!a)return;if(rem>FADE){if(S.fadeA)restore();return}
    if(!S.fadeA){S.fadeA=a;S.vol=a.volume}try{a.volume=Math.max(0,Math.min(1,S.vol*rem/FADE))}catch(e){}};
  const sleepNote=()=>{try{const n=nowInfo();if(!n||!W.__nd.notes)return;const tEl=document.querySelector('.nk-bar__title');const href=tEl&&tEl.getAttribute('href');
      const clock=new Date().toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
      W.__nd.notes.add({id:'sleep-'+Date.now(),title:'Sleep timer paused '+(n.book||n.part||'your book'),text:(n.chapter?n.chapter+' · ':'')+'stopped at '+fmtT(n.t)+' ('+clock+')',act:href&&href.charAt(0)==='/'?'url:'+href:''})}catch(e){}};
  const stop=msg=>{if(msg)sleepNote();const a=ndAudio();if(a&&!a.paused)a.pause();setTimeout(restore,400);S.mode='';S.end=0;if(msg)ndToast(msg);paint()};
  const left=()=>{if(S.mode==='min')return Math.max(0,(S.end-Date.now())/1000);
    if(S.mode==='chapter'){const n=nowInfo();return n?Math.max(0,(S.ce-n.t)/(n.rate||1)):0}return 0};
  const label=()=>S.mode==='min'?fmtT(left()):S.mode==='chapter'?'End of chapter':'';
  const badge=()=>S.mode==='min'?String(Math.max(1,Math.ceil(left()/60))):S.mode==='chapter'?'Ch':'';
  function paint(){const on=!!S.mode,b=badge(),t=on?'Sleep timer · '+(S.mode==='min'?'stops in '+label():'stops at the end of this chapter'):'Sleep timer';
    for(const x of document.querySelectorAll('.nd-sleep-btn')){x.classList.toggle('nd-on',on);const s=x.querySelector('.nd-sleep-left');if(s&&s.textContent!==b)s.textContent=b;if(x.title!==t){x.title=t;x.setAttribute('aria-label',t)}}}
  function tick(){if(!S.mode)return;const n=nowInfo();
    if(S.mode==='min'){const rem=left();if(n&&n.playing)fade(n.a,rem);if(rem<=0)stop('Sleep timer: paused. Good night.');else paint();return}
    if(!n){paint();return}
    if(n.src!==S.src){stop('Sleep timer: paused at the end of the chapter.');return}
    if(n.t<S.cs-1||n.t>S.ce+5){S.cs=n.cs;S.ce=n.ce}// you skipped to another chapter: follow it
    if(n.t>=S.ce-0.15||n.a.ended){if(n.t>S.ce+0.05&&n.t-S.ce<5&&S.ce<n.d)try{n.a.currentTime=S.ce}catch(e){}stop('Sleep timer: paused at the end of the chapter.');return}
    if(n.playing)fade(n.a,(S.ce-n.t)/(n.rate||1));paint()}
  const sid=setInterval(()=>{if(!live()){clearInterval(sid);return}tick()},250);
  W.__nd.sleep={
    set(mode,mins){restore();if(mode==='min'){S.mode='min';S.end=Date.now()+mins*60000;ndToast('Sleep timer set for '+(mins>=60?(mins/60)+(mins===60?' hour':' hours'):mins+' minutes')+'.')}
      else{const n=nowInfo();if(!n){ndToast('Play a book first, then set the timer for the end of its chapter.');return}
        S.mode='chapter';S.src=n.src;S.cs=n.cs;S.ce=n.ce;ndToast(n.hasMarks?'Sleep timer: stops at the end of this chapter.':'Sleep timer: stops at the end of this part.')}
      paint()},
    off(){if(!S.mode)return;restore();S.mode='';paint();ndToast('Sleep timer off.')},
    state(){return {on:!!S.mode,mode:S.mode,label:label(),badge:badge()}},
    paint:paint,
    menu(anchor){const items=[];
      if(S.mode)items.push({note:S.mode==='min'?'Stops in '+label():'Stops at the end of this chapter'});
      [5,10,15,30,45,60].forEach(m=>items.push({label:m===60?'1 hour':m+' minutes',run:()=>W.__nd.sleep.set('min',m)}));
      items.push({label:'End of chapter',on:S.mode==='chapter',run:()=>W.__nd.sleep.set('chapter')});
      if(S.mode){items.push({sep:1});items.push({label:'Turn off timer',run:()=>W.__nd.sleep.off()})}
      popMenu(anchor,'Sleep timer',items)}}}
// ---- listening stats (kept on this device) ----
if(W.__nd.statsGen!==GEN){W.__nd.statsGen=GEN;if(W.__nd.stats&&W.__nd.stats.save)W.__nd.stats.save();const KEY='nd:stats';
  const load=()=>{try{const o=JSON.parse(localStorage.getItem(KEY)||'null');if(o&&o.v===1&&o.days&&o.books)return o}catch(e){}return {v:1,since:Date.now(),days:{},books:{}}};
  let st=load(),dirty=0,last=Date.now();
  const dayKey=d=>{d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  const save=()=>{dirty=0;try{
      const bk=Object.keys(st.books);if(bk.length>150)bk.sort((x,y)=>(st.books[x].last||0)-(st.books[y].last||0)).slice(0,bk.length-150).forEach(k=>delete st.books[k]);
      const cut=dayKey(new Date(Date.now()-400*864e5));for(const k of Object.keys(st.days))if(k<cut)delete st.days[k];
      localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}};
  const stid=setInterval(()=>{if(!live()){clearInterval(stid);return}const now=Date.now(),dt=Math.min(2,Math.max(0,(now-last)/1000));last=now;
    const n=nowInfo();if(!n||!n.playing||n.a.readyState<3||W.__nd.mirror)return;
    const k=dayKey();st.days[k]=(st.days[k]||0)+dt;
    const name=n.book||n.part||'Unknown';const e=st.books[name]||(st.books[name]={s:0});e.s+=dt;e.last=now;if(n.art&&n.art.length<500)e.art=n.art;
    dirty+=dt;if(dirty>=15)save()},1000);
  on(W,'pagehide',save);on(document,'visibilitychange',()=>{if(document.hidden)save()});
  W.__nd.stats={data:()=>st,dayKey:dayKey,save:save,reset(){st={v:1,since:Date.now(),days:{},books:{}};save()}}}
function openStats(){const S=W.__nd.stats,st=S.data();
  const since=new Date(st.since||Date.now()).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const body=ndModal('Your listening','Counted on this '+(ND_IOS?'device':'computer')+' since '+since+'.');
  const day=i=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()-i);return d};
  const val=i=>st.days[S.dayKey(day(i))]||0;
  let week=0;for(let i=0;i<7;i++)week+=val(i);
  let all=0;for(const k in st.days)all+=st.days[k];
  let streak=0;for(let i=val(0)>=60?0:1;i<400&&val(i)>=60;i++)streak++;
  const tiles=el('div','nd-st-tiles');
  [['Today',fmtDur(val(0))],['Last 7 days',fmtDur(week)],['Day streak',String(streak)],['All time',fmtDur(all)]].forEach(([k,v])=>{const t=el('div','nd-st-tile');t.append(el('b',null,v),el('span',null,k));tiles.appendChild(t)});
  body.appendChild(tiles);
  const chart=el('div','nd-st-chart');let max=60;for(let i=0;i<7;i++)max=Math.max(max,val(i));
  for(let i=6;i>=0;i--){const c=el('div','nd-st-col'+(i===0?' nd-today':''));const v=val(i);
    const bar=el('div','nd-st-bar');bar.style.height=Math.max(3,Math.round(v/max*100))+'%';bar.title=fmtDur(v);
    const wrap=el('div','nd-st-barwrap');wrap.appendChild(bar);
    c.append(el('small',null,v?fmtDur(v):''),wrap,el('span',null,i===0?'Today':day(i).toLocaleDateString(undefined,{weekday:'short'})));chart.appendChild(c)}
  body.appendChild(chart);
  const top=Object.entries(st.books).sort((x,y)=>y[1].s-x[1].s).slice(0,5);
  body.appendChild(el('h3','nd-st-h','Top books'));
  if(!top.length)body.appendChild(el('p','nd-st-empty','Play something and it will show up here.'));
  const tmax=top.length?top[0][1].s:1;
  top.forEach(([name,b],i)=>{const row=el('div','nd-st-row');row.appendChild(el('span','nd-st-rank',String(i+1)));
    const img=el('img','nd-st-art');img.alt='';if(b.art)img.src=b.art;else img.classList.add('nd-st-noart');img.onerror=()=>{img.removeAttribute('src');img.classList.add('nd-st-noart')};row.appendChild(img);
    const mid=el('div','nd-st-mid');mid.appendChild(el('div','nd-st-name',name));const meter=el('div','nd-st-meter');const f=el('i');f.style.width=Math.max(4,Math.round(b.s/tmax*100))+'%';meter.appendChild(f);mid.appendChild(meter);row.appendChild(mid);
    row.appendChild(el('span','nd-st-time',fmtDur(b.s)));body.appendChild(row)});
  const foot=el('div','nd-st-foot');const rs=el('button','nd-st-reset','Reset stats');rs.type='button';let armed=false;
  rs.addEventListener('click',()=>{if(!armed){armed=true;rs.textContent='Click again to reset';setTimeout(()=>{armed=false;rs.textContent='Reset stats'},3000);return}S.reset();openStats()});
  foot.appendChild(rs);body.appendChild(foot)}
// ---- keyboard shortcuts ----
function focusSearch(){const pick=()=>[...document.querySelectorAll('.nk-topbar input,input[type=search],input[placeholder*="Search" i]')].find(i=>i.getClientRects().length&&!i.closest('#nd-find'));
  let i=pick();if(i){i.focus();try{i.select()}catch(e){}return}
  const b=document.querySelector('.nk-topbar__search,button[aria-label="Search books"],a[aria-label*="search" i],button[aria-label*="search" i]');if(b)b.click();
  setTimeout(()=>{const j=pick();if(j)j.focus()},180)}
function openShortcuts(){const mac=IS_MACISH,desk=!ND_IOS;
  const body=ndModal('Keyboard shortcuts');
  const groups=[['Playback',[['Shift+←','Back 10 seconds'],['Shift+→','Forward 10 seconds']].concat(desk?[[mac?'⌘⇧M':'Ctrl+Shift+M','Miniplayer']]:[])],
    ['Read-along',[[MOD+'F','Find in read-along'],['Enter / Shift+Enter','Next / previous match'],[MOD+'Enter','Play from the match'],[desk?(mac?'⌘⇧F':'F10'):'','Full-window read-along'],['Esc','Close find, exit full window']].filter(r=>r[0])],
    ['App',[[MOD+'K','Search books'],[MOD+'/','Show these shortcuts']].concat(desk?[[mac?'⌘⇧T':'Ctrl+Shift+T','Themes'],[mac?'⌘,':'Ctrl+,','Discord status'],[mac?'⌘= / ⌘- / ⌘0':'Ctrl+= / Ctrl+- / Ctrl+0','Zoom in / out / reset'],[mac?'⌘[ / ⌘]':'Alt+← / Alt+→','Back / forward'],[mac?'⌘R':'Ctrl+R','Reload']]:[]).concat(desk&&!mac?[['F11','Full screen']]:[])]];
  for(const [g,rows] of groups){body.appendChild(el('h3','nd-st-h',g));const tb=el('div','nd-keys');
    for(const [k,what] of rows){const r=el('div','nd-key-row');r.appendChild(el('span',null,what));const kk=el('span','nd-key-combo');
      k.split(' / ').forEach((part,ix)=>{if(ix)kk.appendChild(el('i',null,'/'));kk.appendChild(el('kbd',null,part))});r.appendChild(kk);tb.appendChild(r)}
    body.appendChild(tb)}}
if(W.__nd.xKeys!==GEN){W.__nd.xKeys=GEN;
  on(W,'keydown',e=>{const k=(e.key||'').toLowerCase(),mod=e.ctrlKey||e.metaKey;
    if(mod&&!e.shiftKey&&!e.altKey&&(k==='k'||k==='l')){e.preventDefault();e.stopImmediatePropagation();closeModal();focusSearch();return}
    if(mod&&e.shiftKey&&k==='m'&&!ND_IOS&&window.ndApp){e.preventDefault();e.stopImmediatePropagation();window.ndApp.action('mini');return}
    if(mod&&(k==='/'||k==='?')){e.preventDefault();e.stopImmediatePropagation();document.getElementById('nd-modal')?closeModal():openShortcuts();return}
    if(k==='escape'&&(document.getElementById('nd-pop')||document.getElementById('nd-modal'))){e.preventDefault();e.stopImmediatePropagation();if(document.getElementById('nd-pop'))closePop();else closeModal();return}
    if(isTyping(e.target))return;
    if(e.shiftKey&&!mod&&!e.altKey&&(k==='arrowleft'||k==='arrowright')){const a=ndAudio();if(a){e.preventDefault();e.stopImmediatePropagation();a.currentTime=Math.max(0,a.currentTime+(k==='arrowleft'?-10:10))}}},true);
  on(W,'pointerdown',e=>{const p=document.getElementById('nd-pop');if(p&&!p.contains(e.target)&&!(e.target.closest&&e.target.closest('.nd-sleep-btn,.nd-more-btn,.nd-dev-btn,.nd-link-on')))closePop()},true);
  on(W,'resize',closePop)}
// ---- buttons: player bar (desktop) and the now-playing panel ----
function npTools(np){let t=np.querySelector('#nd-np-tools');if(!t){t=document.createElement('div');t.id='nd-np-tools';np.appendChild(t)}return t}
function sleepBtn(cls){const b=document.createElement('button');b.type='button';b.className='nd-sleep-btn '+cls;b.innerHTML=MOON+'<span class="nd-sleep-left"></span>';b.title='Sleep timer';b.setAttribute('aria-label','Sleep timer');
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(document.getElementById('nd-pop'))closePop();else W.__nd.sleep.menu(b)});return b}
function moreMenu(anchor){const items=(canLink()?[{label:'Devices…',run:()=>W.__nd.devMenu(anchor)}]:[]).concat([{label:'Sleep timer…',run:()=>W.__nd.sleep.menu(anchor)},{label:'Listening stats',run:openStats}]);
  if(window.ndApp){items.push({sep:1});items.push({label:'App settings…',run:()=>window.ndApp.menu(0,0)});items.push({label:'Check for updates',run:()=>window.ndApp.action('updates')})}
  popMenu(anchor,ND_IOS?'Nutty app':'Desktop app',items)}
function ensureBarTools(){const bar=document.querySelector('.nk-bar');let g=document.getElementById('nd-bar-tools');
  if(!bar||innerWidth<900){if(g)g.remove();return}
  if(g&&bar.contains(g))return;if(g)g.remove();
  const ref=bar.querySelector('button[aria-label="Up next"],button[aria-label*="Read-along" i],button[aria-label*="queue" i],button[aria-label*="volume" i],button[aria-label*="mute" i]');
  const host=ref&&ref.parentElement;if(!host)return;
  g=document.createElement('div');g.id='nd-bar-tools';
  if(!ND_IOS&&window.ndApp){const m=document.createElement('button');m.type='button';m.className='nd-bar-btn nd-mini-btn';m.innerHTML=MINI_ICON;m.title='Miniplayer ('+(IS_MACISH?'⌘⇧M':'Ctrl+Shift+M')+')';m.setAttribute('aria-label','Miniplayer');
    m.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.ndApp.action('mini')});g.appendChild(m)}
  if(canLink()){const d=document.createElement('button');d.type='button';d.className='nd-bar-btn nd-dev-btn';d.innerHTML=DEV_ICON;d.title='Devices';d.setAttribute('aria-label','Devices');
    d.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(document.getElementById('nd-pop'))closePop();else W.__nd.devMenu(d)});g.appendChild(d)}
  g.appendChild(sleepBtn('nd-bar-btn'));host.insertBefore(g,host.firstChild)}
function ensureExtras(){const np=document.querySelector('.nk-np');
  if(np){const t=npTools(np);if(!t.querySelector('.nd-sleep-btn'))t.appendChild(sleepBtn('nd-tool'));
    if(ND_IOS&&!t.querySelector('.nd-more-btn')){const m=document.createElement('button');m.type='button';m.className='nd-tool nd-more-btn';m.innerHTML=MORE_ICON;m.title='More';m.setAttribute('aria-label','More');
      m.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(document.getElementById('nd-pop'))closePop();else moreMenu(m)});t.appendChild(m)}}
  try{ensureBarTools()}catch(e){}
  W.__nd.sleep.paint()}
// what the desktop miniplayer shows
W.__nd.nowState=()=>{const n=nowInfo();if(!n)return {has:false};
  const ln=document.querySelector('.nk-ra__line[data-active]');let nx=ln&&ln.nextElementSibling;while(nx&&!(nx.classList&&nx.classList.contains('nk-ra__line')))nx=nx.nextElementSibling;
  let cueS=0,cueE=0;
  if(ln){try{const tx=ln.textContent||'',cues=getCues();if(cues){let c=null;for(const q of cues){if(q.text===tx&&n.t>=q.start-0.3&&n.t<=(q.end||q.start)+0.6){c=q;break}}
    if(!c)c=cues.find(q=>q.text===tx)||null;if(c&&c.end>c.start){cueS=c.start;cueE=c.end}}}catch(e){}}
  return {wbw:wbwOn,cueS:cueS,cueE:cueE,has:true,book:n.book,part:n.part,chapter:n.chapter,t:n.t,d:n.d,cs:n.cs,ce:n.ce,hasMarks:n.hasMarks,playing:n.playing,rate:n.rate,art:(()=>{try{return n.art&&n.art.length<2000?new URL(n.art,location.href).href:''}catch(e){return ''}})(),
    line:ln?(ln.textContent||'').trim():'',next:nx?(nx.textContent||'').trim():'',sleep:W.__nd.sleep.state()}};
W.__nd.openStats=openStats;W.__nd.openShortcuts=openShortcuts;
// ---------- iOS: lock screen / Control Center / headphone controls (the app handles them, see NowPlaying.swift) ----------
{
  const postNow=()=>{if(W.__nd.nowPost)W.__nd.nowPost(true)};
  const wakeBoost=()=>{for(const c of (window.__ndCtxs||[])){try{if(c.state!=='running'&&c.state!=='closed')c.resume()}catch(e){}}};
  const playBtn=want=>[...document.querySelectorAll('.nk-play')].find(b=>b.getAttribute('aria-label')===want&&b.getClientRects().length)||document.querySelector('.nk-play[aria-label="'+want+'"]');
  // the app calls this; returns false when there's nothing to act on yet (it then tries again)
  W.__nd.remote=(cmd,arg)=>{if(!live())return false;const a=ndAudio();
    if(cmd==='play'){wakeBoost();if(a&&!a.paused)return true;const b=playBtn('Play');
      if(b)b.click();else if(a){const p=a.play();if(p&&p.catch)p.catch(()=>{})}else return false;
      setTimeout(wakeBoost,250);setTimeout(()=>postNow(),400);return true}
    if(cmd==='pause'){if(!a)return false;if(a.paused)return true;const b=playBtn('Pause');if(b)b.click();else a.pause();setTimeout(()=>postNow(),300);return true}
    if(!a)return false;const d=isFinite(a.duration)?a.duration:0;
    if(cmd==='skip')a.currentTime=Math.max(0,Math.min(d||1e9,(a.currentTime||0)+(+arg||0)));
    else if(cmd==='seek')a.currentTime=Math.max(0,Math.min(d||1e9,+arg||0));
    setTimeout(()=>postNow(),300);return true};
  // Siri and, on a computer, voice assistants ("Play <book> in Nutty", "Resume Nutty"): the app calls this until it returns true
  const pathOf=h=>{try{return new URL(h,location.href).pathname.replace(/\/+$/,'')}catch(e){return ''}};
  const barHref=()=>{const e=document.querySelector('.nk-bar__title');const h=e&&e.getAttribute('href');try{return h?new URL(h,location.href).href:''}catch(x){return ''}};
  const normT=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const resumeBtn=()=>{const m=document.querySelector('main')||document.body;
    const ok=b=>b.getClientRects().length&&!b.disabled&&!b.closest('.nk-bar,.nk-fp,.nk-np,#nd-pop,nav,header');
    const lbl=b=>((b.getAttribute('aria-label')||'')+' '+(b.textContent||'')).trim();
    const all=[...m.querySelectorAll('button,a[role=button]')].filter(ok);
    return all.find(b=>/^(resume|continue)/i.test(lbl(b)))||all.find(b=>/^(play|listen|start)/i.test(lbl(b)))||null};
  let siriAt=0;
  W.__nd.siriPlay=(href,title)=>{if(!live())return false;
    const want=href?pathOf(href):'',cur=pathOf(barHref()),a=ndAudio(),n=nowInfo();
    const same=!href||(want&&cur===want)||(title&&n&&normT(n.book)===normT(title));
    if(same&&(a||!href))return W.__nd.remote('play');
    if(!want)return false;
    if(pathOf(location.href)!==want){if(Date.now()-siriAt>6000){siriAt=Date.now();location.href=new URL(href,location.href).href}return 'nav'}
    const b=resumeBtn();if(!b)return false;
    if(Date.now()-siriAt<2500)return 'wait';
    siriAt=Date.now();wakeBoost();b.click();
    setTimeout(()=>{const x=ndAudio();if(x&&x.paused)W.__nd.remote('play')},1800);
    return 'clicked'};
if(ND_IOS){
  let last='',lastAt=0;
  function nowPost(force){if(!live()||W.__nd.mirror||!window.ndApp||typeof window.ndApp.now!=='function')return;
    const n=nowInfo();let st;
    if(!n||!n.src)st={has:false};
    else{const art=(()=>{try{return n.art&&n.art.length<2000?new URL(n.art,location.href).href:''}catch(e){return ''}})();
      st={has:true,playing:n.playing,title:n.chapter||n.part||n.book,book:n.book,artist:n.chapter&&n.part!==n.book?n.part:'Nutty Audiobooks',t:n.t,d:n.d,cs:n.cs,ce:n.ce,rate:n.rate,art:art,href:barHref()}}
    const key=st.has?[st.playing,st.title,st.book,st.rate,Math.round(st.d),st.art,st.href].join('|'):'none';
    if(!force&&key===last&&Date.now()-lastAt<15000)return;
    last=key;lastAt=Date.now();try{window.ndApp.now(st)}catch(e){}}
  W.__nd.nowPost=nowPost;
  if(W.__nd.nowGen!==GEN){W.__nd.nowGen=GEN;
    for(const ev of ['play','playing','pause','ended','seeked','ratechange','loadedmetadata','emptied'])
      on(document,ev,e=>{if(e.target&&(e.target.tagName==='AUDIO'||e.target.tagName==='VIDEO')){if(ev==='play'||ev==='playing')wakeBoost();setTimeout(()=>nowPost(true),ev==='loadedmetadata'?600:60)}},true);
    // the app came back to the front: the booster may have been put to sleep while it was away
    on(document,'visibilitychange',()=>{if(document.visibilityState==='visible'){const a=ndAudio();if(a&&!a.paused)wakeBoost();nowPost(true)}});
    setInterval(()=>{try{nowPost(false)}catch(e){}},2000)}
}
}
// ---------- your other devices (like Spotify Connect) ----------
// The app carries the messages between your linked devices (core/link.js, ios/Sources/DeviceLink.swift).
// Here: say what's playing on this device, show what's playing on another, and move playback between them.
const DEV_ICON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="13" height="10" rx="1.5"/><path d="M5.5 18h6"/><rect x="16.5" y="9" width="5.5" height="11" rx="1.3"/></svg>';
const ON_ICON='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M11.5 7.5v9L8.2 14H6.5v-4h1.7z" fill="currentColor" stroke-linejoin="round" stroke-width="1"/><path d="M14.6 9.6a3.6 3.6 0 0 1 0 4.8M17 7.7a6.5 6.5 0 0 1 0 8.6" stroke-width="1.8"/></svg>';
const PAUSE_ICON='<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const canLink=()=>!!(window.ndApp&&typeof window.ndApp.link==='function');
if(W.__nd.linkGen!==GEN){W.__nd.linkGen=GEN;
  const L=W.__nd.linkS||(W.__nd.linkS={on:false,id:'',name:'',state:'off',code:'',play:{},hide:{},synced:false,joining:0});
  const HELLO='nd:link-hello',DEVS='nd:link-devs',SENT='nd:link-sent',JOB='nd:link-job';
  const STALE=13*60000,PAUSED=30*60000,BEAT=10*60000;
  const jget=(k,s)=>{try{return JSON.parse((s||localStorage).getItem(k)||'null')}catch(e){return null}};
  const jset=(k,v,s)=>{try{v==null?(s||localStorage).removeItem(k):(s||localStorage).setItem(k,JSON.stringify(v))}catch(e){}};
  const cut=(x,n)=>String(x||'').slice(0,n);
  const norm=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const send=m=>{try{window.ndApp.link('send',m)}catch(e){}};
  const siteUrl=h=>{if(!h)return '';try{const u=new URL(h,location.href);return u.origin===location.origin?u.href:''}catch(e){return ''}};
  const picUrl=h=>{if(!h)return '';try{const u=new URL(h,location.href);return u.protocol==='https:'&&u.href.length<700?u.href:''}catch(e){return ''}};
  const num=x=>typeof x==='number'&&isFinite(x)?x:0;
  // the player's own data: the part being played, the book's parts and how to play one
  function barProps(){const bar=document.querySelector('.nk-bar');if(!bar)return null;
    const k=Object.keys(bar).find(x=>x.indexOf('__reactFiber$')===0);let f=k&&bar[k];
    for(let i=0;f&&i<60;i++,f=f.return){const c=f.memoizedProps;if(c&&Array.isArray(c.chapters)&&typeof c.onPlayPart==='function')return c}
    return null}
  const cidOf=x=>typeof x==='string'&&/^[A-Za-z0-9-]{1,64}$/.test(x)?x:'';
  // ---- what's playing here
  function mine(){if(M)return null;const n=nowInfo();if(!n||!n.src||!n.part||/\(preview\)/i.test(n.part))return null;
    const a=document.querySelector('.nk-bar__title');const h=a&&a.getAttribute('href');
    let tr=null;try{tr=(barProps()||{}).track}catch(e){}// which read-along text goes with it
    return {cid:tr&&tr.subtitleUrl?cidOf(tr.chapterId):'',playing:n.playing,book:cut(n.book,200),part:cut(n.part,200),chapter:cut(n.chapter,200),t:Math.round(n.t*10)/10,d:Math.round(n.d*10)/10,rate:n.rate,art:picUrl(n.art),href:h?siteUrl(h).slice(0,500):''}}
  const at=(s,t0,now)=>{const t=s.t+(s.playing?Math.max(0,now-t0)/1000*(s.rate||1):0);return s.d>0?Math.min(s.d,t):t};
  let quietUntil=Date.now()+6000,lastSend=0,due=0;
  // Sent when something changes (play, pause, a jump, a new chapter), plus every 10 minutes while playing;
  // the other device works out the position in between. The free service allows 250 messages a day.
  function report(force,re){if(!L.on)return;const now=Date.now(),s=mine(),was=jget(SENT);
    if(!s&&!(was&&was.s.playing))return;
    if(!s||!s.playing){// a page that is still loading isn't "stopped"; and a book that was only opened isn't news
      if(!was||!was.s.playing||(now<quietUntil&&!force))return}
    const cur=s||{...was.s,playing:false,t:at(was.s,was.at,Math.min(now,was.seen||now))};
    const key=[cur.playing,cur.book,cur.part,cur.chapter,cur.rate,cur.cid].join('|');
    const jump=!was||Math.abs(at(was.s,was.at,now)-cur.t)>5;
    if(was&&key===was.key&&!jump&&now-was.at<BEAT){due=0;if(!was.seen||now-was.seen>5000){was.seen=now;jset(SENT,was)}return}
    if(!due)due=now+(was&&was.s.playing!==cur.playing?300:1500);// let a run of skips settle
    if(!force&&(now<due||now-lastSend<2500))return;
    due=0;lastSend=now;jset(SENT,{s:cur,at:now,key:key,seen:now});send(re?{k:'state',s:cur,re:1}:{k:'state',s:cur})}
  // ---- the other devices
  const devs=()=>{const d=jget(DEVS);return d&&typeof d==='object'?d:{}};
  function sawDev(id,name){const d=devs(),was=d[id];if(!was||was.name!==name||Date.now()-was.at>60000){d[id]={name:name,at:Date.now()};jset(DEVS,d)}return !was}
  const nameOf=id=>{const all=devs(),n=(all[id]||{}).name||'your other device';
    return n};
  function other(){// the device to show: the one that's playing, else the one paused most recently
    const now=Date.now();let best=null;
    for(const id of Object.keys(L.play)){const p=L.play[id],age=now-p.at;
      if(age>(p.s.playing?STALE:PAUSED)||(p.s.playing&&p.s.d>0&&at(p.s,p.at,now)>=p.s.d&&age>60000))continue;
      if(!best||(p.s.playing?1:0)>(best.s.playing?1:0)||(p.s.playing===best.s.playing&&p.at>best.at))best={id:id,s:p.s,at:p.at}}
    return best}
  const hello=want=>{jset(HELLO,Date.now());send({k:'hi',want:!!want})};
  function readState(s){if(!s||typeof s!=='object'||!s.part)return null;
    return {cid:cidOf(s.cid),playing:!!s.playing,book:cut(s.book,200),part:cut(s.part,200),chapter:cut(s.chapter,200),t:Math.max(0,num(s.t)),d:Math.max(0,num(s.d)),rate:Math.min(4,Math.max(.25,num(s.rate)||1)),art:picUrl(s.art),href:siteUrl(s.href||'')}}
  // the app calls this with news from the other devices
  W.__nd.linkIn=ev=>{if(!live()||!ev)return;
    if(ev.type==='status'){const was=L.on;L.on=!!ev.on;L.id=ev.id;L.name=ev.name;L.state=ev.state;
      if(!L.on){L.play={};L.code='';jset(DEVS,null);jset(SENT,null);jset(HELLO,null)}
      else if(L.state==='online'){if(!was||L.joining||Date.now()-(jget(HELLO)||0)>6*3600000)hello(true);L.joining=0}
      paintModal();paint();return}
    if(ev.type==='code'){L.code=String(ev.code||'');paintModal();return}
    if(ev.type==='badcode'){L.joining=0;L.err='That code isn’t right. It has 12 letters and numbers.';paintModal();return}
    if(ev.type==='limit'){if(Date.now()-(L.limitAt||0)>3600000){L.limitAt=Date.now();ndToast('Your devices have used today’s free messages. Device switching is back tomorrow.')}return}
    const m=ev.data;if(ev.type!=='msg'||!m||!m.d||m.d===L.id)return;const id=cut(m.d,64),now=Date.now();
    if(m.k==='bye'){const d=devs();delete d[id];jset(DEVS,d);delete L.play[id];paintModal();paint();return}
    const fresh=sawDev(id,cut(m.n,40)||'Device');
    if(m.k==='hi'){if(m.want){send({k:'hi'});if(now-ev.at<60000){const s=mine();if(s&&s.playing)report2()}}}
    else if(m.k==='state'){const s=readState(m.s),was=L.play[id];
      if(s&&(!was||num(m.q)>was.q)){if(s.playing&&(!was||!was.s.playing))delete L.hide[id];{
        if(L.askAt&&m.re){const trip=now-L.askAt;if(trip<4000)L.lag=trip/2;L.askAt=0}
        const a=Math.min(now,num(ev.at)||now);L.play[id]={s:s,at:now-a<300?a-(L.lag||0):a,q:num(m.q),heard:now}}}}
    else if(m.k==='cmd'&&m.to===L.id&&now-ev.at<30000)obey(m,id,num(ev.at)||now);
    if(fresh)paintModal();paint()};
  const report2=re=>{const w=jget(SENT);if(w){w.at=0;jset(SENT,w)}report(true,re)};
  function obey(m,from,sent){const c=m.c,now=Date.now();
    if(M){if(c==='play'&&now-sent<8000){L.hide[M.id]=1;mirrorOff()}else if(c!=='take')return}
    if(c==='play'&&now-sent>8000)return;
    if(c==='pause'||c==='play'){W.__nd.remote(c);setTimeout(()=>report(true),700)}
    else if(c==='seek'){W.__nd.remote('seek',num(m.v));setTimeout(report2,400)}
    else if(c==='sync'){if(mine())report2(true)}
    else if(c==='take'){const s=readState(m.s);if(s)begin(s,Date.now(),from)}}
  const cmd=(id,c,x)=>send(Object.assign({k:'cmd',to:id,c:c},x||{}));
  // ---- moving playback here: open the same book and part, go to the same spot, play, then pause the other device.
  // The other device keeps playing until this one has started, so nothing is lost if the book can't be opened.
  // Kept in sessionStorage because opening the book can reload the page.
  function begin(s,t0,from){mirrorOff();jset(JOB,{s:s,at:t0,from:from,till:Date.now()+45000,tries:0,part:0},sessionStorage);
    ndToast('Moving '+(s.book||s.part)+' here…');step();paint()}
  const job=()=>{const j=jget(JOB,sessionStorage);return j&&j.s?j:null};
  const endJob=()=>{jset(JOB,null,sessionStorage);paint()};
  // several parts can share a title (a remake next to the original): take the one with the closest length
  const closest=(list,d,len)=>d>0?[...list].sort((a,b)=>Math.abs((len(a)||0)-d)-Math.abs((len(b)||0)-d))[0]:list[0];
  function pickPart(s,pos){const want=norm(s.part),c=barProps();if(!c)return '';
    let hits=c.chapters.filter(x=>s.cid&&x.id===s.cid);if(!hits.length)hits=c.chapters.filter(x=>norm(x.title)===want);if(!hits.length)return '';
    const p=closest(hits,s.d,x=>x.duration_minutes*60);if(p.locked)return 'locked';
    c.onPlayPart(p,{position:Math.floor(pos),autoplay:true});return 'ok'}
  // the part's own play button on the book's page
  function partBtn(s){try{if(new URL(s.href).pathname!==location.pathname)return null}catch(e){return null}
    const want=norm('Play '+s.part);return [...document.querySelectorAll('main button[aria-label^="Play "]')].find(b=>!b.disabled&&norm(b.getAttribute('aria-label'))===want)||null}
  let stepping=0;
  function step(){const j=job();if(!j)return;const now=Date.now();if(now<stepping)return;stepping=now+350;
    if(now>j.till){endJob();ndToast('Couldn’t open that part here. It’s still on '+nameOf(j.from)+'.');return}
    const n=nowInfo(),want=norm(j.s.part);
    // the newest position the other device reported, if it's still on the same part
    const p=L.play[j.from];if(p&&p.at>j.at&&norm(p.s.part)===want){j.s=p.s;j.at=p.at}
    if(n&&n.src&&norm(n.part)===want){
      if(n.a.readyState<1){jset(JOB,j,sessionStorage);return}
      const goal=at(j.s,j.at,now),off=Math.abs(n.t-goal);
      if(off>2){j.good=0;if(j.tries++<8){W.__nd.remote('seek',goal);if(!n.playing)W.__nd.remote('play')}
        jset(JOB,j,sessionStorage);stepping=now+900;return}
      if(!n.playing){j.good=0;W.__nd.remote('play');jset(JOB,j,sessionStorage);stepping=now+900;return}
      // right part, right spot, playing: check once more, in case the site jumps to its own saved place
      if(!j.good){j.good=now;jset(JOB,j,sessionStorage);return}
      if(now-j.good<600)return;
      endJob();cmd(j.from,'pause');const q=L.play[j.from];if(q)q.s={...q.s,t:at(q.s,q.at,now),playing:false},q.at=now;L.hide[j.from]=1;
      if(F.open)closeFollow();report2();ndToast('Playing on this device.');return}
    j.good=0;
    if(n&&n.src&&norm(n.book)===norm(j.s.book)){// right book, wrong part
      if(now-j.part>4000){j.part=now;let r='';try{r=pickPart(j.s,at(j.s,j.at,now))}catch(e){}
        if(r==='locked'){endJob();ndToast('That part is locked on this device.');return}}
      jset(JOB,j,sessionStorage);return}
    jset(JOB,j,sessionStorage);stepping=now+900;
    if(!j.s.href){endJob();ndToast('Open '+(j.s.book||'the book')+' here first, then try again.');return}
    const pb=partBtn(j.s);if(pb){if(now-j.part>5000){j.part=now;jset(JOB,j,sessionStorage);pb.click()}return}
    W.__nd.siriPlay(j.s.href,j.s.book)}
  function takeFrom(o){begin(o.s,o.at,o.id)}
  function sendTo(id){const s=mine();if(!s){ndToast('Play a book first.');return}
    cmd(id,'take',{s:s});ndToast('Asking '+nameOf(id)+' to play…');const t0=Date.now();
    const iv=setInterval(()=>{const p=L.play[id];if(p&&p.s.playing&&p.at>t0){clearInterval(iv);ndToast('Playing on '+nameOf(id)+'.')}
      else if(Date.now()-t0>25000){clearInterval(iv);ndToast(nameOf(id)+' didn’t answer. Open Nutty on it, then try again.')}},500)}
  // ---- read along with the other device: Nutty's own read-along text for that part, following the sound over there
  const F=L.follow||(L.follow={});F.open=false;
  const TEXT_ICON='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 11h16M4 16h9"/></svg>';
  const secs=x=>{const p=String(x||'').trim().replace(',','.').split(':').map(Number);return p.length&&p.every(isFinite)?p.reduce((a,b)=>a*60+b,0):NaN};
  function readCues(t){const out=[];for(const block of String(t||'').replace(/\r\n/g,'\n').split(/\n\s*\n/)){const ls=block.trim().split('\n'),i=ls.findIndex(l=>l.includes('-->'));if(i<0)continue;
      const [a,b]=ls[i].split('-->'),s=secs(a),e=secs(b.trim().split(/\s+/)[0]),x=ls.slice(i+1).join(' ').trim();if(x&&isFinite(s))out.push({start:s,end:isFinite(e)?e:s,text:x})}
    return out}
  // ask for the exact position, and time the answer so the delay on the way can be taken off
  function askSync(){const o=F.open&&L.play[F.id];if(!o||document.hidden)return;L.askAt=Date.now();cmd(F.id,'sync')}
  function closeFollow(){F.open=false;const x=document.getElementById('nd-follow');if(x)x.remove();clearInterval(F.timer);if(F.lock){try{F.lock.release()}catch(e){}F.lock=null}paint()}
  const keepAwake=()=>{try{if(navigator.wakeLock&&!document.hidden)navigator.wakeLock.request('screen').then(l=>{if(F.open)F.lock=l;else l.release()}).catch(()=>{})}catch(e){}};
  const say=t=>{const b=document.querySelector('#nd-follow .nd-fo-lines');if(b){b.textContent='';b.appendChild(el('div','nd-fo-msg',t))}F.cues=[];F.cur=-1};
  async function loadCues(cid){F.cid=cid;say('Loading the text…');
    try{const r=await fetch('/api/subtitle/'+cid);if(F.cid!==cid||!F.open)return;
      if(r.status===401||r.status===403){say('Read-along isn’t available on this account.');return}
      if(!r.ok)throw 0;const cues=readCues(await r.text());if(F.cid!==cid||!F.open)return;if(!cues.length)throw 0;
      const b=document.querySelector('#nd-follow .nd-fo-lines');b.textContent='';const fr=document.createDocumentFragment();
      cues.forEach((c,i)=>{const p=el('p','nd-fo-line',c.text);p.dataset.i=i;fr.appendChild(p)});b.appendChild(fr);F.cues=cues;F.cur=-1;F.free=false}
    catch(e){if(F.cid===cid&&F.open)say('The read-along text could not be loaded.')}}
  function openFollow(id){const o=L.play[id];if(!o)return;closeFollow();F.open=true;F.id=id;F.cid='';F.free=false;F.cues=[];F.cur=-1;
    const x=el('div');x.id='nd-follow';x.setAttribute('role','dialog');x.setAttribute('aria-label','Read along');
    x.innerHTML='<div class="nd-fo-head"><div class="nd-fo-mid"><div class="nd-link-title"></div><div class="nd-link-sub">'+DEV_ICON+'<span></span></div></div><button type="button" class="nd-link-pp nd-fo-x" aria-label="Close">'+X_ICON+'</button></div><div class="nd-fo-lines"></div><button type="button" class="nd-fo-back" hidden>Back to the narrator</button><div class="nd-fo-foot"><button type="button" class="nd-fo-skip" data-v="-10" aria-label="Back 10 seconds">−10</button><button type="button" class="nd-link-pp nd-fo-pp"></button><button type="button" class="nd-fo-skip" data-v="10" aria-label="Forward 10 seconds">+10</button><button type="button" class="nd-link-here">Play here</button></div>';
    if(document.body)x.style.fontFamily=getComputedStyle(document.body).fontFamily;x.style.setProperty('--nd-fo-gap',gap()+'px');
    document.documentElement.appendChild(x);const box=x.querySelector('.nd-fo-lines');
    x.querySelector('.nd-fo-x').addEventListener('click',closeFollow);
    x.querySelector('.nd-fo-pp').addEventListener('click',()=>{toggleOn(F.id);paintFollow()});
    for(const b of x.querySelectorAll('.nd-fo-skip'))b.addEventListener('click',()=>{const p=L.play[F.id];if(p)seekOn(F.id,at(p.s,p.at,Date.now())+ +b.dataset.v)});
    x.querySelector('.nd-link-here').addEventListener('click',()=>{const p=L.play[F.id];if(p&&!job())takeFrom({id:F.id,s:p.s,at:p.at})});
    x.querySelector('.nd-fo-back').addEventListener('click',()=>{F.free=false;F.cur=-1});
    const free=()=>{F.free=true};box.addEventListener('wheel',free,{passive:true});box.addEventListener('touchmove',free,{passive:true});
    box.addEventListener('click',e=>{const p=e.target.closest&&e.target.closest('.nd-fo-line'),c=p&&F.cues[p.dataset.i];if(c){F.free=false;seekOn(F.id,c.start)}});
    keepAwake();askSync();clearInterval(F.timer);F.timer=setInterval(()=>{if(!live()){clearInterval(F.timer);return}askSync()},300000);
    paint();const loop=()=>{if(!live()||!F.open||F.box!==x)return;try{paintFollow()}catch(e){}requestAnimationFrame(loop)};F.box=x;loop()}
  function toggleOn(id){const p=L.play[id];if(!p)return;const now=Date.now(),go=!p.s.playing;cmd(id,go?'play':'pause');p.s={...p.s,t:at(p.s,p.at,now),playing:go};p.at=now}
  let seekT=0;function seekOn(id,t){const p=L.play[id];if(!p)return;t=Math.max(0,p.s.d?Math.min(p.s.d-1,t):t);p.s={...p.s,t:t};p.at=Date.now();
    // dragging the bar moves it many times: send where it ends up
    clearTimeout(seekT);seekT=setTimeout(()=>{const q=L.play[id];if(q)cmd(id,'seek',{v:Math.round(at(q.s,q.at,Date.now())*10)/10})},300)}
  function paintFollow(){const x=F.box,o=L.play[F.id];if(!x||!x.isConnected)return;if(!o||!L.on){closeFollow();return}
    const s=o.s,now=Date.now(),t=at(s,o.at,now),set=(q,v)=>{const e=x.querySelector(q);if(e.textContent!==v)e.textContent=v};
    set('.nd-link-title',[s.book||s.part,s.chapter].filter(Boolean).join(' · '));
    set('.nd-link-sub span',(s.playing?'Following ':'Paused on ')+nameOf(F.id)+' · '+fmtT(t));
    const pp=x.querySelector('.nd-fo-pp'),lbl=(s.playing?'Pause ':'Play ')+'on '+nameOf(F.id);if(pp.title!==lbl){pp.title=lbl;pp.setAttribute('aria-label',lbl);pp.innerHTML=s.playing?PAUSE_ICON:PLAY_ICON}
    const h=x.querySelector('.nd-link-here'),j=!!job();h.disabled=j;set('.nd-link-here',j?'Moving…':'Play here');
    if(s.cid&&s.cid!==F.cid)loadCues(s.cid);else if(!s.cid&&F.cid!=='none'){F.cid='none';say('This part has no read-along text, or '+nameOf(F.id)+' needs the latest Nutty update.')}
    x.querySelector('.nd-fo-back').hidden=!F.free||!F.cues.length;
    if(!F.cues.length)return;const cues=F.cues;let lo=0,hi=cues.length-1,i=0;while(lo<=hi){const m=(lo+hi)>>1;if(cues[m].start<=t){i=m;lo=m+1}else hi=m-1}
    const box=x.querySelector('.nd-fo-lines');
    if(i!==F.cur){const was=box.querySelector('.nd-now');if(was){was.classList.remove('nd-now');was.textContent=cues[was.dataset.i].text}
      const jump=F.cur<0||Math.abs(i-F.cur)>6;F.cur=i;const p=box.children[i],text=cues[i].text;p.classList.add('nd-now');p.textContent='';F.words=wordsOf(text);F.k=-1;let pos=0;
      F.spans=F.words.map(w=>{if(w.s>pos)p.appendChild(document.createTextNode(text.slice(pos,w.s)));const sp=el('span',null,text.slice(w.s,w.e));p.appendChild(sp);pos=w.e;return sp});
      if(!F.free)p.scrollIntoView({block:'center',behavior:jump?'auto':'smooth'})}
    const c=cues[i],ws=F.words;let k=ws.length;
    if(wbwOn&&ws.length&&c.end>c.start){const goal=Math.max(0,Math.min(1,(t-c.start)/(c.end-c.start)))*ws.total;k=0;while(k<ws.length-1&&ws[k].b<=goal)k++}
    if(k!==F.k){F.k=k;F.spans.forEach((sp,n)=>{sp.className=n<k?'nd-said':n===k?'nd-word':''})}}
  on(document,'visibilitychange',()=>{if(F.open&&!document.hidden){keepAwake();setTimeout(askSync,1500)}});
  on(W,'keydown',e=>{if(F.open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeFollow()}},true);
  // ---- Nutty's own player follows the other device (and controls it), like Spotify's bar does.
  // While another device plays, this page's paused audio element answers with the other device's position and
  // passes play, pause and jumps on to it. So the site's bar, chapters and read-along panel all move by themselves,
  // without playing (or downloading) anything here. Taken off again as soon as this device should play.
  if(W.__nd.mirrorOff)try{W.__nd.mirrorOff(true)}catch(e){}
  let M=null,ownLoad=0,holdOff=0,askedPart='';const HME=HTMLMediaElement.prototype;
  const realPaused=a=>Object.getOwnPropertyDescriptor(HME,'paused').get.call(a);
  const mPos=()=>{const p=M&&L.play[M.id];return p?at(p.s,p.at,Date.now()):0};
  const fire=(a,type)=>a.dispatchEvent(new Event(type));
  function mirrorOn(a,id){M={a:a,id:id,since:Date.now(),playing:null,wake:0};W.__nd.mirror=true;
    const def=(k,d)=>Object.defineProperty(a,k,Object.assign({configurable:true},d));
    def('currentTime',{get:mPos,set:v=>{if(M&&Date.now()-M.since>600)seekOn(M.id,+v||0)}});
    def('paused',{get:()=>M&&M.tick?true:!(M&&L.play[M.id]&&L.play[M.id].s.playing)});
    def('ended',{get:()=>false});
    def('pause',{value:()=>{const p=M&&L.play[M.id];if(p&&p.s.playing)toggleOn(M.id)}});
    def('play',{value:()=>{const p=M&&L.play[M.id];if(!p){mirrorOff();return a.play()}
      if(!p.s.playing){const m=M,t0=Date.now();toggleOn(M.id);clearTimeout(m.wake);
        // a phone that was paused in the background is asleep and can't hear us: play here instead
        m.wake=setTimeout(()=>{const q=L.play[m.id];if(M!==m||(q&&q.heard>t0))return;q.s={...q.s,playing:false,t:Math.max(0,q.s.t)};q.at=Date.now();L.hide[m.id]=1;
          mirrorOff();W.__nd.remote('play');ndToast(nameOf(m.id)+' didn’t answer, so it’s playing here.');paint()},5000)}
      return Promise.resolve()}});
    fire(a,'seeked');mirrorTick()}
  function mirrorOff(keep){const m=M;if(!m)return;const t=mPos();clearTimeout(m.wake);M=null;W.__nd.mirror=false;
    for(const k of ['currentTime','paused','ended','pause','play'])delete m.a[k];
    if(!keep&&m.a.readyState>0&&t>0)try{m.a.currentTime=t}catch(e){}// stay at the same spot
    if(m.playing&&realPaused(m.a))fire(m.a,'pause')}
  W.__nd.mirrorOff=mirrorOff;
  function mirrorTick(){const o=L.on&&!job()?other():null,a=M?M.a:ndAudio(),now=Date.now();
    if(M&&(!o||o.id!==M.id||L.hide[o.id]||!a.isConnected||!realPaused(a)||a.error)){mirrorOff(!a.isConnected);return}
    if(!o||!a||L.hide[o.id]||now<holdOff||!realPaused(a)||a.error)return;
    const c=barProps(),tr=c&&c.track;if(!tr||tr.preview||!o.s.cid)return;
    if(tr.chapterId!==o.s.cid){if(M)mirrorOff(true);
      // the other device is on another part of the book that's open here: open that part too, without playing it
      const p=o.s.playing&&askedPart!==o.s.cid&&c.chapters.find(x=>x.id===o.s.cid);
      if(p&&!p.locked){askedPart=o.s.cid;ownLoad=now+15000;c.onPlayPart(p,{position:Math.floor(at(o.s,o.at,now)),autoplay:false})}
      return}
    askedPart='';
    if(!M){if(o.s.playing&&a.readyState>0)mirrorOn(a,o.id);return}
    if(M.playing!==o.s.playing){M.playing=o.s.playing;fire(a,M.playing?'play':'pause')}
    if(M.playing||M.t!==o.s.t){M.t=o.s.t;M.tick=true;try{fire(a,'timeupdate')}finally{if(M)M.tick=false}}}// (a tick isn't counted as listening here)
  // another book or part was opened here: this device is on its own again
  on(document,'emptied',e=>{if(!e.target||e.target.tagName!=='AUDIO')return;if(M&&M.a===e.target)mirrorOff(true);if(Date.now()>ownLoad)holdOff=Date.now()+8000},true);
  const mt=setInterval(()=>{if(!live()){clearInterval(mt);return}try{mirrorTick()}catch(e){}},250);
  // ---- the "playing on another device" strip
  function paint(){let x=document.getElementById('nd-link');const o=L.on?other():null,n=nowInfo(),j=job();
    for(const b of document.querySelectorAll('.nd-dev-btn'))b.classList.toggle('nd-on',!!(o&&o.s.playing));
    const np=document.querySelector('.nk-np,.nk-fp'),nr=np&&np.getBoundingClientRect();
    const covered=nr&&nr.width>innerWidth*.7&&nr.height>innerHeight*.6;
    if(!o||L.hide[o.id]||F.open||(n&&n.playing&&!j&&!M)||covered||document.getElementById('nd-modal')||(ND_IOS&&isTyping(document.activeElement))){if(x)x.remove();document.documentElement.classList.remove('nd-on-other');return}
    if(!x){x=el('div');x.id='nd-link';x.setAttribute('role','region');x.setAttribute('aria-label','Playing on another device');
      x.innerHTML='<img class="nd-link-art" alt="" hidden><div class="nd-link-mid"><div class="nd-link-title"></div><div class="nd-link-sub">'+DEV_ICON+'<span></span></div></div><button type="button" class="nd-link-read">'+TEXT_ICON+'<span>Read along</span></button><button type="button" class="nd-link-pp"></button><button type="button" class="nd-link-here">Play here</button><button type="button" class="nd-link-x" aria-label="Hide">'+X_ICON+'</button><i class="nd-link-line"></i><button type="button" class="nd-link-on">'+ON_ICON+'<span></span></button>';
      const im=x.querySelector('img');im.onerror=()=>{im.hidden=true};
      x.querySelector('.nd-link-pp').addEventListener('click',()=>{const c=other();if(c)toggleOn(c.id);paint()});
      x.querySelector('.nd-link-here').addEventListener('click',()=>{const c=other();if(c&&!job())takeFrom(c)});
      x.querySelector('.nd-link-read').addEventListener('click',()=>{const c=other();if(c)openFollow(c.id)});
      x.querySelector('.nd-link-on').addEventListener('click',e=>{if(document.getElementById('nd-pop'))closePop();else W.__nd.devMenu(e.currentTarget.querySelector('span'))});
      x.querySelector('.nd-link-x').addEventListener('click',()=>{const c=other();if(c)L.hide[c.id]=1;paint()});
      document.documentElement.appendChild(x)}
    if(document.body)x.style.fontFamily=getComputedStyle(document.body).fontFamily;
    const set=(q,t)=>{const e=x.querySelector(q);if(e.textContent!==t)e.textContent=t};
    const now=Date.now(),t=at(o.s,o.at,now),im=x.querySelector('img');
    if(im.getAttribute('src')!==(o.s.art||null)){if(o.s.art){im.hidden=false;im.src=o.s.art}else{im.removeAttribute('src');im.hidden=true}}
    set('.nd-link-title',[o.s.book||o.s.part,o.s.chapter||(o.s.part!==o.s.book?o.s.part:'')].filter(Boolean).join(' · '));
    set('.nd-link-sub span',fmtT(t)+(o.s.d?' / '+fmtT(o.s.d):''));set('.nd-link-on span',(o.s.playing?'Playing on ':'Paused on ')+nameOf(o.id));
    document.documentElement.classList.toggle('nd-on-other',!!M);
    const pp=x.querySelector('.nd-link-pp'),lbl=(o.s.playing?'Pause ':'Play ')+'on '+nameOf(o.id);if(pp.title!==lbl){pp.title=lbl;pp.setAttribute('aria-label',lbl);pp.innerHTML=o.s.playing?PAUSE_ICON:PLAY_ICON}
    x.querySelector('.nd-link-read').hidden=!o.s.cid;x.classList.toggle('nd-two',!!o.s.cid&&!M);x.classList.toggle('nd-slim',!!M);if(M&&innerWidth>=1024)x.querySelector('.nd-link-read').hidden=true;
    const h=x.querySelector('.nd-link-here');h.disabled=!!j;set('.nd-link-here',j?'Moving…':'Play here');
    x.querySelector('.nd-link-line').style.width=(o.s.d?Math.min(100,t/o.s.d*100):0)+'%';
    // sit just above whatever the site keeps at the bottom (player bar, tab bar)
    let top=innerHeight;for(const e of document.querySelectorAll('.nk-bar,.nk-mbar,.nk-mini,.nk-tabbar')){const r=e.getBoundingClientRect();if(r.height&&r.height<200&&r.top>innerHeight*.5&&r.bottom<=innerHeight+4&&r.top<top&&getComputedStyle(e).visibility!=='hidden')top=r.top}
    const b=M?'':Math.round(innerHeight-top+8)+'px';if(x.style.bottom!==b)x.style.bottom=b}
  // ---- devices menu and window
  W.__nd.devMenu=anchor=>{if(!L.on){openDevices();return}
    const items=[],all=devs(),n=nowInfo(),o=other();
    items.push({note:n&&n.playing&&!M?'Playing on this device':o&&o.s.playing?'Playing on '+nameOf(o.id):'Nothing is playing'});
    if(o)items.push({label:'Play here',hint:'from '+nameOf(o.id),run:()=>takeFrom(o)});
    if(o&&o.s.cid)items.push({label:'Read along',hint:'follows '+nameOf(o.id),run:()=>openFollow(o.id)});
    if(mine())for(const id of Object.keys(all))items.push({label:'Play on '+all[id].name,run:()=>sendTo(id)});
    if(o&&!L.hide[o.id])items.push({label:'Stop following '+nameOf(o.id),run:()=>{L.hide[o.id]=1;paint()}});
    items.push({sep:1},{label:'Manage devices…',run:openDevices});popMenu(anchor,'Devices',items)};
  let box=null;
  function openDevices(){L.err='';L.code='';box=ndModal('Your devices','See what’s playing on your other devices and move it to this one.');box.dataset.v='';if(L.on)L.view='';paintModal();paint()}
  W.__nd.openDevices=openDevices;
  function paintModal(){if(!box||!box.isConnected)return;const all=devs(),ids=Object.keys(all);
    const v=[L.on,L.state,L.code,L.err,L.view,ids.map(i=>i+all[i].name).join()].join('|');if(box.dataset.v===v)return;box.dataset.v=v;
    const typed=(box.querySelector('input')||{}).value||'';box.textContent='';
    const btn=(label,cls,run)=>{const b=el('button','nd-dev-act '+(cls||''),label);b.type='button';b.addEventListener('click',run);return b};
    const p=t=>box.appendChild(el('p','nd-dev-p',t));
    const showCode=()=>{box.appendChild(el('div','nd-dev-code',L.code.replace(/(.{4})(?=.)/g,'$1-')));
      p('On your other device, open Nutty, go to Devices, choose “Enter a code” and type this in. Anyone with this code can see what you’re playing and control it, so keep it to yourself.')};
    if(!L.on){
      if(L.view==='join'){const f=el('form','nd-dev-form'),i=el('input');i.type='text';i.placeholder='XXXX-XXXX-XXXX';i.maxLength=20;i.autocomplete='off';i.setAttribute('autocapitalize','characters');i.setAttribute('autocorrect','off');i.spellcheck=false;i.setAttribute('aria-label','Code from your other device');i.value=typed;
        const go=btn('Link','nd-dev-main',()=>{});go.type='submit';f.append(i,go);f.addEventListener('submit',e=>{e.preventDefault();L.err='';L.joining=1;L.view='';const c=i.value;L.view='join';window.ndApp.link('join',c)});
        box.appendChild(f);if(L.err)box.appendChild(el('p','nd-dev-p nd-dev-err',L.err));else p('Type the code shown on your other device.');box.appendChild(btn('Back','',()=>{L.view='';L.err='';paintModal()}));setTimeout(()=>i.focus(),50)}
      else{p('Link this device with your other one. You only do this once.');
        const r=el('div','nd-dev-row');r.append(btn('Show a code','nd-dev-main',()=>window.ndApp.link('start')),btn('Enter a code','',()=>{L.view='join';paintModal()}));box.appendChild(r);
        p('What’s playing is sent between your devices through ntfy.sh, a free message service. It’s encrypted, so only your linked devices can read it.')}
      return}
    const list=el('div','nd-dev-list');const row=(name,sub)=>{const r=el('div','nd-dev-item');r.innerHTML=DEV_ICON;const t=el('div');t.append(el('b',null,name),el('small',null,sub));r.appendChild(t);list.appendChild(r)};
    row(L.name||'This device','This device · '+({online:'connected',connecting:'connecting…',offline:'can’t connect, trying again'}[L.state]||''));
    ids.forEach(i=>row(all[i].name,'Linked'));box.appendChild(list);
    if(!ids.length&&!L.code)p('Haven’t heard from another device yet. Open Nutty on it, and check that both use the same code.');
    if(L.code)showCode();
    const r=el('div','nd-dev-row');if(!L.code)r.appendChild(btn('Add a device','nd-dev-main',()=>window.ndApp.link('code')));
    let sure=false;const un=btn('Unlink this device','',()=>{if(!sure){sure=true;un.textContent='Click again to unlink';setTimeout(()=>{sure=false;un.textContent='Unlink this device'},3000);return}L.view='';window.ndApp.link('leave')});r.appendChild(un);box.appendChild(r)}
  // ---- keep it going
  for(const ev of ['play','pause','ended','seeked','ratechange'])on(document,ev,e=>{if(e.target&&/^(AUDIO|VIDEO)$/.test(e.target.tagName)){// pausing in the background freezes the iPhone app: say it at once
    if(ev==='pause'&&ND_IOS&&document.hidden&&!job()&&!e.target.ended){quietUntil=0;report(true)}else if(ev==='play'||ev==='pause')setTimeout(tick,350)}},true);
  function tick(){if(!live()||!canLink())return;
    if(!L.synced){L.synced=true;window.ndApp.link('sync')}
    try{step()}catch(e){}
    if(!job())try{report(false)}catch(e){}
    paint()}
  const iv=setInterval(()=>{if(!live()){clearInterval(iv);return}tick()},1000);
  const fast=setInterval(()=>{if(!live()){clearInterval(fast);return}if(job())try{step()}catch(e){}},400);
  L.synced=false;setTimeout(tick,0)}
// ---------- app notifications inside Nutty's own notifications panel and /notifications page ----------
// What's new, by version (shown once when the app updates).
const ND_NOTES={'1.7.2':'A white strip under the player bar now shows which device is playing. Click it for your devices.','1.7.1':'While your other device plays, the player bar and read-along here now follow it and control it. No book open here? Tap Read along on the “Playing on” bar.','1.7.0':'Link your computer and iPhone (Account > Devices) to see what’s playing on the other one and move it over with Play here.','1.6.14':'Voice assistants on this computer, like Nicole, can start, resume and pause your books.','1.6.12':'iPhone: Siri. Say “Hey Siri, play <book> in Nutty” or “Hey Siri, resume Nutty”.','1.6.11':'iPhone: linking Discord no longer closes the app.','1.6.10':'iPhone: fixes the app closing after you link Discord.','1.6.9':'iPhone: the app’s settings (Discord status, sleep timer, stats) are now at the top of the Account tab.','1.6.8':'iPhone and iPad: the word-by-word highlight now shows in the full-screen player, and the app’s settings are on the Account tab.','1.6.7':'iPhone and iPad: read-along highlights each word as it’s read, and the lock screen, Control Center and headphone buttons can start a book again after it’s been paused for a while.','1.6.6':'Closing the window now keeps the app running in the tray (Quit is in the tray menu). You can also have it start with your computer, straight into the tray.','1.6.5':'Updates that only change how the app looks and works inside the window now apply while you listen, without restarting.','1.6.4':'App notifications (updates, sleep timer) now show up here, in Nutty’s own notifications, instead of popping up on your desktop.'};
const vcmp=(a,b)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d<0?-1:1}return 0};
const ago=t=>{const s=Math.max(0,(Date.now()-t)/1000);if(s<60)return 'Just now';if(s<3600)return Math.floor(s/60)+'m ago';if(s<86400)return Math.floor(s/3600)+'h ago';return Math.floor(s/86400)+'d ago'};
if(W.__nd.notesGen!==GEN){W.__nd.notesGen=GEN;const KEY='nd:notes';
  const load=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.id&&x.title):[]}catch(e){return []}};
  const save=a=>{try{localStorage.setItem(KEY,JSON.stringify(a.slice(0,30)))}catch(e){}};
  W.__nd.notes={
    list:load,
    add(n){if(!n||!n.title)return;const a=load();const id=String(n.id||('n'+Date.now()));const i=a.findIndex(x=>x.id===id);
      if(i>=0&&n.ver!=null&&a[i].ver===n.ver)return;// already told you about this one
      if(i>=0)a.splice(i,1);
      a.unshift({id:id,title:String(n.title).slice(0,160),text:String(n.text||'').slice(0,400),act:String(n.act||''),ver:n.ver==null?null:String(n.ver),t:Date.now(),unread:true});
      save(a);W.__nd.popList=null;W.__nd.pageList=null;try{renderNotes()}catch(e){}},
    remove(id){save(load().filter(x=>x.id!==id))},
    markRead(){const a=load();if(a.some(x=>x.unread)){a.forEach(x=>{x.unread=false});save(a)}}}}
W.__nd.toast=ndToast;
function noteAct(n){const a=n.act||'';
  if(a==='restart'||a==='updates'){if(window.ndApp)window.ndApp.action(a)}
  else if(a==='stats')openStats();
  else if(a.indexOf('url:')===0){try{const u=new URL(a.slice(4),location.href);if(u.origin===location.origin)location.assign(u.href)}catch(e){}}}
function noteRow(n,page){const P=page?'nk-note':'nk-notepop';
  const li=el('li',(page?'nk-note':'nk-notepop__row')+' nd-app-note');li.setAttribute('data-nd-id',n.id);if(n.unread)li.setAttribute('data-unread','true');
  const wrap=page?el('div','nk-note__head nk-note__head--tight'):li;
  wrap.appendChild(el('span',P+'__dot'));const mid=el('div','min-w-0 flex-1');
  const title=el('span',P+'__title');const link=el(n.act?'button':'span',P+'__link',n.title);
  if(n.act){link.type='button';link.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();noteAct(n)})}
  title.appendChild(link);mid.appendChild(title);
  if(n.text){const p=el('p',P+'__text',n.text);if(!page)p.setAttribute('data-clamp','true');mid.appendChild(p)}
  mid.appendChild(el('span',P+'__time',(ND_IOS?'Nutty app':'Desktop app')+' · '+ago(n.t)));
  wrap.appendChild(mid);if(page)li.appendChild(wrap);return li}
function syncRows(ul,list,page){const have=[...ul.children].filter(x=>x.classList.contains('nd-app-note'));
  const key=list.map(n=>n.id+':'+n.t+':'+(n.unread?1:0)).join('|')+'|'+Math.floor(Date.now()/60000);
  if(ul.getAttribute('data-nd-key')===key&&have.length===list.length&&(!have.length||ul.firstElementChild===have[0]))return;
  have.forEach(x=>x.remove());const frag=document.createDocumentFragment();list.forEach(n=>frag.appendChild(noteRow(n,page)));
  ul.insertBefore(frag,ul.firstChild);ul.setAttribute('data-nd-key',key)}
function bellBadge(count){const bell=[...document.querySelectorAll('button[aria-label="Notifications"],a[aria-label="Notifications"]')].find(b=>b.getClientRects().length);
  let b=document.getElementById('nd-bell-badge');
  if(!bell||!count){if(b)b.remove();return}
  const host=bell.parentElement;if(!b||b.parentElement!==host){if(b)b.remove();b=el('span');b.id='nd-bell-badge';b.setAttribute('aria-hidden','true');host.appendChild(b)}
  if(getComputedStyle(host).position==='static')host.style.position='relative';
  const t=count>9?'9+':String(count);if(b.textContent!==t)b.textContent=t;
  // Nutty's own unread counter sits here too: move ours under it
  const other=[...host.children].some(x=>x!==bell&&x!==b&&/^[0-9]+[+]?$/.test((x.textContent||'').trim()));b.classList.toggle('nd-alt',other)}
function renderNotes(){if(!W.__nd.notes)return;const N=W.__nd.notes;
  const pop=document.querySelector('.nk-notepop');
  if(pop){if(!W.__nd.popList){W.__nd.popList=N.list();N.markRead()}// keep the unread dots while it's open
    const list=W.__nd.popList;let ul=pop.querySelector('.nk-notepop__list');const body=pop.querySelector('.nk-notepop__body');
    if(!ul&&body&&list.length){ul=el('ul','nk-notepop__list nd-app-list');ul.setAttribute('role','list');body.insertBefore(ul,body.firstChild)}
    if(ul)syncRows(ul,list,false)}
  else W.__nd.popList=null;
  const pg=location.pathname.indexOf('/notifications')===0&&document.querySelector('.nk-notes');
  if(pg){if(!W.__nd.pageList){W.__nd.pageList=N.list();N.markRead()}syncRows(pg,W.__nd.pageList,true)}
  else W.__nd.pageList=null;
  bellBadge(N.list().filter(n=>n.unread).length)}
function checkVersionNote(){const v=(ND_IOS&&window.__ndFeat)||W.__nd.appVersion;if(!v||W.__nd.verChecked===v||!W.__nd.notes)return;const hot=!!W.__nd.verChecked;W.__nd.verChecked=v;
  let last='';try{last=localStorage.getItem('nd:lastVer')||''}catch(e){}
  try{localStorage.setItem('nd:lastVer',v)}catch(e){}
  for(const n of W.__nd.notes.list())if(n.id==='update-ready'&&n.ver&&vcmp(n.ver,v)<=0)W.__nd.notes.remove(n.id);
  if((last&&vcmp(v,last)>0)||(!last&&ND_NOTES[v]))W.__nd.notes.add({id:'updated-'+v,ver:v,title:(ND_IOS?'Nutty app':'Desktop app')+' updated to '+v,text:(ND_NOTES[v]||'You’re on the latest version.')+(hot?' Applied in the background, no restart needed.':'')})}
// app settings live in the profile-picture dropdown
// iPhone layout has no account dropdown: put the app's settings on the Account tab instead
function ensureAppCard(){if(!ND_IOS)return;let card=document.getElementById('nd-app-card');
  if(!/^\/(account|settings|profile)/.test(location.pathname)){if(card)card.remove();return}
  const main=document.querySelector('main')||document.querySelector('.nk-main,[role=main]');if(!main)return;
  if(card&&main.contains(card))return;if(card)card.remove();
  card=document.createElement('div');card.id='nd-app-card';
  const head=document.createElement('div');head.className='nd-app-card-head';head.textContent='Nutty app'+(W.__nd.appVersion?' · v'+W.__nd.appVersion:'');card.appendChild(head);
  const row=(label,sub,run)=>{const b=document.createElement('button');b.type='button';b.className='nd-app-card-row';
    const l=document.createElement('span');l.textContent=label;b.appendChild(l);if(sub){const h=document.createElement('small');h.textContent=sub;b.appendChild(h)}
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();try{run(b)}catch(_){}});card.appendChild(b)};
  row('App settings','Discord status, themes, read-along',()=>window.ndApp&&window.ndApp.menu());
  if(canLink())row('Devices','See and move what’s playing on your other devices',()=>W.__nd.openDevices());
  row('Sleep timer','',b=>{const r=b.getBoundingClientRect();W.__nd.sleep.menu(r)});
  row('Listening stats','',()=>openStats());
  row('Check for updates','',()=>window.ndApp&&window.ndApp.action('updates'));
  if(document.body)card.style.fontFamily=getComputedStyle(document.body).fontFamily;
  main.insertBefore(card,main.firstChild)}
function ensureAcct(){const btn=document.querySelector('[aria-label="Account menu"]');
  if(!btn||btn.getAttribute('aria-expanded')!=='true')return;
  let menu=null;const cid=btn.getAttribute('aria-controls');if(cid)menu=document.getElementById(cid);
  if(!menu){let p=btn.parentElement;for(let i=0;p&&i<4&&!menu;i++,p=p.parentElement)menu=p.querySelector('.nk-menu,[role=menu]')}
  if(!menu)menu=document.querySelector('.nk-menu--drop,[role=menu],.nk-menu');
  if(!menu||menu.querySelector('#nd-acct'))return;
  const sec=document.createElement('div');sec.id='nd-acct';sec.setAttribute('role','group');sec.setAttribute('aria-label','Desktop app');
  const head=document.createElement('div');head.className='nd-acct-head';head.textContent=(ND_IOS?'Nutty app':'Desktop app')+(W.__nd.appVersion?' · v'+W.__nd.appVersion:'');sec.appendChild(head);
  const item=(label,act,hint)=>{const b=document.createElement('button');b.type='button';b.className='nk-menu__item nd-acct-item';b.setAttribute('role','menuitem');
    const l=document.createElement('span');l.textContent=label;b.appendChild(l);if(hint){const h=document.createElement('small');h.textContent=hint;b.appendChild(h)}
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const r=b.getBoundingClientRect();
      try{if(act==='ra')W.__nd.toggleRaFull();else if(act==='sleep')setTimeout(()=>W.__nd.sleep.menu(r),0);else if(act==='stats')setTimeout(openStats,0);else if(act==='devices')setTimeout(W.__nd.openDevices,0);else if(act==='keys')setTimeout(openShortcuts,0);else if(window.ndApp)window.ndApp.action(act,Math.round(r.left),Math.round(r.bottom))}catch(_){}
      try{if(btn.getAttribute('aria-expanded')==='true')btn.click()}catch(_){}});
    return b};
  const mac=IS_MACISH;
  if(ND_IOS)sec.append(item('App settings…','menu'),item('Sleep timer…','sleep'),item('Listening stats','stats'),item('Read-along full window','ra'),item('Check for updates','updates'));
  else sec.append(item('App settings…','menu'),item('Sleep timer…','sleep'),item('Listening stats','stats'),item('Miniplayer','mini',mac?'⌘⇧M':'Ctrl+Shift+M'),item('Themes…','themes',mac?'⌘⇧T':'Ctrl+Shift+T'),item('Discord status…','discord',mac?'⌘,':'Ctrl+,'),item('Read-along full window','ra',mac?'⌘⇧F':'F10'),item('Keyboard shortcuts','keys',mac?'⌘/':'Ctrl+/'),item('Check for updates','updates'));
  if(canLink())head.after(item('Devices…','devices'));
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
  on(W,'scroll',()=>{update();flash()},{passive:true});
  on(W,'resize',update);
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
let lastBottom='';
function reportBottom(){
  if(!window.ndApp||typeof window.ndApp.bottom!=='function')return;
  let el=document.elementFromPoint(innerWidth/2,innerHeight-2),c='';
  while(el&&el.nodeType===1){const b=getComputedStyle(el).backgroundColor;if(b&&b!=='transparent'&&b.indexOf('rgba(0, 0, 0, 0)')!==0){c=b;break}el=el.parentElement}
  if(!c)c=getComputedStyle(document.body||document.documentElement).backgroundColor||'';
  if(c&&c!==lastBottom){lastBottom=c;try{window.ndApp.bottom(c)}catch(e){}}
}
function apply(){
  if(ND_IOS){try{reportBottom()}catch(e){}}
  try{ensureGrip()}catch(e){}
  try{ensureAcct()}catch(e){}
  try{ensureAppCard()}catch(e){}
  try{if(wbwOn&&document.querySelector('.nk-ra__lines'))wbwStart()}catch(e){}
  try{ensureRa()}catch(e){}
  try{ensureFindBtn();placeFind()}catch(e){}
  try{ensureExtras()}catch(e){}
  try{checkVersionNote();renderNotes()}catch(e){}
  if(!ND_IOS){try{ensureSb()}catch(e){}}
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
    if(!strip&&!ND_IOS){strip=document.createElement('div');strip.id='nd-strip';document.documentElement.appendChild(strip)}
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
if(W.__nd.moGen!==GEN){if(W.__nd.mo)try{W.__nd.mo.disconnect()}catch(e){}W.__nd.moGen=GEN;let t=0,last=0;const later=()=>{if(t)return;const wait=Math.max(0,250-(Date.now()-last));t=setTimeout(()=>{t=0;last=Date.now();apply()},wait)};
  W.__nd.mo=new MutationObserver(later);W.__nd.mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','open','hidden','aria-hidden','aria-expanded']});
  on(W,'resize',later);on(W,'scroll',later,true);on(navigator.windowControlsOverlay,'geometrychange',later)}
apply();return {h:W.__nd.h,sx:W.__nd.sx}})()
