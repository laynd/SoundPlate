const F=256,H=512,F2=F*F,H2=H*H,MAXA=64;
const COMMON=`
struct P{size:f32,drive:f32,round:f32,hUnit:f32,dt:f32,grain:f32,n:f32,glow:f32};
struct V{vp:mat4x4f,right:vec4f,up:vec4f,eye:vec4f};
`;
const WG={
field:COMMON+`
struct A{idx:vec4u,re:vec4f,im:vec4f};
@group(0) @binding(0) var<storage,read> modes:array<f32>;
@group(0) @binding(1) var<storage,read> act:array<A,${MAXA}>;
@group(0) @binding(2) var<storage,read_write> field:array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){
 let c=g.x+g.y*${F}u; var re=vec4f(0); var im=vec4f(0);
 for(var i=0u;i<act[0].idx.y;i++){let v=modes[act[i].idx.x*${F2}u+c];re+=act[i].re*v;im+=act[i].im*v;}
 field[c]=sqrt(dot(re,re)+dot(im,im));}`,
step:COMMON+`
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read_write> pos:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> vel:array<vec4f>;
@group(0) @binding(3) var<storage,read> field:array<f32>;
@group(0) @binding(4) var<storage,read> hgt:array<f32>;
fn rnd(s:ptr<function,u32>)->f32{*s=*s*747796405u+2891336453u;let w=((*s>>((*s>>28u)+4u))^*s)*277803737u;return f32(((w>>22u)^w)>>8u)/16777216.0;}
fn amp(q:vec2f)->f32{let u=clamp(q/p.size+.5,vec2f(0),vec2f(1))*${F}.0-.5;let c=clamp(u,vec2f(0),vec2f(${F-1}.0));let i=min(vec2u(c),vec2u(${F-2}u));let f=c-vec2f(i);let k=i.x+i.y*${F}u;
 return mix(mix(field[k],field[k+1u],f.x),mix(field[k+${F}u],field[k+${F+1}u],f.x),f.y);}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){
 let i=g.x+g.y*16384u; if(i>=u32(p.n)){return;}
 var x=pos[i]; var v=vel[i]; var s=bitcast<u32>(v.w)+i*2654435769u+(bitcast<u32>(x.x)^(bitcast<u32>(x.y)<<7u));
 if(x.z>0.0||v.z>0.0){v.z-=9810.0*p.dt;x+=vec4f(v.xyz*p.dt,0);}
 if(x.z<=0.0){
  x.z=0.0; let a=min(amp(x.xy)*p.drive,3.0);
  let u=clamp(vec2i((x.xy/p.size+.5)*${H}.0),vec2i(1),vec2i(${H-2}));let k=u32(u.x+u.y*${H});
  let gr=vec2f(hgt[k+1u]-hgt[k-1u],hgt[k+${H}u]-hgt[k-${H}u])*(${H/2}.0/p.size); let sl=length(gr);
  v=vec4f(0);
  if(sl>.6){x=vec4f(x.xy-gr/sl*rnd(&s)*.25,x.zw);}          // piles steeper than sand can hold slide down
  if(a>.04){                                               // plate throws the grain up here
   let th=rnd(&s)*6.2831853;let up=150.0*a*(.4+.9*rnd(&s));
   v=vec4f(cos(th),sin(th),0,0)*up*.55*sqrt(rnd(&s)); v.z=up;}
 }
 let h=p.size*.5*.998;
 if(p.round>.5){let r=length(x.xy);if(r>h){x=vec4f(x.xy*(2.0*h-r)/r,x.zw);v=vec4f(-v.xy*.5,v.zw);}}
 else{let q=clamp(x.xy,vec2f(-h),vec2f(h));if(any(q!=x.xy)){x=vec4f(2.0*q-x.xy,x.zw);v=vec4f(-v.xy*.5,v.zw);}}
 v.w=bitcast<f32>((s&0x3fffffffu)|0x20000000u); pos[i]=x; vel[i]=v;}`,
count:COMMON+`
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read> pos:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> cnt:array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){
 let i=g.x+g.y*16384u; if(i>=u32(p.n)){return;}
 let u=clamp(vec2i((pos[i].xy/p.size+.5)*${H}.0),vec2i(0),vec2i(${H-1}));atomicAdd(&cnt[u.x+u.y*${H}],1u);}`,
blur:COMMON+`
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read> cnt:array<u32>;
@group(0) @binding(2) var<storage,read_write> hgt:array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){
 var s=0.0;var w=0.0;
 for(var j=-2;j<=2;j++){for(var i=-2;i<=2;i++){let q=vec2i(g.xy)+vec2i(i,j);if(any(q<vec2i(0))||any(q>=vec2i(${H}))){continue;}
  let k=exp(-f32(i*i+j*j)/2.6);s+=k*f32(cnt[q.x+q.y*${H}]);w+=k;}}
 hgt[g.x+g.y*${H}u]=s/w*p.hUnit;}`,
down:COMMON+`
@group(0) @binding(0) var<storage,read> hgt:array<f32>;
@group(0) @binding(1) var<storage,read_write> o:array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){let k=g.x*2u+g.y*2u*${H}u;
 o[g.x+g.y*${F}u]=.25*(hgt[k]+hgt[k+1u]+hgt[k+${H}u]+hgt[k+${H+1}u]);}`,
grains:COMMON+`
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<uniform> c:V;
@group(0) @binding(2) var<storage,read> pos:array<vec4f>;
@group(0) @binding(3) var<storage,read> hgt:array<f32>;
struct O{@builtin(position) q:vec4f,@location(0) col:vec3f};
@vertex fn vs(@builtin(vertex_index) vi:u32,@builtin(instance_index) i:u32)->O{
 var k=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));
 let x=pos[i];let r=x.w;let u=clamp(vec2i((x.xy/p.size+.5)*${H}.0),vec2i(1),vec2i(${H-2}));let j=u32(u.x+u.y*${H});
 let hh=hgt[j];let gr=vec2f(hgt[j+1u]-hgt[j-1u],hgt[j+${H}u]-hgt[j-${H}u])*(${H/2}.0/p.size);
 let w=vec3f(x.xy,x.z+hh*r+.03)+(c.right.xyz*k[vi].x+c.up.xyz*k[vi].y)*p.grain;
 let n=normalize(vec3f(-gr*1.4,1));let l=.38+.75*max(0.0,dot(n,normalize(vec3f(-.5,.55,.65))));
 let t=fract(r*57.31);var o:O;o.q=c.vp*vec4f(w,1);
 o.col=mix(vec3f(.80,.62,.40),vec3f(1.0,.90,.70),t)*l;return o;}
@fragment fn fs(i:O)->@location(0) vec4f{return vec4f(i.col,1);}`,
plate:COMMON+`
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<uniform> c:V;
@group(0) @binding(2) var<storage,read> field:array<f32>;
struct O{@builtin(position) q:vec4f,@location(0) u:vec2f,@location(1) s:f32};
@vertex fn vs(@builtin(vertex_index) vi:u32,@builtin(instance_index) i:u32)->O{
 var k=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));
 var o:O;o.u=k[vi];let h=p.size*.5;var w=vec3f(o.u*h,0);o.s=0.0;
 if(i>0u){let a=f32(i-1u)*1.5707963;let d=vec2f(cos(a),sin(a));let t=vec2f(-d.y,d.x);w=vec3f(d*h+t*h*k[vi].x,-1.0+k[vi].y);o.s=1.0;if(p.round>.5){w=vec3f(0);}}
 o.q=c.vp*vec4f(w,1);return o;}
@fragment fn fs(i:O)->@location(0) vec4f{
 if(i.s>.5){return vec4f(.13,.145,.16,1);}
 let r=length(i.u);if(p.round>.5&&r>1.0){discard;}
 let q=min(vec2u((i.u*.5+.5)*${F}.0),vec2u(${F-1}u));let a=clamp(field[q.x+q.y*${F}u]*p.drive*.4,0.0,1.0);
 let b=vec3f(.075,.085,.098)+.012*(i.u.y-i.u.x);
 return vec4f(mix(b,vec3f(.10,.30,.36),a*p.glow),1);}`,
body:COMMON+`
@group(0) @binding(0) var<uniform> c:V;
struct O{@builtin(position) q:vec4f,@location(0) n:vec3f,@location(1) w:vec3f};
@vertex fn vs(@location(0) x:vec3f,@location(1) n:vec3f)->O{var o:O;o.q=c.vp*vec4f(x,1);o.n=n;o.w=x;return o;}
@fragment fn fs(i:O)->@location(0) vec4f{let n=normalize(i.n);let e=normalize(c.eye.xyz-i.w);
 let l=.22+.62*max(0.0,dot(n,normalize(vec3f(-.5,-.6,.75))))+.22*max(0.0,dot(n,normalize(vec3f(.8,.2,.2))))+.16*max(0.0,dot(n,e));
 return vec4f(vec3f(.93,.80,.62)*l,1);}`
};
class Gpu{
 async init(canvas){
  if(!navigator.gpu)throw Error('This browser has no WebGPU. Open this file in a current version of Chrome or Edge.');
  const ad=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(!ad)throw Error('No graphics card is available to the browser. Turn on hardware acceleration in the browser settings.');
  const L=ad.limits;this.dev=await ad.requestDevice({requiredLimits:{maxStorageBufferBindingSize:Math.min(L.maxStorageBufferBindingSize,1<<28),maxBufferSize:Math.min(L.maxBufferSize,1<<30)}});
  const d=this.dev;this.name=[ad.info.vendor,ad.info.architecture].filter(Boolean).join(' ');
  d.addEventListener('uncapturederror',e=>{console.error(e.error.message);this.onerror&&this.onerror(e.error.message);});d.lost.then(i=>this.onerror&&this.onerror('The graphics card stopped responding: '+i.message));
  this.canvas=canvas;this.ctx=canvas.getContext('webgpu');this.fmt=navigator.gpu.getPreferredCanvasFormat();this.ctx.configure({device:d,format:this.fmt,alphaMode:'opaque'});
  const S=GPUBufferUsage,buf=(n,u)=>d.createBuffer({size:n,usage:u|S.COPY_DST|S.COPY_SRC});this.buf=buf;
  this.P=buf(32,S.UNIFORM);this.V=buf(112,S.UNIFORM);this.act=buf(MAXA*48,S.STORAGE);this.field=buf(F2*4,S.STORAGE);this.cnt=buf(H2*4,S.STORAGE);this.hgt=buf(H2*4,S.STORAGE);this.dwn=buf(F2*4,S.STORAGE);
  const cp=c=>d.createComputePipeline({layout:'auto',compute:{module:d.createShaderModule({code:c}),entryPoint:'main'}});
  this.pl={};for(const k of['field','step','count','blur','down'])this.pl[k]=cp(WG[k]);
  const rp=(c,vb)=>{const m=d.createShaderModule({code:c});return d.createRenderPipeline({layout:'auto',vertex:{module:m,entryPoint:'vs',buffers:vb||[]},fragment:{module:m,entryPoint:'fs',targets:[{format:this.fmt}]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'},multisample:{count:4}});};
  this.pl.grains=rp(WG.grains);this.pl.plate=rp(WG.plate);this.pl.body=rp(WG.body,[0,1].map(i=>({arrayStride:12,attributes:[{shaderLocation:i,offset:0,format:'float32x3'}]})));
 }
 bg(p,...b){return this.dev.createBindGroup({layout:this.pl[p].getBindGroupLayout(0),entries:b.map((x,i)=>({binding:i,resource:{buffer:x}}))});}
 setModes(arr){this.modes&&this.modes.destroy();this.modes=this.buf(arr.byteLength,GPUBufferUsage.STORAGE);this.dev.queue.writeBuffer(this.modes,0,arr);this.b_field=this.bg('field',this.modes,this.act,this.field);}
 setGrains(n,size,round){
  this.n=n;for(const k of['pos','vel'])this[k]&&this[k].destroy();this.pos=this.buf(n*16,GPUBufferUsage.STORAGE);this.vel=this.buf(n*16,GPUBufferUsage.STORAGE);
  const ch=1<<19;for(let o=0;o<n;o+=ch){const m=Math.min(ch,n-o),a=new Float32Array(m*4),b=new Float32Array(m*4),bu=new Uint32Array(b.buffer);
   for(let i=0;i<m;i++){let x,y;do{x=Math.random()-.5;y=Math.random()-.5;}while(round&&x*x+y*y>.249);a[i*4]=x*size;a[i*4+1]=y*size;a[i*4+3]=Math.random();bu[i*4+3]=(Math.random()*0x3fffffff)|0x20000000;}
   this.dev.queue.writeBuffer(this.pos,o*16,a);this.dev.queue.writeBuffer(this.vel,o*16,b);}
  this.b_step=this.bg('step',this.P,this.pos,this.vel,this.field,this.hgt);this.b_count=this.bg('count',this.P,this.pos,this.cnt);this.b_blur=this.bg('blur',this.P,this.cnt,this.hgt);
  this.b_down=this.bg('down',this.hgt,this.dwn);this.b_grains=this.bg('grains',this.P,this.V,this.pos,this.hgt);this.b_plate=this.bg('plate',this.P,this.V,this.field);this.b_body=this.bg('body',this.V);
 }
 params(o){const cellA=(o.size/H)**2,area=o.size**2*(o.round?Math.PI/4:1);
  this.dev.queue.writeBuffer(this.P,0,new Float32Array([o.size,o.drive,o.round?1:0,.09*area/this.n/cellA,1/240,.5*Math.min(.5,.1*Math.sqrt(1e6/this.n)*Math.sqrt(area/10323)),this.n,o.glow]));}
 setAct(list){const b=new ArrayBuffer(MAXA*48),u=new Uint32Array(b),f=new Float32Array(b);list.slice(0,MAXA).forEach((a,i)=>{u[i*12]=a.m;f.set(a.re,i*12+4);f.set(a.im,i*12+8);});u[1]=Math.min(MAXA,list.length);this.dev.queue.writeBuffer(this.act,0,b);}
 sim(enc,steps){
  let c=enc.beginComputePass();const run=(k,x,y)=>{c.setPipeline(this.pl[k]);c.setBindGroup(0,this['b_'+k]);c.dispatchWorkgroups(x,y);};
  const g=Math.ceil(Math.min(this.n,16384)/64),gy=Math.ceil(this.n/16384);
  run('field',F/64,F);
  for(let s=0;s<steps;s+=4){for(let i=s;i<Math.min(steps,s+4);i++)run('step',g,gy);c.end();enc.clearBuffer(this.cnt);c=enc.beginComputePass();run('count',g,gy);run('blur',H/64,H);}
  c.end();}
 onlyField(enc){const c=enc.beginComputePass();c.setPipeline(this.pl.field);c.setBindGroup(0,this.b_field);c.dispatchWorkgroups(F/64,F);c.end();}
 down(enc){const c=enc.beginComputePass();c.setPipeline(this.pl.down);c.setBindGroup(0,this.b_down);c.dispatchWorkgroups(F/64,F);c.end();}
 async read(b,n){const r=this.dev.createBuffer({size:n,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});const e=this.dev.createCommandEncoder();e.copyBufferToBuffer(b,0,r,0,n);this.dev.queue.submit([e.finish()]);await r.mapAsync(GPUMapMode.READ);const a=new Float32Array(r.getMappedRange().slice(0));r.destroy();return a;}
 setMesh(m){for(const k of['mp','mn','mi'])this[k]&&this[k].destroy();const S=GPUBufferUsage;const mk=(a,u)=>{const b=this.buf(a.byteLength,u);this.dev.queue.writeBuffer(b,0,a);return b;};
  this.mp=mk(m.pos,S.VERTEX);this.mn=mk(m.nor,S.VERTEX);this.mi=mk(m.idx,S.INDEX);this.mc=m.idx.length;}
 draw(enc,cam,body){
  const W=this.canvas.width,Hh=this.canvas.height;if(!this.dep||this.dep.width!==W||this.dep.height!==Hh){this.dep&&this.dep.destroy();this.ms&&this.ms.destroy();const t=f=>this.dev.createTexture({size:[W,Hh],format:f,sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT});this.dep=t('depth32float');this.ms=t(this.fmt);}
  this.dev.queue.writeBuffer(this.V,0,cam);
  const p=enc.beginRenderPass({colorAttachments:[{view:this.ms.createView(),resolveTarget:this.ctx.getCurrentTexture().createView(),clearValue:{r:.035,g:.04,b:.047,a:1},loadOp:'clear',storeOp:'discard'}],depthStencilAttachment:{view:this.dep.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
  if(body&&this.mc){p.setPipeline(this.pl.body);p.setBindGroup(0,this.b_body);p.setVertexBuffer(0,this.mp);p.setVertexBuffer(1,this.mn);p.setIndexBuffer(this.mi,'uint32');p.drawIndexed(this.mc);}
  else{p.setPipeline(this.pl.plate);p.setBindGroup(0,this.b_plate);p.draw(6,5);p.setPipeline(this.pl.grains);p.setBindGroup(0,this.b_grains);p.draw(6,this.n);}
  p.end();}
}
