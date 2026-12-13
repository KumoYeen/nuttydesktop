// Nutty Audiobooks desktop/iOS page features. Shared by the Electron app (core/main.js) and the iOS app.
// Runs inside nutty-audiobooks.app pages. Returns {h,sx} for the desktop title-bar code.
(()=>{
const W=window;
const ND_IOS=!!(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.nd);W.__nd=W.__nd||{};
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
  const b=document.createElement('button');b.id='nd-ra-btn';b.type='button';np.appendChild(b);
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();setRaFull(!raOn())});
  setRaFull(raOn());
  if(!W.__nd.raKeys){W.__nd.raKeys=1;addEventListener('keydown',e=>{if(e.key==='Escape'&&raOn()&&!findOpen()){e.preventDefault();e.stopPropagation();setRaFull(false)}},true);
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
    fd.timer=setInterval(()=>{if(!findOpen())return;placeFind();const k=fd.srcKey;findSource();if(fd.srcKey!==k&&fd.q)runFind(true);else{paintFind();updFindUi()}},400);
    placeFind();runFind(false);if(fd.q)showHit()}
  const inp=bar.querySelector('input');inp.focus();inp.select()}
W.__nd.openFind=openFind;W.__nd.closeFind=closeFind;
if(!W.__nd.findKeys){W.__nd.findKeys=1;
  addEventListener('keydown',e=>{const k=(e.key||'').toLowerCase();
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&k==='f'){e.preventDefault();e.stopImmediatePropagation();openFind();return}
    if(!findOpen())return;
    if(k==='escape'){e.preventDefault();e.stopImmediatePropagation();closeFind();return}
    if(k==='f3'||((e.ctrlKey||e.metaKey)&&k==='g')){e.preventDefault();e.stopImmediatePropagation();stepFind(e.shiftKey?-1:1)}},true);
  addEventListener('resize',()=>placeFind())}
function ensureFindBtn(){const np=document.querySelector('.nk-np');if(!np)return;
  const has=!!np.querySelector('.nk-ra__lines');let b=np.querySelector('#nd-find-btn');
  if(!has){if(b)b.remove();return}
  if(b)return;
  b=document.createElement('button');b.id='nd-find-btn';b.type='button';b.title='Find in read-along ('+(/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl+')+'F)';b.setAttribute('aria-label','Find in read-along');b.innerHTML=FIND_ICON;np.appendChild(b);
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();findOpen()?closeFind():openFind()})}
// app settings live in the profile-picture dropdown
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
      try{if(act==='ra')W.__nd.toggleRaFull();else if(window.ndApp)window.ndApp.action(act,Math.round(r.left),Math.round(r.bottom))}catch(_){}
      try{if(btn.getAttribute('aria-expanded')==='true')btn.click()}catch(_){}});
    return b};
  if(ND_IOS)sec.append(item('App settings…','menu'),item('Read-along full window','ra'),item('Check for updates','updates'));
  else sec.append(item('App settings…','menu'),item('Themes…','themes','Ctrl+Shift+T'),item('Discord status…','discord','Ctrl+,'),item('Read-along full window','ra','F10'),item('Check for updates','updates'));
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
  try{if(wbwOn&&document.querySelector('.nk-ra__lines'))wbwStart()}catch(e){}
  try{ensureRa()}catch(e){}
  try{ensureFindBtn();placeFind()}catch(e){}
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
if(!W.__nd.mo){let t=0,last=0;const later=()=>{if(t)return;const wait=Math.max(0,250-(Date.now()-last));t=setTimeout(()=>{t=0;last=Date.now();apply()},wait)};
  W.__nd.mo=new MutationObserver(later);W.__nd.mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','open','hidden','aria-hidden','aria-expanded']});
  addEventListener('resize',later);addEventListener('scroll',later,true);navigator.windowControlsOverlay&&navigator.windowControlsOverlay.addEventListener('geometrychange',later)}
apply();return {h:W.__nd.h,sx:W.__nd.sx}})()
