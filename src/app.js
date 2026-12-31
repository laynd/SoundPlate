const $=i=>document.getElementById(i),MM=25.4;
const METAL={steel:[200e9,7850],aluminium:[69e9,2700],brass:[105e9,8500]};
const S={round:false,size:4,metal:'steel',thick:.2,at:'centre',src:'tone',freq:1100,grains:1e6,drive:1,glow:1,oct:1,tones:2,react:.5,view:'plate',
 kind:'stack',from:'sweep',made:'sand',f1:150,f2:3500,t1:0,t2:0,height:4,outline:'square',fill:.35,smooth:1.2,base:0,tile:2,relief:3,cell:'fine'};
const gpu=new Gpu();let modes=[],reson=[],cur=[],building=false,running=true,song=null,meshInfo=null;
const fmtHz=f=>f<1000?Math.round(f)+' Hz':(f/1000).toFixed(2)+' kHz';
const b16=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<u.length;i++)u[i]=b.charCodeAt(i);return new Int16Array(u.buffer);};

/* ---- plate ---- */
const shapeCache={};
function shapes(round){
  if(shapeCache[round])return shapeCache[round];
  const src=round?MODES.rd:MODES.sq,c=b16(src.c),M=src.lam.length,o=new Float32Array(M*F2);
  const xs=Float64Array.from({length:F},(_,i)=>(i+.5)/F*2-1);
  if(!round){const n=src.n,P=[];for(let k=0;k<2*n;k++)P.push(xs.map((x,i)=>k===0?1:k===1?x:((2*k-1)*x*P[k-1][i]-(k-1)*P[k-2][i])/k));
    const Q=P.map((p,k)=>p.map(v=>v*Math.sqrt(k+.5)));const row=new Float64Array(n);
    for(let m=0;m<M;m++){const a=src.px[m],b=src.py[m],w=c.subarray(m*n*n,(m+1)*n*n);
      for(let x=0;x<F;x++){for(let j=0;j<n;j++){let s=0;for(let i=0;i<n;i++)s+=w[i*n+j]*Q[2*i+a][x];row[j]=s;}
        for(let y=0;y<F;y++){let s=0;for(let j=0;j<n;j++)s+=row[j]*Q[2*j+b][y];o[m*F2+y*F+x]=s;}}}}
  else for(let m=0;m<M;m++){const t=c.subarray(m*src.s,(m+1)*src.s),n=src.n[m];
    for(let y=0;y<F;y++)for(let x=0;x<F;x++){const r=Math.min(1,Math.hypot(xs[x],xs[y])),q=r*(src.s-1.001),k=q|0;o[m*F2+y*F+x]=(t[k]+(t[k+1]-t[k])*(q-k))*Math.cos(n*Math.atan2(xs[y],xs[x]));}}
  for(let m=0;m<M;m++){let s=0,n=0;const a=m*F2;for(let y=0;y<F;y++)for(let x=0;x<F;x++)if(!round||xs[x]**2+xs[y]**2<=1){s+=o[a+y*F+x]**2;n++;}s=Math.sqrt(n/s);for(let i=0;i<F2;i++)o[a+i]*=s;}
  return shapeCache[round]={o,lam:src.lam};
}
function setPlate(newShape){
  const sh=shapes(S.round),[E,rho]=METAL[S.metal],L=S.size*MM/1000*(S.round?.5:1),k=S.thick/1000*Math.sqrt(E/(12*rho*.91))/(2*Math.PI*L*L);
  if(newShape)gpu.setModes(sh.o);
  const pt={centre:[0,0],edge:[.98,0],corner:[.97,.97],off:S.round?[.45,0]:[.55,.31]}[S.at]||[0,0];
  const px=(pt[0]+1)/2*F-.5,py=(pt[1]+1)/2*F-.5,x=Math.min(F-2,px|0),y=Math.min(F-2,py|0),fx=px-x,fy=py-y;
  modes=sh.lam.map((l,m)=>{const a=m*F2+y*F+x,o=sh.o;return{m,f:l*k,g:(o[a]*(1-fx)+o[a+1]*fx)*(1-fy)+(o[a+F]*(1-fx)+o[a+F+1]*fx)*fy};});
  reson=[];for(const m of modes)if(m.f>0&&Math.abs(m.g)>.12&&!(reson.length&&m.f<reson[reson.length-1]*1.004))reson.push(m.f);
  showPattern();
}
const Qf=45;
function acts(tones){ // tones: [{f,p}] with p summing to 1 -> how much each plate mode moves
  const list=modes.map(m=>({m:m.m,re:[0,0,0,0],im:[0,0,0,0],w:0}));const top=reson[reson.length-1]||1e4;
  tones.slice(0,4).forEach((t,k)=>{const f=Math.min(top,Math.max(reson[0]*.6,t.f));let s=0;
    modes.forEach((m,i)=>{const a=m.f*m.f-f*f,b=f*m.f/Qf+1e-6*f*f,d=a*a+b*b;const r=m.g*a/d,j=-m.g*b/d;list[i].re[k]=r;list[i].im[k]=j;s+=r*r+j*j;});
    const n=Math.sqrt(t.p/s);for(const l of list){l.re[k]*=n;l.im[k]*=n;l.w+=l.re[k]**2+l.im[k]**2;}});
  return list.filter(l=>l.w>1e-6).sort((a,b)=>b.w-a.w).slice(0,MAXA);
}

/* ---- sound ---- */
let AC,osc,oscG,an,spec,avg,srcNode,media,peak=1e-9;
function audio(){if(!AC){AC=new AudioContext();an=AC.createAnalyser();an.fftSize=8192;an.smoothingTimeConstant=0;an.minDecibels=-120;spec=new Float32Array(an.frequencyBinCount);avg=new Float32Array(an.frequencyBinCount);}AC.resume();return AC;}
function toneOn(on){if(on){audio();if(!osc){osc=AC.createOscillator();oscG=AC.createGain();oscG.gain.value=0;osc.connect(oscG).connect(AC.destination);osc.start();}osc.frequency.value=S.freq;oscG.gain.setTargetAtTime(.12,AC.currentTime,.03);}
  else if(oscG)oscG.gain.setTargetAtTime(0,AC.currentTime,.03);
  $('hear').setAttribute('aria-pressed',on);$('hear').textContent=on?'Mute tone':'Hear tone';}
function pickTones(pw,hz,n){ // strongest separate notes; bass is held back so it does not drown the rest
  const lo=Math.max(2,Math.floor(50/hz)),hi=Math.min(pw.length-2,Math.floor(6000/hz)),c=[];
  for(let i=lo;i<hi;i++){const v=pw[i];if(v>pw[i-1]&&v>=pw[i+1]){const a=Math.log(pw[i-1]+1e-20),b=Math.log(v+1e-20),d=Math.log(pw[i+1]+1e-20),q=a-2*b+d;c.push({f:(i+(q?Math.max(-.5,Math.min(.5,.5*(a-d)/q)):0))*hz,p:v*i*hz});}}
  c.sort((a,b)=>b.p-a.p);const out=[];for(const t of c){if(out.every(o=>Math.abs(Math.log2(o.f/t.f))>.08))out.push(t);if(out.length>=n)break;}
  const s=out.reduce((a,t)=>a+t.p,0);return s>0?out.map(t=>({f:t.f*2**S.oct,p:t.p/s})):[];
}
function liveTones(dt){
  if(S.src==='tone')return{t:[{f:S.freq,p:1}],lvl:1};
  if(!an||!srcNode||(S.src==='song'&&media&&media.paused))return{t:[],lvl:0};
  an.getFloatFrequencyData(spec);const k=1-Math.exp(-dt/(.05+S.react*S.react*2));let e=0;
  for(let i=0;i<avg.length;i++){const v=spec[i]>-119?10**(spec[i]/10):0;avg[i]+=(v-avg[i])*k;if(i>8)e+=avg[i];}
  peak=Math.max(e,peak*Math.exp(-dt/20));if(e<1e-9)return{t:[],lvl:0};
  return{t:pickTones(avg,AC.sampleRate/an.fftSize,S.tones),lvl:Math.max(.35,Math.min(1,(e/peak)**.25))};
}
function plug(node,hear){srcNode&&srcNode.disconnect();srcNode=node;avg&&avg.fill(0);peak=1e-9;if(node){node.connect(an);if(hear)node.connect(AC.destination);}}
let stream;function dropStream(){stream&&stream.getTracks().forEach(t=>t.stop());stream=null;}
let mediaNode;
async function setSrc(s){
  S.src=s;toneOn(false);dropStream();if(media)media.pause();if(srcNode)plug(null);
  for(const b of document.querySelectorAll('[data-src]'))b.setAttribute('aria-pressed',b.dataset.src===s);
  for(const k of['tone','song','mic','pc'])$('p_'+k).hidden=k!==s;$('p_mix').hidden=s==='tone';say('');
  if(s==='song'&&mediaNode)plug(mediaNode,true);
}
async function listen(kind){try{audio();
  stream=kind==='mic'?await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}):await navigator.mediaDevices.getDisplayMedia({video:true,audio:{suppressLocalAudioPlayback:false}});
  if(!stream.getAudioTracks().length){dropStream();say('No sound was shared. Choose "Entire screen" and turn on "Also share system audio".',1);return;}
  stream.getVideoTracks().forEach(t=>t.enabled=false);plug(AC.createMediaStreamSource(new MediaStream(stream.getAudioTracks())),false);say('Listening.');
 }catch(e){say(kind==='mic'?'The microphone was not allowed.':'Sharing was cancelled.',1);}}
async function loadSong(file){
  audio();if(S.src!=='song')await setSrc('song');media=$('player');if(!mediaNode)mediaNode=AC.createMediaElementSource(media);
  if(media.src)URL.revokeObjectURL(media.src);media.src=URL.createObjectURL(file);media.hidden=false;plug(mediaNode,true);$('songname').textContent=file.name;
  media.play().catch(()=>{});
  try{const b=await AC.decodeAudioData(await file.arrayBuffer());const n=b.length,m=new Float32Array(n);for(let c=0;c<b.numberOfChannels;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++)m[i]+=d[i]/b.numberOfChannels;}
    song={name:file.name.replace(/\.[^.]+$/,''),data:m,rate:b.sampleRate,dur:b.duration};S.t1=0;S.t2=Math.floor(b.duration);$('t1').value=0;$('t2').value=S.t2;setFrom('song');
  }catch(e){song=null;say('This file could not be read as audio. MP3, WAV, FLAC, M4A and OGG normally work.',1);}
}
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
  for(let l=2;l<=n;l<<=1){const a=-2*Math.PI/l,h=l>>1,c=Math.cos(a),s=Math.sin(a);for(let i=0;i<n;i+=l){let x=1,y=0;for(let k=i;k<i+h;k++){const q=k+h,u=re[q]*x-im[q]*y,v=re[q]*y+im[q]*x;re[q]=re[k]-u;im[q]=im[k]-v;re[k]+=u;im[k]+=v;const t=x*c-y*s;y=x*s+y*c;x=t;}}}}
function songTones(Z){ // one set of notes per printed layer
  const n=8192,win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n)),out=[];const a=S.t1*song.rate,b=Math.min(S.t2,song.dur)*song.rate;let last=[{f:reson[2],p:1}];const sm=new Float32Array(n/2);
  for(let z=0;z<Z;z++){for(let i=0;i<sm.length;i++)sm[i]*=.5;
    for(let k=0;k<4;k++){const c=Math.floor(a+(b-a)*(z+(k+.5)/4)/Z)-n/2,re=new Float64Array(n),im=new Float64Array(n);for(let i=0;i<n;i++)re[i]=(song.data[c+i]||0)*win[i];fft(re,im);for(let i=0;i<sm.length;i++)sm[i]+=re[i]*re[i]+im[i]*im[i];}
    let t=pickTones(sm,song.rate/n,S.tones);if(!t.length)t=last;last=t;out.push(t);}
  return out;
}

/* ---- 3D body ---- */
const worker=new Worker(URL.createObjectURL(new Blob([WORKER],{type:'text/javascript'})));
const job=(m,tr)=>new Promise((ok,no)=>{worker.onmessage=e=>{if(e.data.progress)prog(e.data.progress);else if(e.data.error)no(Error(e.data.error));else ok(e.data);};worker.onerror=e=>no(Error(e.message));worker.postMessage(m,tr||[]);});
const prog=(t,f)=>{$('prog').hidden=!t;$('progt').textContent=t||'';if(f!=null)$('bar').value=f;else $('bar').removeAttribute('value');};
const pushParams=(drv)=>gpu.params({size:S.size*MM,drive:S.drive*drv,round:S.round,glow:S.glow});
async function build(){
  if(building)return;if(S.kind==='stack'&&S.from==='song'&&!song){say('Choose a song first, under Sound.',1);return;}
  if(S.kind==='stack'&&S.from==='song'&&S.t2-S.t1<1){say('The song section must be at least 1 second long.',1);return;}
  building=true;$('build').disabled=true;$('save').disabled=true;const t0=performance.now();say('');
  try{
    const d=gpu.dev,size=S.size*MM,round=S.round;let r;
    if(S.kind==='relief'){prog('Raising the pattern');
      let h,N;if(S.made==='sand'){N=H;h=await gpu.read(gpu.hgt,H2*4);const s=Float32Array.from(h).sort(),q=s[Math.floor(s.length*.96)]||1;for(let i=0;i<h.length;i++)h[i]=Math.min(1,h[i]/q);}
      else{const e=d.createCommandEncoder();gpu.onlyField(e);d.queue.submit([e.finish()]);N=F;h=await gpu.read(gpu.field,F2*4);for(let i=0;i<h.length;i++)h[i]=1/(1+(h[i]/.22)**2);}
      r=await job({cmd:'relief',h,N,size,round,base:S.tile,height:S.relief},[h.buffer]);
    }else{
      const N=F,cell=size/N,Z=Math.max(16,Math.round(S.height*MM/cell)),sand=S.made==='sand';
      const seq=S.from==='song'?songTones(Z):Array.from({length:Z},(_,z)=>[{f:S.f1*(S.f2/S.f1)**(z/(Z-1)),p:1}]);
      const rb=d.createBuffer({size:Z*F2*4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});pushParams(1);
      if(sand){gpu.setAct(acts(seq[0]));for(let i=0;i<10;i++){const e=d.createCommandEncoder();gpu.sim(e,40);d.queue.submit([e.finish()]);}}
      for(let z=0;z<Z;z++){gpu.setAct(acts(seq[z]));const e=d.createCommandEncoder();
        if(sand){gpu.sim(e,40);gpu.down(e);e.copyBufferToBuffer(gpu.dwn,0,rb,z*F2*4,F2*4);}else{gpu.onlyField(e);e.copyBufferToBuffer(gpu.field,0,rb,z*F2*4,F2*4);}
        if(z%6===0)gpu.draw(e,camera(),false);d.queue.submit([e.finish()]);
        if(z%6===0){await d.queue.onSubmittedWorkDone();prog('Layer '+(z+1)+' of '+Z,z/Z);await new Promise(q=>setTimeout(q));}}
      prog('Reading layers');const vol=await gpu.read(rb,Z*F2*4);rb.destroy();
      r=await job({cmd:'stack',vol,N,Z,cell,sand,round,fill:S.fill,smooth:S.smooth,base:S.base,outline:S.outline==='square'?(round?'round':'square'):S.outline,half:S.cell==='draft'},[vol.buffer]);
    }
    const m=r.mesh;if(m.idx.byteLength>gpu.dev.limits.maxBufferSize)throw Error('The mesh is too large to show. Use Draft detail.');
    gpu.setMesh(m);const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(let i=0;i<m.pos.length;i++){const k=i%3,v=m.pos[i];if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v;}
    meshInfo={lo,hi,tris:m.idx.length/3,volume:m.volume,...m.info,secs:(performance.now()-t0)/1000,kind:S.kind};
    const a=meshInfo,mm=k=>(hi[k]-lo[k]).toFixed(1);
    $('stats').innerHTML='';const row=(k,v)=>{const t=document.createElement('div');t.innerHTML='<dt></dt><dd></dd>';t.children[0].textContent=k;t.children[1].textContent=v;$('stats').append(t);};
    row('Size',mm(0)+' × '+mm(1)+' × '+mm(2)+' mm');row('Triangles',a.tris.toLocaleString());row('File size',Math.round(a.tris*50/1e6)+' MB');row('Volume',a.volume.toFixed(1)+' cm³');
    row('Built in',a.secs.toFixed(1)+' s');
    setView('body');$('save').disabled=false;
  }catch(e){console.error(e);say('The body could not be built: '+e.message,1);}
  prog('');building=false;$('build').disabled=false;
}
async function save(){prog('Writing STL');const r=await job({cmd:'stl'});prog('');const n=(S.kind==='stack'?(S.from==='song'&&song?song.name:'sweep '+S.f1+'-'+S.f2+' Hz'):'pattern tile').replace(/[^\w\- ]+/g,'').trim()||'sound body';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([r.stl],{type:'model/stl'}));a.download=n+'.stl';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);say('Saved '+n+'.stl to your downloads. Units are millimetres.');}

/* ---- view ---- */
const cams={plate:{yaw:-.5,pitch:.95,d:2.4},body:{yaw:-.7,pitch:.45,d:2.6}};
function camera(){
  const c=cams[S.view],size=S.size*MM,cv=$('view'),asp=cv.width/cv.height;let ctr=[0,0,0],R=size;
  if(S.view==='body'&&meshInfo){const{lo,hi}=meshInfo;ctr=lo.map((v,i)=>(v+hi[i])/2);R=Math.max(size,hi[2]-lo[2]);}
  const cp=Math.cos(c.pitch),f=[-Math.sin(c.yaw)*cp,Math.cos(c.yaw)*cp,-Math.sin(c.pitch)],r=[Math.cos(c.yaw),Math.sin(c.yaw),0],u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
  const D=c.d*R*(asp<1?1/asp:1)*.75,e=ctr.map((v,i)=>v-f[i]*D),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],n=D*.02,fa=D+R*4,s=1/Math.tan(.35),k=fa/(fa-n);
  const X=s/asp,m=new Float32Array(28);
  for(let i=0;i<3;i++){m[i*4]=X*r[i];m[i*4+1]=s*u[i];m[i*4+2]=k*f[i];m[i*4+3]=f[i];}
  m[12]=-X*dot(r,e);m[13]=-s*dot(u,e);m[14]=-k*dot(f,e)-k*n;m[15]=-dot(f,e);m.set(r,16);m.set(u,20);m.set(e,24);return m;
}
function setView(v){S.view=v;for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',b.dataset.view===v);$('stats').hidden=!(v==='body'&&meshInfo);$('empty').hidden=!(v==='body'&&!meshInfo);}
let last=0,fps=0,ft=0,fc=0,steps=8;
function frame(t){requestAnimationFrame(frame);const dt=Math.min(.1,(t-last)/1000||.016);last=t;if(building)return;
  const cv=$('view'),dp=Math.min(2,devicePixelRatio),w=Math.max(1,Math.round(cv.clientWidth*dp)),h=Math.max(1,Math.round(cv.clientHeight*dp));if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
  if(sweeping){S.freq*=2**(dt/9);if(S.freq>reson[reson.length-1])S.freq=reson[0];syncFreq();}
  const e=gpu.dev.createCommandEncoder();
  if(S.view==='plate'&&running){const L=liveTones(dt);cur=L.t;pushParams(L.t.length?L.lvl:0);if(L.t.length)gpu.setAct(acts(L.t));gpu.sim(e,steps);}
  gpu.draw(e,camera(),S.view==='body');gpu.dev.queue.submit([e.finish()]);
  fc++;if(t-ft>500){fps=fc*1000/(t-ft);fc=0;ft=t;$('fps').textContent=Math.round(fps)+' fps';$('now').textContent=S.src==='tone'?fmtHz(S.freq):cur.length?cur.map(c=>fmtHz(c.f)).join(' + '):'Waiting for sound';}
}

/* ---- controls ---- */
let sweeping=false;
const say=(t,bad)=>{$('msg').textContent=t;$('msg').className=bad?'bad':'';};
function showPattern(){const i=reson.findIndex(f=>f>S.freq*1.002);$('near').textContent=reson.length+' patterns, '+fmtHz(reson[0])+' to '+fmtHz(reson[reson.length-1]);}
function syncFreq(){$('freq').value=Math.log2(S.freq);$('freqv').value=Math.round(S.freq);if(osc)osc.frequency.setTargetAtTime(S.freq,AC.currentTime,.02);}
function setFreq(f){S.freq=Math.min(16000,Math.max(20,f||440));syncFreq();}
function step(d){const c=d>0?reson.find(f=>f>S.freq*1.003):[...reson].reverse().find(f=>f<S.freq*.997);if(c)setFreq(c);}
function setFrom(v){S.from=v;$('from').value=v;$('r_song').hidden=v!=='song';$('r_sweep').hidden=v!=='sweep';}
function wire(){
  const range=(id,key,f,after)=>{const e=$(id),o=$(id+'v');const u=()=>{S[key]=+e.value;o.textContent=f(S[key]);after&&after();};e.oninput=u;e.value=S[key];o.textContent=f(S[key]);};
  range('size','size',v=>v+' in',()=>{setPlate();regrain();});range('thick','thick',v=>v.toFixed(2)+' mm',()=>setPlate());
  range('drive','drive',v=>v.toFixed(1)+'×');range('oct','oct',v=>v?'+'+v+' oct':'none');range('tones','tones',v=>v);range('react','react',v=>v<.35?'fast':v<.7?'medium':'slow');
  range('height','height',v=>v+' in');range('fill','fill',v=>Math.round(v*100)+'%');range('smooth','smooth',v=>v.toFixed(1)+' mm');range('base','base',v=>v?v.toFixed(1)+' mm':'none');range('tile','tile',v=>v.toFixed(1)+' mm');range('relief','relief',v=>v.toFixed(1)+' mm');
  const sel=(id,key,fn)=>{$(id).value=String(S[key]);$(id).onchange=e=>{const v=e.target.value;S[key]=typeof S[key]==='number'?+v:v;fn&&fn();};};
  sel('metal','metal',()=>setPlate());sel('at','at',()=>setPlate());sel('grains','grains',regrain);sel('made','made');sel('outline','outline');sel('cell','cell');sel('from','from',()=>setFrom(S.from));
  $('shape').onchange=e=>{S.round=e.target.value==='round';$('at').querySelector('[value=corner]').disabled=S.round;S.at=S.round?'edge':'centre';$('at').value=S.at;setPlate(true);regrain();};
  $('kind').onchange=e=>{S.kind=e.target.value;$('k_stack').hidden=S.kind!=='stack';$('k_relief').hidden=S.kind==='stack';};
  $('glow').onchange=e=>S.glow=e.target.checked?1:0;
  $('freq').oninput=e=>{sweeping=false;$('sweep').setAttribute('aria-pressed',false);S.freq=2**+e.target.value;syncFreq();};$('freqv').onchange=e=>setFreq(+e.target.value);
  $('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('hear').onclick=()=>toneOn($('hear').getAttribute('aria-pressed')!=='true');
  $('sweep').onclick=()=>{sweeping=!sweeping;$('sweep').setAttribute('aria-pressed',sweeping);};
  document.querySelectorAll('[data-src]').forEach(b=>b.onclick=()=>setSrc(b.dataset.src));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
  $('file').onchange=e=>e.target.files[0]&&loadSong(e.target.files[0]);$('micgo').onclick=()=>listen('mic');$('pcgo').onclick=()=>listen('pc');
  for(const[k,lo,hi]of[['f1',20,16000],['f2',20,16000],['t1',0,1e5],['t2',0,1e5]]){$(k).value=S[k];$(k).onchange=e=>{S[k]=Math.min(hi,Math.max(lo,+e.target.value||0));e.target.value=S[k];};}
  $('scatter').onclick=regrain;$('build').onclick=build;$('save').onclick=save;
  const st=$('view');st.onpointerdown=e=>{st.setPointerCapture(e.pointerId);let x=e.clientX,y=e.clientY;st.onpointermove=m=>{const c=cams[S.view];c.yaw-=(m.clientX-x)*.007;c.pitch=Math.min(1.5707,Math.max(S.view==='body'?-1.2:.08,c.pitch+(m.clientY-y)*.007));x=m.clientX;y=m.clientY;};st.onpointerup=st.onpointercancel=()=>st.onpointermove=null;};
  st.onwheel=e=>{e.preventDefault();const c=cams[S.view];c.d=Math.min(6,Math.max(.25,c.d*Math.exp(e.deltaY*.001)));};st.ondblclick=()=>{const c=cams[S.view];c.yaw=0;c.pitch=c.pitch>1.5?.95:1.5707;};
  addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)loadSong(f);});
  addEventListener('keydown',e=>{if(/INPUT|SELECT|AUDIO|BUTTON/.test(e.target.tagName))return;if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1);});
}
function regrain(){if(building)return;gpu.setGrains(S.grains,S.size*MM,S.round);pushParams(1);}
(async()=>{try{
  const q=new URLSearchParams(location.search);if(q.get('grains'))S.grains=+q.get('grains');
  await gpu.init($('view'));gpu.onerror=m=>say(m,1);$('gpu').textContent=gpu.name;wire();if(q.get('grains'))S.grains=+q.get('grains');
  setPlate(true);regrain();S.freq=reson.reduce((a,b)=>Math.abs(b-1100)<Math.abs(a-1100)?b:a);syncFreq();setFrom('sweep');setView('plate');setSrc('tone');requestAnimationFrame(frame);window.ready=true;
}catch(e){console.error(e);say(e.message,1);$('fatal').textContent=e.message;$('fatal').hidden=false;}})();
