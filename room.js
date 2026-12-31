// Built-in video room: 1-to-1 WebRTC, signalling through Firestore, recorded in the teacher's browser.
const ICE=[{urls:['stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302']}]; // add a TURN server here
const EARLY=3e5,GRACE=6e5;
let liveList=[],R=null;
const phase=(c,t)=>Date.now()<c.at-(t?EARLY:0)?'wait':Date.now()>c.endAt+GRACE?'over':'open';
const until=ms=>{const m=Math.ceil((ms-Date.now())/6e4);return m<=0?'Now':m<60?`Will start in ${m} min`:m<1440?`Will start in ${Math.ceil(m/60)} hr`:`Will start in ${Math.ceil(m/1440)} days`};
const cards=t=>{const a=liveList.filter(c=>c.endAt+GRACE>Date.now()).sort((x,y)=>x.at-y.at).slice(0,15);
 return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-bottom:12px">${a.map((c,i)=>`<div class="card" style="margin:0"><h3>${esc(c.title)}</h3><p>${esc(c.date)} ${esc(c.start)}–${esc(c.end)}<br>${until(c.at)}</p>${c.student?`<button class="go" ${phase(c,t)==='open'?'':'disabled style="opacity:.4"'} onclick="enterRoom('${esc(c.id)}',${t})">Enter</button>`:'<small>Create a student login first</small>'}</div>`).join('')||'<p>No upcoming classes.</p>'}</div>`};
function teacherList(){liveList=db.classes.filter(c=>c.status==='Scheduled').map(c=>({id:c.id,date:c.date,start:c.start,end:c.end,at:+new Date(c.date+'T'+c.start),endAt:+new Date(c.date+'T'+c.end),title:by('students',c.student).name||'Student',student:logins.find(l=>l.sid===c.student)?.u,rid:me+'_'+c.id}));return cards(true)}
V['Live Class']=()=>{setTimeout(showRecordings);return `<div id="live">${teacherList()}</div><div id="recs"></div>`};
async function liveStudent(u,list){const st=(await fs.doc('students/'+u).get()).data();
 liveList=list.filter(c=>c.id&&c.status==='Scheduled').map(c=>({...c,title:'My class',student:u,rid:st.teacher+'_'+c.id}));
 $('view').insertAdjacentHTML('afterbegin',`<div id="live">${cards(false)}</div>`)}
setInterval(()=>{const el=$('live');if(el&&!R)el.innerHTML=document.body.classList.contains('stu')?cards(false):teacherList()},15000);

async function enterRoom(id,teacher){const c=liveList.find(x=>x.id===id);if(!c||R||phase(c,teacher)!=='open')return;
 const r=R={c,teacher,sess:uid(),share:null,peerShare:false,ink:[],pen:'pen'};
 const el=r.el=document.createElement('div');el.style.cssText='position:fixed;inset:0;z-index:9;background:#0b1224;color:#fff;display:flex;flex-direction:column;gap:8px;padding:10px';
 const vid=(i,m)=>`<div class="v" style="position:relative;flex:1 1 280px;min-width:0;min-height:160px"><video id="${i}" autoplay playsinline ${m?'muted':''} style="position:absolute;width:100%;height:100%;object-fit:contain;background:#000;border-radius:10px"></video><span id="m_${i}" role="img" style="position:absolute;left:50%;bottom:8px;transform:translateX(-50%);padding:6px;border-radius:99px;line-height:0"></span></div>`;
 el.innerHTML=`<div>${esc(c.title)}, ${esc(c.start)}–${esc(c.end)} · <span id="rs">Waiting for the other person…</span><br><small>${teacher?'<span id="rec">Starting recording…</span>':'This class is recorded.'}</small></div><style>@media(min-width:601px){#tiles.sh{display:grid!important;grid-template-columns:minmax(0,3fr) minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr))}#tiles.sh #wrap{grid-row:span 2}#tiles.sh>.v{min-height:0!important}}</style><div id="tiles" style="flex:1;min-height:0;display:flex;flex-wrap:wrap;gap:8px"><div id="wrap" hidden style="position:relative;flex:3 1 100%;min-height:45%"><video id="vs" autoplay playsinline muted style="position:absolute;width:100%;height:100%;object-fit:contain;background:#000"></video><canvas id="ink" style="position:absolute;width:100%;height:100%;object-fit:contain;touch-action:none;cursor:crosshair"></canvas></div>${vid('vr')}${vid('vl',1)}</div><div id="tools" class="bar" hidden style="margin:0;justify-content:center"><button id="tp">Pen ✓</button><button id="th">Highlighter</button><button id="tc">Clear drawings</button></div><div class="bar" style="margin:0;justify-content:center"><button id="bm">Mute</button><button id="bc">Camera off</button><button id="bw">Whiteboard</button><button id="bh">Raise hand</button><button id="bt">Give a star ⭐</button><button id="bk">Chat</button><button id="bv">Video settings</button><button id="bs">Share screen</button><button id="bx" class="go">Leave class</button></div>`;
 document.body.append(el);setupInk(r);features(r);
 r.ac=new AudioContext();
 mic('vl',false);mic('vr',false);await media(r);if(R!==r)return;
 $('bm').onclick=()=>{r.muted=!r.muted;apply(r);$('bm').textContent=r.muted?'Unmute':'Mute';mic('vl',r.muted);send({m:!!r.muted})};
 $('bc').onclick=()=>{r.off=!r.off;apply(r);$('bc').textContent=r.off?'Camera on':'Camera off'};$('bv').onclick=()=>videoSettings(r);
 $('bs').onclick=toggleShare;$('bx').onclick=leaveRoom;onbeforeunload=e=>e.preventDefault();
 const ref=r.ref=fs.doc('rooms/'+c.rid),fail=e=>{$('rs').textContent='Could not connect ('+(e.code||e.message)+'). Leave and enter again.'};
 try{if(teacher){await ref.set({teacher:me,student:c.student,startAt:new Date(c.at),t:r.sess});startRecording(r);serveWatchers(r)}
  let busy;r.unsub=ref.onSnapshot(async s=>{const d=s.data();if(!d||busy||R!==r)return;busy=true;
   try{if(teacher){if(d.offer&&d.offer.t===r.sess&&d.offer.id!==r.oid){r.oid=d.offer.id;const pc=peer(r);pc.ondatachannel=e=>wire(r,e.channel);
       await pc.setRemoteDescription({type:'offer',sdp:d.offer.sdp});const tr=pc.getTransceivers();tr.forEach(x=>x.direction='sendrecv');await attach(r,tr);
       await pc.setLocalDescription();await gathered(pc);await ref.update({answer:{id:r.oid,sdp:pc.localDescription.sdp}})}}
    else if(d.t!==r.seen){r.seen=d.t;await offer(r)}
    else if(d.answer&&d.answer.id===r.oid&&r.pc.signalingState==='have-local-offer')await r.pc.setRemoteDescription({type:'answer',sdp:d.answer.sdp})}catch(e){fail(e)}
   busy=false},fail)}catch(e){fail(e)}}
function peer(r){r.pc?.close();const pc=r.pc=new RTCPeerConnection({iceServers:ICE});
 pc.ontrack=()=>{const t=pc.getTransceivers().map(x=>x.receiver.track);r.remote=new MediaStream(t.slice(0,2));$('vr').srcObject=r.remote;r.screenIn=new MediaStream(t.slice(2,3));showScreen(r);
  if(r.mix&&t[0]){r.src?.disconnect();r.src=r.ac.createMediaStreamSource(new MediaStream([t[0]]));r.src.connect(r.mix)}};
 pc.onconnectionstatechange=()=>{if(R!==r||r.pc!==pc)return;const s=pc.connectionState;if(s==='connected')sharpen(pc);$('rs').textContent=s==='connected'?'Connected':'Connection: '+s;if(s==='failed'&&!r.teacher)offer(r)};
 return pc}
async function attach(r,tr){const get=k=>r.me.getTracks().find(t=>t.kind===k)||null;await tr[0].sender.replaceTrack(get('audio'));await tr[1].sender.replaceTrack(get('video'));await tr[2].sender.replaceTrack(r.share);r.tr=tr}
async function offer(r){const pc=peer(r);r.oid=uid();wire(r,pc.createDataChannel('s'));await attach(r,['audio','video','video'].map(k=>pc.addTransceiver(k)));
 await pc.setLocalDescription();await gathered(pc);await r.ref.update({offer:{t:r.seen,id:r.oid,sdp:pc.localDescription.sdp}})}
const gathered=pc=>new Promise(done=>{if(pc.iceGatheringState==='complete')return done();pc.onicegatheringstatechange=()=>pc.iceGatheringState==='complete'&&done();setTimeout(done,3000)});
const send=m=>R?.ch?.readyState==='open'&&R.ch.send(JSON.stringify(m));
function wire(r,ch){r.ch=ch;ch.onopen=()=>{send({s:!!r.share});send({m:!!r.muted});if(r.share)r.ink.forEach(l=>send({l}))};
 ch.onmessage=e=>{const m=JSON.parse(e.data);if(extra(r,m))return;if('m'in m)mic('vr',m.m);else if('s'in m){if(m.s!==r.peerShare)r.ink=[];r.peerShare=m.s;showScreen(r)}else if(m.l)r.ink.push(m.l);else r.ink=[];paint(r)}}
function showScreen(r){const on=!!(r.share||r.peerShare),src=r.share?new MediaStream([r.share]):r.screenIn;$('wrap').hidden=$('tools').hidden=!on;$('tiles').classList.toggle('sh',on);
 if(src&&$('vs').srcObject?.getTracks()[0]!==src.getTracks()[0])$('vs').srcObject=src;$('bs').disabled=$('bw').disabled=!r.share&&r.peerShare}
// Drawings are stored as fractions of the shared picture, so they line up on every screen size.
function stroke(g,[x,y,u,v,h],W,H){g.strokeStyle=h?'rgba(255,220,0,.35)':'#e5262b';g.lineWidth=W*(h?.018:.003);g.lineCap='round';g.beginPath();g.moveTo(x*W,y*H);g.lineTo(u*W,v*H);g.stroke()}
function paint(r){const c=$('ink'),v=$('vs');c.width=v.videoWidth||1280;c.height=v.videoHeight||720;const g=c.getContext('2d');r.ink.forEach(l=>stroke(g,l,c.width,c.height))}
function setupInk(r){const c=$('ink');let last;$('vs').onresize=()=>paint(r);
 const at=e=>{const b=c.getBoundingClientRect(),k=Math.min(b.width/c.width,b.height/c.height),w=c.width*k,h=c.height*k;return[(e.clientX-b.left-(b.width-w)/2)/w,(e.clientY-b.top-(b.height-h)/2)/h]};
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);last=at(e)};c.onpointerup=c.onpointercancel=()=>last=null;
 c.onpointermove=e=>{if(!last)return;const p=at(e),l=[...last,...p,r.pen==='hi'?1:0];last=p;r.ink.push(l);stroke(c.getContext('2d'),l,c.width,c.height);send({l})};
 const pick=p=>{r.pen=p;$('tp').textContent=p==='pen'?'Pen ✓':'Pen';$('th').textContent=p==='hi'?'Highlighter ✓':'Highlighter'};
 $('tp').onclick=()=>pick('pen');$('th').onclick=()=>pick('hi');$('tc').onclick=()=>{r.ink=[];paint(r);send({x:1})}}
async function setShare(t){const r=R;r.share=t;r.ink=[];await r.tr?.[2].sender.replaceTrack(t);send({s:!!t});showScreen(r);paint(r);$('bs').textContent=t?'Stop sharing':'Share screen'}
async function toggleShare(){if(R.share){R.share.stop();return setShare(null)}
 try{const t=(await navigator.mediaDevices.getDisplayMedia({video:true})).getVideoTracks()[0];t.onended=()=>R&&setShare(null);await setShare(t)}catch{toast('Screen sharing did not start. It needs a computer.')}}
function leaveRoom(){const r=R;R=null;r.unsub?.();r.pc?.close();r.share?.stop();stopMedia(r);r.unwatch?.();r.watchers?.forEach(p=>p.close());clearInterval(r.timer);r.rec?.state==='recording'&&r.rec.stop();r.clock?.terminate();r.el.remove();onbeforeunload=null}

// Recording pieces are saved every 5 seconds, so a crash or closed tab keeps what was recorded.
const idb=()=>new Promise((ok,no)=>{const q=indexedDB.open('kai-rec',1);q.onupgradeneeded=()=>q.result.createObjectStore('p',{autoIncrement:true});q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
const tx=async(mode,f)=>{const d=await idb();return new Promise((ok,no)=>{const t=d.transaction('p',mode),q=f(t.objectStore('p'));t.oncomplete=()=>ok(q?.result);t.onerror=()=>no(t.error)})};
function startRecording(r){try{const cv=document.createElement('canvas');cv.width=1280;cv.height=720;const g=cv.getContext('2d');
 r.ac.resume();r.mix=r.ac.createMediaStreamDestination();if(r.me.getAudioTracks()[0])(r.mySrc=r.ac.createMediaStreamSource(r.me)).connect(r.mix);
 const draw=(v,x,y,w,h)=>{const W=v?.videoWidth||v?.width,H=v?.videoHeight||v?.height;if(!W)return;const k=Math.min(w/W,h/H),a=W*k,b=H*k;g.drawImage(v,x+(w-a)/2,y+(h-b)/2,a,b)};
 // A worker drives the drawing so it keeps going when the teacher switches to another tab.
 r.clock=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),66)'])));
 r.clock.onmessage=()=>{g.fillStyle='#000';g.fillRect(0,0,1280,720);
  const big=r.share||r.peerShare?$('vs'):null;
  if(big){draw(big,0,0,960,720);draw($('ink'),0,0,960,720);draw($('vr'),960,0,320,360);draw($('vl'),960,360,320,360)}else{draw($('vr'),0,0,640,720);draw($('vl'),640,0,640,720)}};
 const stream=new MediaStream([...cv.captureStream(15).getTracks(),...r.mix.stream.getTracks()]);
 const type=['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t)),name=`${r.c.date} ${r.c.start.replace(':','')} ${r.c.title}`,key=r.sess;
 r.rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:25e5});
 r.rec.ondataavailable=e=>e.data.size&&tx('readwrite',s=>s.add({key,name,type,blob:e.data})).catch(()=>{if($('rec'))$('rec').textContent='Recording cannot be saved. Free up disk space.'});
 r.rec.onstop=()=>setTimeout(()=>saveRecording(key),1000);
 r.rec.start(5000);$('rec').textContent='● Recording'}catch(e){$('rec').textContent='Not recording: '+e.message}}
async function saveRecording(key){const p=(await tx('readonly',s=>s.getAll())).filter(x=>x.key===key);if(!p.length)return;
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(p.map(x=>x.blob),{type:p[0].type}));a.download=p[0].name+(p[0].type==='video/mp4'?'.mp4':'.webm');a.click();showRecordings()}
async function showRecordings(){const all=await tx('readonly',s=>s.getAll()),names=new Map(all.map(x=>[x.key,x.name]));
 if($('recs'))$('recs').innerHTML=card('Recordings on this computer',[...names].map(([k,n])=>`<p>${esc(n)} <button onclick="saveRecording('${k}')">Download</button> <button onclick="deleteRecording('${k}')">Delete</button></p>`).join('')||'<p>None yet.</p>')}
async function deleteRecording(key){if(!confirm('Delete this recording?'))return;await tx('readwrite',s=>{s.openCursor().onsuccess=e=>{const c=e.target.result;if(c){if(c.value.key===key)c.delete();c.continue()}}});showRecordings()}

// Camera, microphone, quality and background. Choices are remembered on this device.
const prefs=()=>{let p={};try{p=JSON.parse(localStorage.getItem('kaiVideo'))||{}}catch{}return{q:'720',bg:'class',...p}};
const mic=(v,off)=>{const e=$('m_'+v);if(!e)return;e.style.background=off?'#c62828':'rgba(0,0,0,.6)';e.ariaLabel=off?'Muted':'Microphone on';
 e.innerHTML=`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3${off?'M4 4l16 16':''}"/></svg>`};
const apply=r=>r.me?.getTracks().forEach(t=>t.enabled=!(t.kind==='audio'?r.muted:r.off));
function stopMedia(r){r.bgClock?.terminate();r.seg?.close();r.seg=r.bgClock=null;r.raw?.getTracks().forEach(t=>t.stop());r.me?.getTracks().forEach(t=>t.stop())}
function sharpen(pc){const s=pc.getTransceivers()[1]?.sender,p=s?.getParameters();if(p?.encodings?.[0]){p.encodings[0].maxBitrate=25e5;s.setParameters(p).catch(()=>{})}}
async function media(r){const p=prefs(),[w,h]={1080:[1920,1080],720:[1280,720],480:[854,480]}[p.q];
 const video={width:{ideal:w},height:{ideal:h},frameRate:{ideal:30},deviceId:p.cam?{ideal:p.cam}:undefined},audio={echoCancellation:true,noiseSuppression:true,deviceId:p.mic?{ideal:p.mic}:undefined};
 const get=c=>navigator.mediaDevices.getUserMedia(c);stopMedia(r);
 try{r.raw=await get({video,audio})}catch{try{r.raw=await get({audio})}catch{r.raw=new MediaStream();alert('Allow the camera and microphone in your browser, then enter again.')}}
 let vt=r.raw.getVideoTracks()[0];
 if(vt&&p.bg!=='none'&&R===r)try{vt=await backdrop(r,p)}catch{toast('Background not available, showing your camera')}
 if(R!==r)return stopMedia(r);
 const at=r.raw.getAudioTracks()[0];r.me=new MediaStream([at,vt].filter(Boolean));apply(r);$('vl').srcObject=r.me;
 await r.tr?.[0].sender.replaceTrack(at||null);await r.tr?.[1].sender.replaceTrack(vt||null);
 if(r.mix){r.mySrc?.disconnect();if(at)(r.mySrc=r.ac.createMediaStreamSource(r.me)).connect(r.mix)}}
const SEG='https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/';
const loadSeg=()=>window.SelfieSegmentation?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src=SEG+'selfie_segmentation.js';s.onload=ok;s.onerror=no;document.head.append(s)});
function classroom(){const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d'),box=(col,x,y,w,h)=>{g.fillStyle=col;g.fillRect(x,y,w,h)};
 box('#f3ead9',0,0,1280,720);box('#c8a27a',0,600,1280,120);
 box('#8a5a34',300,70,680,330);box('#14284b',316,86,648,298);g.textAlign='center';g.fillStyle='#fff';g.font='700 72px Figtree,sans-serif';g.fillText('Kai English',640,190);g.font='34px Figtree,sans-serif';g.fillStyle='#8fe0d5';g.fillText('Learn. Speak. Grow.',640,250);
 box('#8a5a34',30,200,210,400);for(let y=0;y<3;y++){box('#f3ead9',44,215+y*128,182,105);for(let x=0;x<8;x++)box(['#0d8479','#14284b','#d9822b','#b23a48'][(x+y)%4],50+x*22,235+y*128+(x%3)*8,18,85-(x%3)*8)}
 box('#fff',1040,100,210,260);box('#a9d6f5',1052,112,186,236);box('#fff',1141,112,8,236);box('#fff',1052,226,186,8);
 box('#b5653a',1110,520,80,80);g.fillStyle='#3f8f5a';for(const[x,y]of[[1150,470],[1115,495],[1185,495]]){g.beginPath();g.arc(x,y,42,0,7);g.fill()}return c}
async function backdrop(r,p){await loadSeg();const v=document.createElement('video');v.muted=true;v.srcObject=new MediaStream(r.raw.getVideoTracks());await v.play();
 let pic=classroom();if(p.bg==='own'&&p.img){pic=new Image();pic.src=p.img;await pic.decode()}
 const cv=document.createElement('canvas');cv.width=v.videoWidth;cv.height=v.videoHeight;const g=cv.getContext('2d');
 const seg=r.seg=new SelfieSegmentation({locateFile:f=>SEG+f});seg.setOptions({modelSelection:1});
 seg.onResults(m=>{const W=cv.width,H=cv.height;g.save();g.clearRect(0,0,W,H);g.filter='blur(3px)';g.drawImage(m.segmentationMask,0,0,W,H);g.filter='none';g.globalCompositeOperation='source-in';g.drawImage(m.image,0,0,W,H);g.globalCompositeOperation='destination-over';
  if(p.bg==='blur'){g.filter='blur(14px)';g.drawImage(m.image,0,0,W,H)}else{const k=Math.max(W/pic.width,H/pic.height);g.drawImage(pic,(W-pic.width*k)/2,(H-pic.height*k)/2,pic.width*k,pic.height*k)}g.restore()});
 await Promise.race([seg.send({image:v}),new Promise((_,no)=>setTimeout(no,15000))]);
 let busy;r.bgClock=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),40)'])));
 r.bgClock.onmessage=async()=>{if(busy)return;busy=true;try{await seg.send({image:v})}catch{}busy=false};
 return cv.captureStream(25).getVideoTracks()[0]}
async function videoSettings(r){const all=await navigator.mediaDevices.enumerateDevices(),p=prefs();
 const sel=(n,label,list)=>`<label>${label}<select name="${n}">${list.map(([v,t])=>`<option value="${esc(v)}"${v===p[n]?' selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
 const dev=k=>all.filter(d=>d.kind===k).map((d,i)=>[d.deviceId,d.label||'Device '+(i+1)]);
 modal('<h3>Video settings</h3>'+sel('cam','Camera',dev('videoinput'))+sel('mic','Microphone',dev('audioinput'))+sel('q','Video quality',[['1080','Full HD (needs fast internet)'],['720','HD'],['480','Standard (slow internet)']])+sel('bg','Background',[['class','Kai English classroom'],['blur','Blur'],['own','My own picture'],['none','None']])+'<label>My picture<input type="file" name="file" accept="image/*"></label>','Apply');
 const f=$('dlg').querySelector('form');f.onsubmit=async e=>{if(e.submitter.value!=='ok')return;const d=new FormData(f),file=d.get('file');for(const k of['cam','mic','q','bg'])p[k]=d.get(k)||'';
  if(file?.size){const i=await createImageBitmap(file),c=document.createElement('canvas');c.width=1280;c.height=Math.round(1280*i.height/i.width);c.getContext('2d').drawImage(i,0,0,c.width,c.height);p.img=c.toDataURL('image/jpeg',.8);p.bg='own'}
  try{localStorage.setItem('kaiVideo',JSON.stringify(p))}catch{toast('This picture is too large to save')}
  if(R===r)await media(r)}}

// Class features: chat, whiteboard, raise hand, stars and time left.
function features(r){r.stars=0;r.el.insertAdjacentHTML('beforeend','<div id="chat" hidden style="position:absolute;right:10px;bottom:110px;width:min(300px,90vw);background:var(--card);color:var(--ink);border-radius:12px;padding:10px"><div id="log" style="height:220px;overflow:auto"></div><input id="ci" placeholder="Type and press Enter" aria-label="Message" style="width:100%"></div>');
 $('rs').insertAdjacentHTML('afterend',' · <span id="left"></span> <span id="stars"></span>');
 const tick=()=>{const m=Math.ceil((r.c.endAt-Date.now())/6e4);$('left').textContent=m>0?m+' min left':'Class time is over'};tick();r.timer=setInterval(tick,15000);
 $('bt').hidden=!r.teacher;$('bh').hidden=r.teacher;
 $('bk').onclick=()=>{$('chat').hidden=!$('chat').hidden;$('bk').textContent='Chat'};
 $('ci').onkeydown=e=>{const c=e.target.value.trim();if(e.key!=='Enter'||!c)return;if(r.ch?.readyState!=='open')return toast('Not connected yet');send({c});say2('You',c);e.target.value=''};
 $('bh').onclick=()=>{send({h:1});toast('Hand raised')};
 $('bt').onclick=()=>{if(r.ch?.readyState!=='open')return toast('Not connected yet');send({st:++r.stars});$('stars').textContent='⭐ '+r.stars};
 $('bw').onclick=async()=>{if(r.share){r.share.stop();await setShare(null)}const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d'),d=()=>{g.fillStyle='#fff';g.fillRect(0,0,1280,720)};d();
  const t=c.captureStream(5).getVideoTracks()[0],i=setInterval(()=>t.readyState==='live'?d():clearInterval(i),500);await setShare(t)}}
function say2(who,text){const p=document.createElement('p');p.textContent=who+': '+text;$('log').append(p);$('log').scrollTop=1e6}
function extra(r,m){if(m.c){say2(r.teacher?'Student':'Teacher',m.c);if($('chat').hidden)$('bk').textContent='Chat (new)'}else if(m.h)toast('✋ The student raised a hand');else if(m.st){r.stars=m.st;$('stars').textContent='⭐ '+m.st;toast('⭐ You got a star!')}else return false;return true}

// Admin watching: the teacher's browser sends the class picture it records. The admin sends nothing.
function serveWatchers(r){const seen=new Set();r.watchers=[];
 r.unwatch=r.ref.collection('watch').onSnapshot(q=>q.docs.forEach(async d=>{const x=d.data();if(x.t!==r.sess||x.answer||seen.has(d.id)||!r.rec)return;seen.add(d.id);
  const pc=new RTCPeerConnection({iceServers:ICE});r.watchers.push(pc);r.rec.stream.getTracks().forEach(t=>pc.addTrack(t,r.rec.stream));
  await pc.setRemoteDescription({type:'offer',sdp:x.offer});await pc.setLocalDescription();await gathered(pc);await r.ref.collection('watch').doc(d.id).update({answer:pc.localDescription.sdp})}),()=>{})}
const ongoing=()=>allClasses().filter(c=>c.status==='Scheduled'&&Date.now()>=+new Date(c.date+'T'+c.start)-EARLY&&Date.now()<=+new Date(c.date+'T'+c.end)+GRACE);
A['Live Class']=()=>`<div class="bar"><button onclick="refresh()">Refresh</button></div>`+card('Ongoing classes',table(['Time','Teacher','Student',''],ongoing().map(c=>[esc(c.start+'–'+c.end),esc(c.teacher),esc(c.name),`<button data-r="${esc(c.u+'_'+c.id)}" onclick="watch(this.dataset.r)">Watch</button>`])));
function watch(rid){const el=document.createElement('div');el.style.cssText='position:fixed;inset:0;z-index:9;background:#0b1224;color:#fff;display:flex;flex-direction:column;gap:8px;padding:10px';
 el.innerHTML='<div id="ws">Waiting for the teacher…</div><video autoplay playsinline controls style="flex:1;min-height:0;width:100%;background:#000"></video><button>Close</button>';document.body.append(el);
 const ref=fs.doc('rooms/'+rid),mine=ref.collection('watch').doc(uid()),v=el.querySelector('video');let pc,t,un2;
 const fail=e=>$('ws').textContent='Could not connect ('+(e.code||e.message)+')';
 const un=ref.onSnapshot(async s=>{const d=s.data();if(!d||d.t===t)return;t=d.t;try{pc?.close();un2?.();await mine.delete();pc=new RTCPeerConnection({iceServers:ICE});
  pc.addTransceiver('video',{direction:'recvonly'});pc.addTransceiver('audio',{direction:'recvonly'});pc.ontrack=e=>{v.srcObject=e.streams[0];$('ws').textContent='Watching. Your camera and microphone are off.'};
  await pc.setLocalDescription();await gathered(pc);await mine.set({t,offer:pc.localDescription.sdp});
  un2=mine.onSnapshot(a=>{const x=a.data();if(x?.answer&&pc.signalingState==='have-local-offer')pc.setRemoteDescription({type:'answer',sdp:x.answer})})}catch(e){fail(e)}},fail);
 el.querySelector('button').onclick=()=>{un();un2?.();pc?.close();mine.delete().catch(()=>{});el.remove()}}
