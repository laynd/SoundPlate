// Volume -> solid -> watertight mesh -> STL. Runs off the main thread.
let mesh=null;
// Marching-cubes table built from a per-face rule, so neighbouring cells always agree (no holes).
const C=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const Ed=[[0,1],[1,2],[3,2],[0,3],[4,5],[5,6],[7,6],[4,7],[0,4],[1,5],[2,6],[3,7]];
const Fc=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]; // seen from outside, counter-clockwise
const eid=(a,b)=>Ed.findIndex(e=>(e[0]===a&&e[1]===b)||(e[0]===b&&e[1]===a));
const edgeFaces=Ed.map(e=>Fc.map((f,i)=>f.includes(e[0])&&f.includes(e[1])&&i).filter(v=>v!==false));
const share=(a,b)=>edgeFaces[a].some(f=>edgeFaces[b].includes(f));
const TAB=[];
for(let c=0;c<256;c++){
  const next={};
  for(const f of Fc)for(let i=0;i<4;i++){
    const a=f[i],b=f[(i+1)&3];
    // leaving the solid on edge a->b: walk back to where this run of solid corners was entered
    if((c>>a&1)&&!(c>>b&1)){let j=i;while(c>>f[(j+3)&3]&1)j=(j+3)&3;next[eid(a,b)]=eid(f[(j+3)&3],f[j]);}
  }
  const tris=[];const seen=new Set();
  for(const s0 of Object.keys(next).map(Number)){
    if(seen.has(s0))continue;const loop=[];let e=s0;while(!seen.has(e)){seen.add(e);loop.push(e);e=next[e];}
    // triangulate, avoiding diagonals that lie on a cell face
    const best=(p)=>{if(p.length===3)return[0,[p]];let r=null;const n=p.length;
      for(let k=2;k<n;k++){const a=p[0],b=p[1],m=p[k];const L=p.slice(1,k+1),R=[p[0],...p.slice(k)];
        let cost=0,t=[[a,b,m]];if(L.length>2){if(share(b,m))cost++;const q=best(L);cost+=q[0];t=t.concat(q[1]);}
        if(R.length>2){if(share(a,m))cost++;const q=best(R);cost+=q[0];t=t.concat(q[1]);}
        if(!r||cost<r[0])r=[cost,t];}
      return r;};
    for(const t of best(loop)[1])tris.push(t[0],t[2],t[1]);
  }
  TAB.push(tris);
}
class Grow{constructor(T,n){this.T=T;this.a=new T(n);this.n=0;}
  need(k){if(this.n+k>this.a.length){const b=new this.T(Math.max(this.a.length*2,this.n+k));b.set(this.a);this.a=b;}}
  done(){return this.a.slice(0,this.n);}}
function march(v,X,Y,Z,cell){ // v>0 is solid; caller pads the outside with v<0
  const pos=new Grow(Float32Array,3e6),idx=new Grow(Uint32Array,6e6),XY=X*Y;
  let ids=[0,1].map(()=>[new Int32Array(XY),new Int32Array(XY)]),ez=new Int32Array(XY);
  const vert=(i,j,ax)=>{const a=v[i],b=v[j];let t=a/(a-b);t=t<.02?.02:t>.98?.98:t;const x=i%X,y=((i/X)|0)%Y,z=(i/XY)|0;
    pos.need(3);const p=pos.a,n=pos.n;p[n]=(x+(ax===0?t:0))*cell;p[n+1]=(y+(ax===1?t:0))*cell;p[n+2]=(z+(ax===2?t:0))*cell;pos.n+=3;return n/3;};
  const layer=(z,L)=>{for(let y=0;y<Y;y++)for(let x=0;x<X;x++){const k=y*X+x,i=z*XY+k,s=v[i]>0;
    if(x<X-1&&(v[i+1]>0)!==s)L[0][k]=vert(i,i+1,0);if(y<Y-1&&(v[i+X]>0)!==s)L[1][k]=vert(i,i+X,1);}};
  layer(0,ids[0]);const e=new Int32Array(12);
  for(let z=0;z<Z-1;z++){
    layer(z+1,ids[1]);const A=ids[0],B=ids[1];
    for(let k=0,i=z*XY;k<XY;k++,i++)if((v[i]>0)!==(v[i+XY]>0))ez[k]=vert(i,i+XY,2);
    for(let y=0;y<Y-1;y++)for(let x=0;x<X-1;x++){
      const k=y*X+x,i=z*XY+k,u=i+XY;
      const c=(v[i]>0?1:0)|(v[i+1]>0?2:0)|(v[i+1+X]>0?4:0)|(v[i+X]>0?8:0)|(v[u]>0?16:0)|(v[u+1]>0?32:0)|(v[u+1+X]>0?64:0)|(v[u+X]>0?128:0);
      if(c===0||c===255)continue;
      e[0]=A[0][k];e[1]=A[1][k+1];e[2]=A[0][k+X];e[3]=A[1][k];e[4]=B[0][k];e[5]=B[1][k+1];e[6]=B[0][k+X];e[7]=B[1][k];e[8]=ez[k];e[9]=ez[k+1];e[10]=ez[k+1+X];e[11]=ez[k+X];
      const T=TAB[c];idx.need(15);for(let q=0;q<T.length;q++)idx.a[idx.n++]=e[T[q]];
    }
    ids=[B,A];
  }
  return{pos:pos.done(),idx:idx.done()};
}
function finish(m){ // normals and volume
  const{pos,idx}=m,nor=new Float32Array(pos.length);let vol=0,zmin=Infinity;
  for(let i=2;i<pos.length;i+=3)if(pos[i]<zmin)zmin=pos[i];
  for(let t=0;t<idx.length;t+=3){const a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3;
    const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    vol+=(pos[a]*nx+pos[a+1]*ny+(pos[a+2]-zmin)*nz)/6;
    for(const q of[a,b,c]){nor[q]+=nx;nor[q+1]+=ny;nor[q+2]+=nz;}}
  for(let i=0;i<nor.length;i+=3){const l=Math.hypot(nor[i],nor[i+1],nor[i+2])||1;nor[i]/=l;nor[i+1]/=l;nor[i+2]/=l;}
  m.nor=nor;m.volume=vol/1000;return m;
}
function blurZ(v,XY,Z,sig){if(sig<.3)return v;const r=Math.ceil(sig*2.5),w=[];let s=0;for(let i=-r;i<=r;i++){w.push(Math.exp(-i*i/(2*sig*sig)));s+=w[i+r];}
  const o=new Float32Array(v.length);
  for(let z=0;z<Z;z++)for(let i=-r;i<=r;i++){const q=Math.min(Z-1,Math.max(0,z+i)),k=w[i+r]/s,a=z*XY,b=q*XY;for(let j=0;j<XY;j++)o[a+j]+=k*v[b+j];}
  return o;}
function blurXY(v,N,Z){const t=new Float32Array(N*N);for(let z=0;z<Z;z++){const o=z*N*N;
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const k=y*N+x;t[k]=(v[o+(x?k-1:k)]+2*v[o+k]+v[o+(x<N-1?k+1:k)])/4;}
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const k=y*N+x;v[o+k]=(t[y?k-N:k]+2*t[k]+t[y<N-1?k+N:k])/4;}}}
function inside(o,x,y,z,N,Z){const u=(x+.5)/N*2-1,w=(y+.5)/N*2-1;let R=1;
  if(o.outline==='square')return 1;
  if(o.outline==='dome'){const h=z/Z;R=Math.sqrt(Math.max(0,1-h*h*.96));}
  return Math.max(-1,Math.min(1,(R-Math.hypot(u,w))*N/2));}
function sculpture(o){
  let{vol,N,Z,cell}=o;const sand=o.sand;
  if(o.half){const n=N/2,z2=Z>>1,d=new Float32Array(n*n*z2);for(let z=0;z<z2*2;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++)d[(z>>1)*n*n+(y>>1)*n+(x>>1)]+=vol[z*N*N+y*N+x]/8;vol=d;N=n;Z=z2;cell*=2;}
  if(sand)blurXY(vol,N,Z);
  const XY=N*N,f=new Float32Array(XY*Z),keep=o.fill;
  // each layer: the chosen share of its area becomes solid (most sand, or least vibration)
  for(let z=0;z<Z;z++){const s=[];const a=z*XY;
    for(let y=0;y<N;y+=2)for(let x=(z&1);x<N;x+=2){const u=(x+.5)/N*2-1,w=(y+.5)/N*2-1;if(o.round&&u*u+w*w>1)continue;s.push(vol[a+y*N+x]);}
    s.sort((p,q)=>p-q);const q=s[Math.floor((sand?1-keep:keep)*(s.length-1))]||1e-9;
    for(let j=0;j<XY;j++){let t=sand?(vol[a+j]-q)/q:(q-vol[a+j])/q;f[a+j]=t>1?1:t<-1?-1:t;}}
  postMessage({progress:'Smoothing between layers'});
  let g=blurZ(f,XY,Z,o.smooth/cell);
  // the vertical blur changes how much is solid, so set the share again per layer
  for(let z=0;z<Z;z++){const s=[],a=z*XY;for(let y=0;y<N;y+=2)for(let x=(z&1);x<N;x+=2){const u=(x+.5)/N*2-1,w=(y+.5)/N*2-1;if(o.round&&u*u+w*w>1)continue;s.push(g[a+y*N+x]);}
    s.sort((p,q)=>p-q);const q=s[Math.floor((1-keep)*(s.length-1))];for(let j=0;j<XY;j++)g[a+j]-=q;}
  // stack onto a base plate, trim to outline
  const B=Math.round(o.base/cell),X=N+2,Zt=Z+B+2,XX=X*X,v=new Float32Array(XX*Zt).fill(-1);
  for(let z=0;z<Z+B;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){let t=z<B?1:g[(z-B)*XY+y*N+x];const m=inside(o,x,y,z<B?0:z-B,N,Z);if(m<t)t=m;v[(z+1)*XX+(y+1)*X+x+1]=t===0?-1e-6:t;}
  g=null;
  postMessage({progress:'Building the surface'});
  const m=finish(march(v,X,X,Zt,cell));
  m.info={};
  return m;
}
function relief(o){ // one pattern raised on a tile
  const{h,N,size,round}=o,K=N+1,pos=new Float32Array((K*K+1+4*N)*3),idx=[];
  const map=(i,j)=>{let u=i/N*2-1,w=j/N*2-1;if(round){const a=u*Math.sqrt(1-w*w/2),b=w*Math.sqrt(1-u*u/2);u=a;w=b;}return[u,w];};
  const at=(u,w)=>{const x=Math.min(N-1.001,Math.max(0,(u+1)/2*N-.5)),y=Math.min(N-1.001,Math.max(0,(w+1)/2*N-.5)),a=x|0,b=y|0,p=x-a,q=y-b;
    return(h[b*N+a]*(1-p)+h[b*N+a+1]*p)*(1-q)+(h[(b+1)*N+a]*(1-p)+h[(b+1)*N+a+1]*p)*q;};
  let p=0;for(let j=0;j<K;j++)for(let i=0;i<K;i++){const[u,w]=map(i,j);pos[p++]=(u+1)/2*size;pos[p++]=(w+1)/2*size;pos[p++]=o.base+o.height*at(u,w);}
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*K+i;if((i<N/2)===(j<N/2))idx.push(a,a+1,a+K,a+1,a+K+1,a+K);else idx.push(a,a+1,a+K+1,a,a+K+1,a+K);}
  const rim=[];for(let i=0;i<N;i++)rim.push(i);for(let j=0;j<N;j++)rim.push(j*K+N);for(let i=N;i>0;i--)rim.push(N*K+i);for(let j=N;j>0;j--)rim.push(j*K);
  const b0=K*K,n=rim.length,cen=b0+n;rim.forEach((r,i)=>{pos[(b0+i)*3]=pos[r*3];pos[(b0+i)*3+1]=pos[r*3+1];});pos[cen*3]=pos[cen*3+1]=size/2;
  for(let i=0;i<n;i++){const j=(i+1)%n;idx.push(rim[i],b0+i,b0+j,rim[i],b0+j,rim[j],cen,b0+j,b0+i);}
  const m=finish({pos,idx:new Uint32Array(idx)});m.info={};return m;
}
function stl(m){const n=m.idx.length/3,b=new ArrayBuffer(84+50*n),d=new DataView(b);const t='Sound pattern body, millimetres';for(let i=0;i<t.length;i++)d.setUint8(i,t.charCodeAt(i));d.setUint32(80,n,true);let o=84;
  const p=m.pos;for(let k=0;k<m.idx.length;k+=3){const a=m.idx[k]*3,q=m.idx[k+1]*3,c=m.idx[k+2]*3;
    const ux=p[q]-p[a],uy=p[q+1]-p[a+1],uz=p[q+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;
    d.setFloat32(o,nx/l,true);d.setFloat32(o+4,ny/l,true);d.setFloat32(o+8,nz/l,true);o+=12;
    for(const s of[a,q,c]){d.setFloat32(o,p[s],true);d.setFloat32(o+4,p[s+1],true);d.setFloat32(o+8,p[s+2],true);o+=12;}o+=2;}
  return b;}
onmessage=e=>{const o=e.data;try{
  if(o.cmd==='stl'){const b=stl(mesh);postMessage({stl:b},[b]);return;}
  mesh=o.cmd==='relief'?relief(o):sculpture(o);
  postMessage({mesh:{pos:mesh.pos,nor:mesh.nor,idx:mesh.idx,volume:mesh.volume,info:mesh.info}});
}catch(err){postMessage({error:String(err&&err.message||err)});}};
