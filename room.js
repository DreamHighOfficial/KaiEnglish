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
 el.innerHTML=`<div>${esc(c.title)}, ${esc(c.start)}–${esc(c.end)} · <span id="rs">Waiting for the other person…</span><br><small>${teacher?'<span id="rec">Starting recording…</span>':'This class is recorded.'}</small></div><style>@media(min-width:601px){#tiles.sh{display:grid!important;grid-template-columns:minmax(0,3fr) minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr))}#tiles.sh #wrap{grid-row:span 2}#tiles.sh>.v{min-height:0!important}}</style><div id="tiles" style="flex:1;min-height:0;display:flex;flex-wrap:wrap;gap:8px"><div id="wrap" hidden style="position:relative;flex:3 1 100%;min-height:45%"><video id="vs" autoplay playsinline muted style="position:absolute;width:100%;height:100%;object-fit:contain;background:#000"></video><canvas id="ink" style="position:absolute;width:100%;height:100%;object-fit:contain;touch-action:none;cursor:crosshair"></canvas></div>${vid('vr')}${vid('vl',1)}</div>${toolbars()}`;
 document.body.append(el);setupInk(r);features(r);
 r.ac=new AudioContext();
 mic('vl',false);mic('vr',false);await media(r);if(R!==r)return;
 $('bm').onclick=()=>{r.muted=!r.muted;apply(r);label('bm',r.muted?'Unmute':'Mute',r.muted?'micoff':'mic');mic('vl',r.muted);send({m:!!r.muted})};
 $('bc').onclick=()=>{r.off=!r.off;apply(r);label('bc',r.off?'Start video':'Stop video',r.off?'camoff':'cam')};$('bv').onclick=()=>videoSettings(r);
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
function showScreen(r){const on=!!(r.share||r.peerShare),src=r.share?new MediaStream([r.share]):r.screenIn;$('wrap').hidden=!on;if(!on){r.annot=false;r.pen='none'}tools(r);$('tiles').classList.toggle('sh',on);
 if(src&&$('vs').srcObject?.getTracks()[0]!==src.getTracks()[0])$('vs').srcObject=src;$('bs').disabled=$('bw').disabled=!r.share&&r.peerShare}
async function setShare(t){const r=R;r.share=t;r.ink=[];r.redo=[];await r.tr?.[2].sender.replaceTrack(t);send({s:!!t});showScreen(r);paint(r);label('bs',t?'Stop share':'Share')}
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
 $('bk').onclick=()=>{$('chat').hidden=!$('chat').hidden;label('bk','Chat')};
 $('ci').onkeydown=e=>{const c=e.target.value.trim();if(e.key!=='Enter'||!c)return;if(r.ch?.readyState!=='open')return toast('Not connected yet');send({c});say2('You',c);e.target.value=''};
 $('bh').onclick=()=>{send({h:1});toast('Hand raised')};
 $('bt').onclick=()=>{if(r.ch?.readyState!=='open')return toast('Not connected yet');send({st:++r.stars});$('stars').textContent='⭐ '+r.stars};
 $('bw').onclick=async()=>{if(r.share){r.share.stop();await setShare(null)}const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d'),d=()=>{g.fillStyle='#fff';g.fillRect(0,0,1280,720)};d();
  const t=c.captureStream(5).getVideoTracks()[0],i=setInterval(()=>t.readyState==='live'?d():clearInterval(i),500);await setShare(t)}}
function say2(who,text){const p=document.createElement('p');p.textContent=who+': '+text;$('log').append(p);$('log').scrollTop=1e6}
function extra(r,m){if(m.del){r.ink=r.ink.filter(i=>i.id!==m.del);paint(r)}else if(m.z)point(r,m.z);else if(m.c){say2(r.teacher?'Student':'Teacher',m.c);if($('chat').hidden)label('bk','New chat')}else if(m.h)toast('✋ The student raised a hand');else if(m.st){r.stars=m.st;$('stars').textContent='⭐ '+m.st;toast('⭐ You got a star!')}else return false;return true}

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


// Zoom-style controls.
const PATHS={mic:'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3',cam:'M3 7h12v10H3zM15 11l6-4v10l-6-4',share:'M3 5h18v14H3zM12 16V8M8 12l4-4 4 4',board:'M4 4h16v12H4zM8 20l4-4 4 4',pen:'M4 20l1-5L16 4l4 4L9 19z',chat:'M4 5h16v11H11l-5 4v-4H4z',hand:'M7 13V6M10 12V4M13 12V5M16 13V7M7 13v2a5 5 0 0 0 9 0v-2',star:'M12 3l3 6 6 .9-4.500 4.3 1 6.3-5.500-3-5.500 3 1-6.3L3 9.900 9 9z',gear:'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',leave:'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
 mouse:'M6 3l12 10h-7l-4 7z',text:'M5 5h14M12 5v15',hi:'M5 20h14M8 15l8-11 3 2-8 11H8z',check:'M4 13l5 5L20 6',laser:'M12 9a3 3 0 1 0 .1 0M12 2v3M12 19v3M2 12h3M19 12h3',erase:'M8 20h12M4 15l10-11 6 6-9 10H8z',undo:'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12',redo:'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12',trash:'M5 7h14M9 7V4h6v3M7 7l1 14h8l1-14',save:'M12 4v11M7 11l5 5 5-5M5 20h14',close:'M6 6l12 12M18 6L6 18'};PATHS.micoff=PATHS.mic+'M4 4l16 16';PATHS.camoff=PATHS.cam+'M3 3l18 18';
const icon=k=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[k]}"/></svg>`;
const tbtn=([id,k,t])=>`<button id="${id}" type="button" title="${t}">${icon(k)}<span>${t}</span></button>`;
function label(id,t,k){const b=$(id);if(!b)return;b.querySelector('span').textContent=t;b.title=t;if(k)b.querySelector('path').setAttribute('d',PATHS[k])}
const TOOLS=[['t_none','mouse','Mouse'],['t_text','text','Text'],['t_pen','pen','Draw'],['t_hi','hi','Highlight'],['t_check','check','Stamp'],['t_laser','laser','Spotlight'],['t_erase','erase','Eraser']];
function toolbars(){return `<style>.zb button,#tools button{display:flex;flex-direction:column;align-items:center;gap:2px;background:none;border:0;color:#eee;font-size:11px;padding:5px 8px;min-width:52px}.zb button:hover,#tools button:hover,#tools button.on{background:#2d6cdf}.zb button:disabled{opacity:.35}.zb{display:flex;flex-wrap:wrap;justify-content:center;gap:2px;background:#1f2023;border-radius:10px;padding:4px}
 #tools{position:absolute;left:10px;top:64px;bottom:96px;display:flex;flex-direction:column;overflow-y:auto;background:#1f2023;border-radius:10px;padding:4px;z-index:2}#tools[hidden]{display:none}#tools button{flex:none}#bx{background:#c62828}</style>
 <div id="tools" hidden>${TOOLS.map(tbtn).join('')}<input id="col" type="color" value="#e5262b" aria-label="Colour" style="flex:none;width:100%;padding:2px">${[['tu','undo','Undo'],['tr','redo','Redo'],['tc','trash','Clear'],['td','save','Save'],['tz','close','Close']].map(tbtn).join('')}</div>
 <div class="zb">${[['bm','mic','Mute'],['bc','cam','Stop video'],['bs','share','Share'],['bw','board','Whiteboard'],['ba','pen','Annotate'],['bk','chat','Chat'],['bh','hand','Raise hand'],['bt','star','Give star'],['bv','gear','Settings'],['bx','leave','Leave']].map(tbtn).join('')}</div>`}
function tools(r){const on=!$('wrap').hidden&&r.annot;$('tools').hidden=!on;$('ink').style.pointerEvents=on&&r.pen!=='none'?'auto':'none';TOOLS.forEach(([id])=>$(id).classList.toggle('on',id==='t_'+r.pen))}
// Marks are stored as fractions of the shared picture, so they line up on every screen size.
function mark(g,i,W,H){g.strokeStyle=g.fillStyle=i.c;g.lineCap=g.lineJoin='round';
 if(i.t){g.font=`600 ${W*(i.t==='✓'?.05:.025)}px Figtree,sans-serif`;g.textBaseline='middle';return g.fillText(i.t,i.p[0]*W,i.p[1]*H)}
 g.globalAlpha=i.h?.35:1;g.lineWidth=W*(i.h?.018:.003);g.beginPath();g.moveTo(i.p[0]*W,i.p[1]*H);g.lineTo(i.p[2]*W,i.p[3]*H);g.stroke();g.globalAlpha=1}
function paint(r){const c=$('ink'),v=$('vs');c.width=v.videoWidth||1280;c.height=v.videoHeight||720;const g=c.getContext('2d');r.ink.forEach(i=>mark(g,i,c.width,c.height));
 if(r.dot){g.fillStyle='rgba(255,30,30,.7)';g.beginPath();g.arc(r.dot[0]*c.width,r.dot[1]*c.height,c.width*.012,0,7);g.fill()}}
function point(r,z){r.dot=z;paint(r);clearTimeout(r.fade);r.fade=setTimeout(()=>{r.dot=null;if(R===r)paint(r)},1200)}
function put(r,i){r.ink.push(i);r.mine.push(i.id);r.redo=[];mark($('ink').getContext('2d'),i,$('ink').width,$('ink').height);send({l:i})}
function drop(r,id){const gone=r.ink.filter(i=>i.id===id);r.ink=r.ink.filter(i=>i.id!==id);paint(r);send({del:id});return gone}
function setupInk(r){const c=$('ink');let last,id;r.mine=[];r.redo=[];r.pen='none';$('vs').onresize=()=>paint(r);
 const at=e=>{const b=c.getBoundingClientRect(),k=Math.min(b.width/c.width,b.height/c.height),w=c.width*k,h=c.height*k;return[(e.clientX-b.left-(b.width-w)/2)/w,(e.clientY-b.top-(b.height-h)/2)/h]};
 const erase=([x,y])=>{const hit=r.ink.find(i=>Math.hypot((i.p[2]??i.p[0])-x,(i.p[3]??i.p[1])-y)<.025||Math.hypot(i.p[0]-x,i.p[1]-y)<.025);if(hit)drop(r,hit.id)};
 c.onpointerdown=e=>{const p=at(e);id=uid();if(r.pen==='text'){e.preventDefault();return typeAt(r,e,p)}if(r.pen==='check')return put(r,{id,p,t:'✓',c:$('col').value});c.setPointerCapture(e.pointerId);last=p;if(r.pen==='erase')erase(p)};
 c.onpointerup=c.onpointercancel=()=>last=null;
 c.onpointermove=e=>{const p=at(e);if(r.pen==='laser'){point(r,p);return send({z:p})}if(!last)return;if(r.pen==='erase')erase(p);else put(r,{id,p:[...last,...p],c:$('col').value,h:r.pen==='hi'});last=p};
 TOOLS.forEach(([b])=>$(b).onclick=()=>{r.pen=b.slice(2);tools(r)});
 $('ba').onclick=()=>{if($('wrap').hidden)return toast('Share a screen or whiteboard first');r.annot=!r.annot;r.pen=r.annot?'pen':'none';tools(r)};
 $('tz').onclick=()=>{r.annot=false;r.pen='none';tools(r)};
 $('tu').onclick=()=>{let i;while((i=r.mine.pop())){const g=drop(r,i);if(g.length){r.redo.push(g);break}}};
 $('tr').onclick=()=>{const g=r.redo.pop();if(!g)return;g.forEach(i=>{r.ink.push(i);send({l:i})});r.mine.push(g[0].id);paint(r)};
 $('tc').onclick=()=>{r.ink=[];paint(r);send({x:1})};
 $('td').onclick=()=>{const o=document.createElement('canvas'),v=$('vs');o.width=c.width;o.height=c.height;const g=o.getContext('2d');g.drawImage(v,0,0,o.width,o.height);g.drawImage(c,0,0);const a=document.createElement('a');a.href=o.toDataURL();a.download='class-board.png';a.click()}}
// Typing on the shared screen or whiteboard: tap a spot, type, then press Enter.
function typeAt(r,e,p){$('typing')?.blur();const i=document.createElement('input');i.id='typing';i.maxLength=80;i.placeholder='Type, then Enter';i.setAttribute('aria-label','Text to add');
 i.style.cssText=`position:fixed;left:${Math.min(e.clientX,innerWidth-230)}px;top:${e.clientY-20}px;width:220px`;r.el.append(i);i.focus();let done;
 const end=keep=>{if(done)return;done=true;const t=i.value.trim();i.remove();if(keep&&t&&R===r)put(r,{id:uid(),p,t,c:$('col').value})};
 i.onkeydown=k=>{if(k.key==='Enter')end(true);if(k.key==='Escape')end(false)};i.onblur=()=>end(true)}
