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
 const vid=(i,m)=>`<video id="${i}" autoplay playsinline ${m?'muted':''} style="flex:1 1 280px;min-width:0;max-height:100%;object-fit:contain;background:#000;border-radius:10px"></video>`;
 el.innerHTML=`<div>${esc(c.title)}, ${esc(c.start)}–${esc(c.end)} · <span id="rs">Waiting for the other person…</span><br><small>${teacher?'<span id="rec">Starting recording…</span>':'This class is recorded.'}</small></div><style>@media(min-width:601px){#tiles.sh{display:grid!important;grid-template-columns:minmax(0,3fr) minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr))}#tiles.sh #wrap{grid-row:span 2}#tiles.sh>video{width:100%;height:100%;min-height:0}}</style><div id="tiles" style="flex:1;min-height:0;display:flex;flex-wrap:wrap;gap:8px"><div id="wrap" hidden style="position:relative;flex:3 1 100%;min-height:45%"><video id="vs" autoplay playsinline muted style="position:absolute;width:100%;height:100%;object-fit:contain;background:#000"></video><canvas id="ink" style="position:absolute;width:100%;height:100%;object-fit:contain;touch-action:none;cursor:crosshair"></canvas></div>${vid('vr')}${vid('vl',1)}</div><div id="tools" class="bar" hidden style="margin:0;justify-content:center"><button id="tp">Pen ✓</button><button id="th">Highlighter</button><button id="tc">Clear drawings</button></div><div class="bar" style="margin:0;justify-content:center"><button id="bm">Mute</button><button id="bc">Camera off</button><button id="bs">Share screen</button><button id="bx" class="go">Leave class</button></div>`;
 document.body.append(el);setupInk(r);
 r.ac=new AudioContext();
 try{r.me=await navigator.mediaDevices.getUserMedia({audio:true,video:true})}catch{try{r.me=await navigator.mediaDevices.getUserMedia({audio:true})}catch{r.me=new MediaStream();alert('Allow the camera and microphone in your browser, then enter again.')}}
 $('vl').srcObject=r.me;
 const flip=(b,kind,a,z)=>$(b).onclick=()=>{const t=r.me.getTracks().find(t=>t.kind===kind);if(t){t.enabled=!t.enabled;$(b).textContent=t.enabled?a:z}};
 flip('bm','audio','Mute','Unmute');flip('bc','video','Camera off','Camera on');
 $('bs').onclick=toggleShare;$('bx').onclick=leaveRoom;onbeforeunload=e=>e.preventDefault();
 const ref=r.ref=fs.doc('rooms/'+c.rid),fail=e=>{$('rs').textContent='Could not connect ('+(e.code||e.message)+'). Leave and enter again.'};
 try{if(teacher){await ref.set({teacher:me,student:c.student,startAt:new Date(c.at),t:r.sess});startRecording(r)}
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
 pc.onconnectionstatechange=()=>{if(R!==r||r.pc!==pc)return;const s=pc.connectionState;$('rs').textContent=s==='connected'?'Connected':'Connection: '+s;if(s==='failed'&&!r.teacher)offer(r)};
 return pc}
async function attach(r,tr){const get=k=>r.me.getTracks().find(t=>t.kind===k)||null;await tr[0].sender.replaceTrack(get('audio'));await tr[1].sender.replaceTrack(get('video'));await tr[2].sender.replaceTrack(r.share);r.tr=tr}
async function offer(r){const pc=peer(r);r.oid=uid();wire(r,pc.createDataChannel('s'));await attach(r,['audio','video','video'].map(k=>pc.addTransceiver(k)));
 await pc.setLocalDescription();await gathered(pc);await r.ref.update({offer:{t:r.seen,id:r.oid,sdp:pc.localDescription.sdp}})}
const gathered=pc=>new Promise(done=>{if(pc.iceGatheringState==='complete')return done();pc.onicegatheringstatechange=()=>pc.iceGatheringState==='complete'&&done();setTimeout(done,3000)});
const send=m=>R?.ch?.readyState==='open'&&R.ch.send(JSON.stringify(m));
function wire(r,ch){r.ch=ch;ch.onopen=()=>{send({s:!!r.share});if(r.share)r.ink.forEach(l=>send({l}))};
 ch.onmessage=e=>{const m=JSON.parse(e.data);if('s'in m){if(m.s!==r.peerShare)r.ink=[];r.peerShare=m.s;showScreen(r)}else if(m.l)r.ink.push(m.l);else r.ink=[];paint(r)}}
function showScreen(r){const on=!!(r.share||r.peerShare),src=r.share?new MediaStream([r.share]):r.screenIn;$('wrap').hidden=$('tools').hidden=!on;$('tiles').classList.toggle('sh',on);
 if(src&&$('vs').srcObject?.getTracks()[0]!==src.getTracks()[0])$('vs').srcObject=src;$('bs').disabled=!r.share&&r.peerShare}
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
function leaveRoom(){const r=R;R=null;r.unsub?.();r.pc?.close();r.share?.stop();r.me?.getTracks().forEach(t=>t.stop());r.rec?.state==='recording'&&r.rec.stop();r.clock?.terminate();r.el.remove();onbeforeunload=null}

// Recording pieces are saved every 5 seconds, so a crash or closed tab keeps what was recorded.
const idb=()=>new Promise((ok,no)=>{const q=indexedDB.open('kai-rec',1);q.onupgradeneeded=()=>q.result.createObjectStore('p',{autoIncrement:true});q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
const tx=async(mode,f)=>{const d=await idb();return new Promise((ok,no)=>{const t=d.transaction('p',mode),q=f(t.objectStore('p'));t.oncomplete=()=>ok(q?.result);t.onerror=()=>no(t.error)})};
function startRecording(r){try{const cv=document.createElement('canvas');cv.width=1280;cv.height=720;const g=cv.getContext('2d');
 r.ac.resume();r.mix=r.ac.createMediaStreamDestination();if(r.me.getAudioTracks()[0])r.ac.createMediaStreamSource(r.me).connect(r.mix);
 const draw=(v,x,y,w,h)=>{const W=v?.videoWidth||v?.width,H=v?.videoHeight||v?.height;if(!W)return;const k=Math.min(w/W,h/H),a=W*k,b=H*k;g.drawImage(v,x+(w-a)/2,y+(h-b)/2,a,b)};
 // A worker drives the drawing so it keeps going when the teacher switches to another tab.
 r.clock=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),66)'])));
 r.clock.onmessage=()=>{g.fillStyle='#000';g.fillRect(0,0,1280,720);
  const big=r.share||r.peerShare?$('vs'):null;
  if(big){draw(big,0,0,960,720);draw($('ink'),0,0,960,720);draw($('vr'),960,0,320,360);draw($('vl'),960,360,320,360)}else{draw($('vr'),0,0,640,720);draw($('vl'),640,0,640,720)}};
 const stream=new MediaStream([...cv.captureStream(15).getTracks(),...r.mix.stream.getTracks()]);
 const type=['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t)),name=`${r.c.date} ${r.c.start.replace(':','')} ${r.c.title}`,key=r.sess;
 r.rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:1e6});
 r.rec.ondataavailable=e=>e.data.size&&tx('readwrite',s=>s.add({key,name,type,blob:e.data})).catch(()=>{if($('rec'))$('rec').textContent='Recording cannot be saved. Free up disk space.'});
 r.rec.onstop=()=>setTimeout(()=>saveRecording(key),1000);
 r.rec.start(5000);$('rec').textContent='● Recording'}catch(e){$('rec').textContent='Not recording: '+e.message}}
async function saveRecording(key){const p=(await tx('readonly',s=>s.getAll())).filter(x=>x.key===key);if(!p.length)return;
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(p.map(x=>x.blob),{type:p[0].type}));a.download=p[0].name+(p[0].type==='video/mp4'?'.mp4':'.webm');a.click();showRecordings()}
async function showRecordings(){const all=await tx('readonly',s=>s.getAll()),names=new Map(all.map(x=>[x.key,x.name]));
 if($('recs'))$('recs').innerHTML=card('Recordings on this computer',[...names].map(([k,n])=>`<p>${esc(n)} <button onclick="saveRecording('${k}')">Download</button> <button onclick="deleteRecording('${k}')">Delete</button></p>`).join('')||'<p>None yet.</p>')}
async function deleteRecording(key){if(!confirm('Delete this recording?'))return;await tx('readwrite',s=>{s.openCursor().onsuccess=e=>{const c=e.target.result;if(c){if(c.value.key===key)c.delete();c.continue()}}});showRecordings()}
