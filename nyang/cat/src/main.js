import * as T from "three";
import {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";
// one source, two hosts: the demo page carries its data inline, the transfer app (APP) fetches it and has no controls
const APP=!document.getElementById("d"),none=document.createElement("i"),$=i=>document.getElementById(i)||none;
const D=APP?await(await fetch("/cat.json")).json():JSON.parse($("d").textContent);
// phones widen innerWidth when anything overflows, so measure the page itself
const vw=()=>document.body.clientWidth, vh=()=>document.body.clientHeight;
const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
const n=D.n,P=Float32Array.from(new Int16Array(bin(D.p)),x=>x/30000),P0=Float32Array.from(new Int16Array(bin(D.p0)),x=>x/30000),
 Nn=Float32Array.from(new Int8Array(bin(D.nn)),x=>x/127),F=Float32Array.from(new Int8Array(bin(D.f)),x=>x/127),
 L=Float32Array.from(new Uint8Array(bin(D.L)),x=>x/2000),TW=Float32Array.from(new Uint8Array(bin(D.tw)),x=>x/255),
 VC=new Uint8Array(bin(D.C)),MX=new Uint8Array(bin(D.mx)),MZ=new Uint8Array(bin(D.mz)),BI=new Uint8Array(bin(D.bi)),BW=Float32Array.from(new Uint8Array(bin(D.bw)),x=>x/255),I=new Uint16Array(bin(D.idx)),UV=Float32Array.from(new Uint16Array(bin(D.uv)),x=>x/65535);
const img=new Image(); img.src="data:image/jpeg;base64,"+D.img; await img.decode();
const cv=document.createElement("canvas"); cv.width=cv.height=1024; const cx=cv.getContext("2d",{willReadFrequently:true}); cx.drawImage(img,0,0,1024,1024);
const PX=cx.getImageData(0,0,1024,1024).data;
let seed=7; const R=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};

const ren=new T.WebGLRenderer({antialias:true,alpha:true}); ren.setPixelRatio(Math.min(devicePixelRatio,2)); document.body.prepend(ren.domElement);
const S=new T.Scene(), cam=new T.PerspectiveCamera(28,1,.1,20); cam.up.set(0,0,1); 
const ctl=new OrbitControls(cam,ren.domElement); ctl.enableDamping=true; ctl.enablePan=false; ctl.minDistance=.9; ctl.maxDistance=7; ctl.target.set(.06,-.08,-.03);
const view=(a,d,h=.22)=>cam.position.set(ctl.target.x+Math.sin(a)*d,ctl.target.y-Math.cos(a)*d,ctl.target.z+h*d); view(1.23,3.0,.15);
const cat=new T.Group(); S.add(cat);

// guide springs: a coarse set of points on the skin; every strand follows its 3 nearest
const G=700,gp=new Float32Array(G*3),gl=new Float32Array(G),gbi=new Uint8Array(G*4),gbw=new Float32Array(G*4),gc=new Float32Array(G*3),go=new Float32Array(G*3),gv=new Float32Array(G*3),prev=new Float32Array(G*3),pv=new Float32Array(G*3);
{const dist=new Float32Array(n).fill(9);let c=0;for(let g=0;g<G;g++){gp.set(P.subarray(c*3,c*3+3),g*3);gl[g]=L[c];for(let k=0;k<4;k++){gbi[g*4+k]=BI[c*4+k];gbw[g*4+k]=BW[c*4+k]}let b=0,bi=0;
 for(let i=0;i<n;i++){const x=P[i*3]-P[c*3],y=P[i*3+1]-P[c*3+1],z=P[i*3+2]-P[c*3+2],d=x*x+y*y+z*z;if(d<dist[i])dist[i]=d;if(dist[i]>b){b=dist[i];bi=i}}c=bi}}
const gt=new Float32Array(G*4),gtex=new T.DataTexture(gt,G,1,T.RGBAFormat,T.FloatType); gtex.needsUpdate=true;
const cell=.08,grid=new Map(),key=(x,y,z)=>((x+20)*64+(y+20))*64+z+20;
for(let g=0;g<G;g++){const k=key(...[0,1,2].map(a=>Math.floor(gp[g*3+a]/cell)));grid.has(k)?grid.get(k).push(g):grid.set(k,[g])}
const near=new Float32Array(n*3),nw=new Float32Array(n*3);
for(let i=0;i<n;i++){const c=[0,1,2].map(a=>Math.floor(P[i*3+a]/cell));let b=[[9,0],[9,0],[9,0]];
 for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)for(const g of grid.get(key(c[0]+x,c[1]+y,c[2]+z))||[]){
  const d=Math.hypot(P[i*3]-gp[g*3],P[i*3+1]-gp[g*3+1],P[i*3+2]-gp[g*3+2]);if(d<b[2][0]){b[2]=[d,g];b.sort((p,q)=>p[0]-q[0])}}
 let s=0;for(let k=0;k<3;k++){near[i*3+k]=b[k][1];nw[i*3+k]=1/(b[k][0]+.01)**2;s+=nw[i*3+k]}for(let k=0;k<3;k++)nw[i*3+k]/=s}

const U={uG:{value:gtex},uT:{value:0},uB:{value:Array.from({length:D.J.length},()=>new T.Matrix4())},uSq:{value:0},uLen:{value:1},uSoft:{value:1},uC:{value:cv?new T.Texture(img):0},uW:{value:.0017},uSun:{value:new T.Vector3(.55,-.45,.75).normalize()},uEye:{value:new T.Vector3()}};
U.uC.value.colorSpace=T.SRGBColorSpace; U.uC.value.anisotropy=8; U.uC.value.needsUpdate=true;
const common=`uniform float uT,uSq;uniform mat4 uB[${D.J.length}];
mat4 bone(vec4 i,vec4 w){return uB[int(i.x+.5)]*w.x+uB[int(i.y+.5)]*w.y+uB[int(i.z+.5)]*w.z+uB[int(i.w+.5)]*w.w;}
vec3 warp(vec3 p){float br=sin(uT*1.9)*.006*smoothstep(-.25,-.05,p.z);p.xy*=1.+br;return p;}
vec3 sqz(vec3 p){float h=p.z+.39;p.z=h*(1.-uSq)-.39;p.xy*=1.+uSq*.5;return p;}`;
const light=`vec3 lit(vec3 c,vec3 N,vec3 sun){float d=dot(N,sun)*.5+.5;vec3 l=mix(vec3(.56,.57,.72),vec3(1.42,1.29,1.13),d*d)+.10*max(N.z,0.);return c*l;}`;
// skin
const g0=new T.BufferGeometry(),m=I.length;{const p=new Float32Array(m*3),q=new Float32Array(m*3),N=new Float32Array(m*3),w=new Float32Array(m),l=new Float32Array(m),si=new Float32Array(m*4),sw=new Float32Array(m*4);
for(let i=0;i<m;i++){const v=I[i];for(let a=0;a<3;a++){p[i*3+a]=P[v*3+a]-Nn[v*3+a]*Math.min(.007,L[v]*.18);q[i*3+a]=P0[v*3+a];N[i*3+a]=Nn[v*3+a]}w[i]=MZ[v]/255;l[i]=L[v];for(let k=0;k<4;k++){si[i*4+k]=BI[v*4+k];sw[i*4+k]=BW[v*4+k]}}
g0.setAttribute('bi',new T.BufferAttribute(si,4));g0.setAttribute('bw',new T.BufferAttribute(sw,4));
g0.setAttribute("position",new T.BufferAttribute(p,3));g0.setAttribute("p0",new T.BufferAttribute(q,3));g0.setAttribute("normal",new T.BufferAttribute(N,3));g0.setAttribute("uv",new T.BufferAttribute(UV,2));g0.setAttribute("w",new T.BufferAttribute(w,1));g0.setAttribute("l",new T.BufferAttribute(l,1))}
const skin=new T.Mesh(g0,new T.ShaderMaterial({uniforms:{...U,uOld:{value:0}},vertexShader:common+`attribute float w,l;attribute vec3 p0;attribute vec4 bi,bw;varying float mz;uniform float uOld;varying vec2 u;varying vec3 N;varying float a;void main(){u=uv;a=mix(1.-.30*smoothstep(.004,.03,l),1.,uOld);mz=w;mat4 M=bone(bi,bw);N=normalize(mat3(modelMatrix)*mat3(M)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(sqz((M*vec4(warp(mix(position,p0,uOld)),1.)).xyz),1.);}`,
fragmentShader:`uniform sampler2D uC;uniform vec3 uSun;varying float mz;varying vec2 u;varying vec3 N;varying float a;`+light+`void main(){vec3 c=mix(texture2D(uC,u).rgb,vec3(.80,.72,.65),min(1.,mz*1.5));gl_FragColor=vec4(lit(c*a,normalize(N),uSun),1.);
#include <colorspace_fragment>
}`})); skin.frustumCulled=false; cat.add(skin);
// eyeballs
const gaze=new T.Vector2(),gz=new T.Vector2(),eyes=D.eyes.map(([c,a])=>{const ax=new T.Vector3(...a),R0=.0365,g=new T.SphereGeometry(R0,48,36),o=new T.Vector3(...c).addScaledVector(ax,-.0245);g.translate(o.x,o.y,o.z);
 const rt=new T.Vector3(0,0,1).cross(ax).normalize(),up=ax.clone().cross(rt);const e=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...U,o:{value:o},ax:{value:ax},rt:{value:rt},up:{value:up},gz:{value:gz}},
 vertexShader:common+`uniform vec3 o;varying vec3 n,vn;void main(){n=normalize(position-o);vn=normalize(normalMatrix*mat3(uB[2])*n);gl_Position=projectionMatrix*modelViewMatrix*vec4(sqz((uB[2]*vec4(warp(position),1.)).xyz),1.);}`,
 fragmentShader:`uniform vec3 ax,rt,up;uniform vec2 gz;varying vec3 n,vn;
 float spot(vec3 a,vec3 d,float r){return 1.-smoothstep(r*.72,r,distance(a,normalize(d)));}
 void main(){vec3 N=normalize(n);vec2 q=vec2(dot(N,rt),dot(N,up));float z=dot(N,ax),rim=length(q);vec2 e=q-gz;float d=length(e),an=atan(e.y,e.x);
 float fib=.5+.5*sin(an*46.+sin(an*17.)*2.)*sin(an*23.+1.);
 vec3 c=mix(vec3(.006,.055,.20),vec3(.045,.38,.74),smoothstep(.45,-.55,e.y));c*=.86+.26*fib*smoothstep(.3,.6,d);
 c=mix(c,vec3(.004,.018,.06),smoothstep(.64,.80,d));
 c=mix(vec3(.003,.006,.018),c,smoothstep(.36,.60,length(e*vec2(1.05,.95))));
 c*=mix(1.,.25,smoothstep(.12,.70,q.y));
 c=mix(c,vec3(.022,.015,.013),max(smoothstep(.72,.80,rim),step(z,0.)));
 vec3 V=normalize(vn);float k=1.-smoothstep(.68,.76,rim);
 c=mix(c,vec3(1.),k*spot(V,vec3(-.22,.33,.90),.19));c=mix(c,vec3(.92,.97,1.),k*.8*spot(V,vec3(.25,.27,.92),.13));
 c+=k*vec3(.10,.22,.32)*pow(max(0.,1.-V.z),2.5);gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`}));e.frustumCulled=false;cat.add(e);return e});
addEventListener("pointermove",e=>gaze.set(Math.max(-1,Math.min(1,(e.clientX/vw()-.4)*1.6)),Math.max(-1,Math.min(1,(.42-e.clientY/vh())*1.6))));
document.addEventListener("pointerleave",()=>gaze.set(0,0));
// strands
const MAX=+(new URLSearchParams(location.search).get("n")||(/Android|iPhone/i.test(navigator.userAgent)?90000:330000)),SEG=4;
const sg=new T.InstancedBufferGeometry();{const v=[],ix=[];for(let s=0;s<=SEG;s++){v.push(-1,s/SEG,0,1,s/SEG,0);if(s<SEG){const k=s*2;ix.push(k,k+1,k+2,k+1,k+3,k+2)}}sg.setAttribute("position",new T.Float32BufferAttribute(v,3));sg.setIndex(ix)}
const lin=x=>{x/=255;return x<.04045?x/12.92:((x+.055)/1.055)**2.4};
{const nt=m/3,cum=new Float64Array(nt);let s=0;for(let f=0;f<nt;f++){const[a,b,c]=[I[f*3]*3,I[f*3+1]*3,I[f*3+2]*3];const x1=P[b]-P[a],y1=P[b+1]-P[a+1],z1=P[b+2]-P[a+2],x2=P[c]-P[a],y2=P[c+1]-P[a+1],z2=P[c+2]-P[a+2];
 const A=Math.hypot(y1*z2-z1*y2,z1*x2-x1*z2,x1*y2-y1*x2),l=(L[a/3]+L[b/3]+L[c/3])/3;s+=l<.002?0:A/(l+.012);cum[f]=s}
const A={r:3,nn:3,f:3,c:3,gi:3,gw:3,x:4,bi:4,bw:4},B={};for(const k in A)B[k]=new Float32Array(MAX*A[k]);
// clump centres hashed in 3D
const h3=(x,y,z,k)=>{const q=Math.sin(x*127.1+y*311.7+z*74.7+k*53.3)*43758.5453;return q-Math.floor(q)};
for(let i=0;i<MAX;i++){const q=R()*s;let lo=0,hi=nt-1;while(lo<hi){const M=lo+hi>>1;cum[M]<q?lo=M+1:hi=M}
 let u=R(),v=R();if(u+v>1){u=1-u;v=1-v}const W=[1-u-v,u,v],id=[I[lo*3],I[lo*3+1],I[lo*3+2]];let l=0,w=0,tu=0,tv=0;const bs=new Map();
 for(let k=0;k<3;k++){const j=id[k];for(let a=0;a<3;a++){B.r[i*3+a]+=W[k]*P[j*3+a];B.nn[i*3+a]+=W[k]*Nn[j*3+a];B.f[i*3+a]+=W[k]*F[j*3+a]}l+=W[k]*L[j];for(let b=0;b<4;b++){const q=BW[j*4+b]*W[k];if(q>0)bs.set(BI[j*4+b],(bs.get(BI[j*4+b])||0)+q)}tu+=W[k]*UV[(lo*3+k)*2];tv+=W[k]*UV[(lo*3+k)*2+1]}
 const j=id[W[0]>W[1]?(W[0]>W[2]?0:2):(W[1]>W[2]?1:2)];for(let a=0;a<3;a++){B.gi[i*3+a]=near[j*3+a];B.gw[i*3+a]=nw[j*3+a]}
 {const t=[...bs].sort((a,b)=>b[1]-a[1]).slice(0,4),S=t.reduce((a,b)=>a+b[1],0);t.forEach((b,k)=>{B.bi[i*4+k]=b[0];B.bw[i*4+k]=b[1]/S})}
 const cs=.012+l*.32,o=[0,1,2].map(a=>B.r[i*3+a]/cs),c=o.map(Math.floor);let bd=9,bc=o;
 for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++){const X=c[0]+x,Y=c[1]+y,Z=c[2]+z,q=[X+h3(X,Y,Z,1),Y+h3(X,Y,Z,2),Z+h3(X,Y,Z,3)],d=Math.hypot(q[0]-o[0],q[1]-o[1],q[2]-o[2]);if(d<bd){bd=d;bc=q}}
 // comb direction: flow + lift + clump pull + per-hair scatter
 const pull=.55*cs/Math.max(l,.01),lr=h3(...bc.map(Math.round),5);
 for(let a=0;a<3;a++)B.f[i*3+a]+=(bc[a]-o[a])*pull+(R()-.5)*(.12+Math.min(.2,l*6))+(h3(...bc.map(Math.round),6+a)-.5)*.45;
 const px=((Math.min(1023,(1-tv)*1024|0))*1024+Math.min(1023,tu*1024|0))*4,br=.90+.2*R();for(let a=0;a<3;a++){let c=0,q=0;for(let k=0;k<3;k++){c+=W[k]*VC[id[k]*3+a];q+=W[k]*MX[id[k]]/255}B.c[i*3+a]=lin(PX[px+a]*(1-q)+c*q)*br};
 { // thin soft mouth line drawn hair by hair
  const X=B.r[i*3]-.4096,Y=B.r[i*3+1]+.2796,Zz=B.r[i*3+2]-.1455,sd_=Math.abs(-.17*X+.98*Y),fr=.98*X+.17*Y;
  if(sd_<.04&&Zz<-.008&&Zz>-.055&&fr>-.06){let e=9;if(Zz>-.026)e=sd_;e=Math.min(e,sd_<.034?Math.abs(Zz+.026+.010*Math.sin(Math.PI*Math.min(1,sd_/.034))):9);
   const k=.62*Math.exp(-((e/.0024)**2));if(k>.02)for(let a=0;a<3;a++)B.c[i*3+a]*=1-k*[.72,.84,.86][a]}}
 B.x[i*4]=l*(.62+.5*R())*(.85+.3*lr);B.x[i*4+1]=w;B.x[i*4+2]=R();B.x[i*4+3]=.30+.25*R()}
// whiskers
const nose=[.4096,-.2796,.1455],fw=[.98,.17,.05],sd=[-.17,.98,0];let wi=0;
for(const sgn of[-1,1])for(let k=0;k<11;k++){const row=k%4,co=(k/4|0);let best=9,bj=0;const t=[0,1,2].map(a=>nose[a]+sd[a]*sgn*(.034+co*.008)-fw[a]*(.012+co*.004)+(a==2?-.012-row*.006:0));
 for(let v=0;v<n;v++){const d=Math.hypot(P[v*3]-t[0],P[v*3+1]-t[1],P[v*3+2]-t[2]);if(d<best){best=d;bj=v}}
 const i=wi++;for(let a=0;a<3;a++){B.r[i*3+a]=P[bj*3+a];B.nn[i*3+a]=Nn[bj*3+a];B.f[i*3+a]=sd[a]*sgn*1.6-fw[a]*.25+fw[a]*R()*.3+(a==2?.42-row*.2:0);B.c[i*3+a]=1;B.gi[i*3+a]=near[bj*3+a];B.gw[i*3+a]=nw[bj*3+a]*.3}for(let b=0;b<4;b++){B.bi[i*4+b]=2;B.bw[i*4+b]=b?0:1}
 B.x[i*4]=.13+.05*R();B.x[i*4+1]=0;B.x[i*4+2]=0;B.x[i*4+3]=.1}
for(const k in A)sg.setAttribute(k=="r"?"root":k,new T.InstancedBufferAttribute(B[k],A[k]))}
const fur=new T.Mesh(sg,new T.ShaderMaterial({side:T.DoubleSide,uniforms:U,vertexShader:common+light+`attribute vec3 root,nn,f,c,gi,gw;attribute vec4 x,bi,bw;uniform sampler2D uG;uniform float uLen,uSoft,uW;uniform vec3 uSun,uEye;varying vec3 C;
vec3 G(float i){return texelFetch(uG,ivec2(int(i+.5),0),0).xyz;}
void main(){float t=position.y,l=x.x>.125&&x.w<.11?x.x:x.x*uLen;vec3 N=normalize(nn),F0=normalize(f+N*.12);
vec3 sw=(G(gi.x)*gw.x+G(gi.y)*gw.y+G(gi.z)*gw.z)*uSoft;
sw+=.05*vec3(sin(uT*1.3+root.y*9.+x.z*2.),cos(uT*1.1+root.x*8.),0.);
float sl=length(sw);sw*=1./(1.+sl*.55);
// hair rises from the skin then bends over along the flow; tip lags most
vec3 d1=normalize(N*(x.w+.25)+F0*.75),d2=normalize(F0+N*x.w*.35+sw+vec3(0,0,-.10));
vec3 p=root+l*(d1*t*(1.-.5*t)+d2*.5*t*t+sw*.35*t*t),tan=normalize(d1*(1.-t)+(d2+sw*.7)*t);
float inn=dot(p-root,N);p+=N*max(0.,.0012+.1*l*t-inn);
mat4 M=bone(bi,bw);p=sqz((M*vec4(warp(p),1.)).xyz);tan=mat3(M)*tan;N=normalize(mat3(M)*N);vec4 wp=modelMatrix*vec4(p,1.);vec3 V=normalize(cameraPosition-wp.xyz),TT=normalize(mat3(modelMatrix)*tan),sd=normalize(cross(TT,V));
wp.xyz+=sd*position.x*uW*(1.-.9*t*t)*(.75+.4*x.z)*mix(.45,.9,smoothstep(.008,.05,x.x))*(x.x>.125?.6:1.);
vec3 NN=normalize(mat3(modelMatrix)*(N+tan*.25));float th=dot(TT,uSun),sp=pow(max(0.,sqrt(1.-th*th)),24.)*t*max(0.,dot(NN,uSun)*.6+.4);
float rim=pow(1.-abs(dot(normalize(mat3(modelMatrix)*N),V)),3.)*t;
C=lit(c*mix(mix(.86,.55,smoothstep(.006,.035,x.x)),1.12,smoothstep(0.,.75,t)),NN,uSun)+c*(sp*.22+rim*.22);gl_Position=projectionMatrix*viewMatrix*wp;}`,
fragmentShader:`varying vec3 C;void main(){gl_FragColor=vec4(C,1.);
#include <colorspace_fragment>
}`})); fur.frustumCulled=false; cat.add(fur);
const sh=document.createElement("canvas");sh.width=sh.height=128;{const c=sh.getContext("2d"),g=c.createRadialGradient(64,64,4,64,64,62);g.addColorStop(0,"rgba(6,8,24,.6)");g.addColorStop(.5,"rgba(6,8,24,.32)");g.addColorStop(1,"rgba(6,8,24,0)");c.fillStyle=g;c.fillRect(0,0,128,128)}
const shadow=new T.Mesh(new T.PlaneGeometry(1.35,.8),new T.MeshBasicMaterial({map:new T.CanvasTexture(sh),transparent:true,depthWrite:false}));shadow.position.set(0,0,-.388);shadow.rotation.z=-.9;S.add(shadow);

// ---------- skeleton ----------
const V3=(x,y,z)=>new T.Vector3(x,y,z),Fd=V3(.79,-.613,0).normalize(),Ld=V3(-Fd.y,Fd.x,0),Zd=V3(0,0,1),Jr=D.J.map(a=>V3(...a)),
 BN={hips:0,chest:1,head:2,fl:3,fr:6,hl:9,hr:12,t:15},rq=(ax,a)=>new T.Quaternion().setFromAxisAngle(ax,a);
// pitch>0: nose down / leg swings back.  yaw>0: to the cat's left.  roll about forward axis.
const rot=(p,y=0,r=0)=>rq(Zd,y).multiply(rq(Ld,p)).multiply(rq(Fd,r));
const Q=D.J.map(()=>new T.Quaternion()),Jc=Jr.map(j=>j.clone()),one=V3(1,1,1),tv=V3(0,0,0);
const setB=i=>{tv.copy(Jr[i]).applyQuaternion(Q[i]);U.uB.value[i].compose(tv.subVectors(Jc[i],tv),Q[i],one)};
const child=(i,p)=>Jc[i].copy(Jr[i]).sub(Jr[p]).applyQuaternion(Q[p]).add(Jc[p]);
const LEG=["fl","fr","hl","hr"].map((k,n)=>{const i=BN[k],front=n<2,u=Jr[i+1].clone().sub(Jr[i]),l=Jr[i+2].clone().sub(Jr[i+1]),f=v=>[v.dot(Fd),v.z];
 const home=Jr[i+2].clone().addScaledVector(Fd,front?-.055:.0),a=f(u),b=f(l);return{i,front,par:front?1:0,a,b,la:Math.hypot(...a),lb:Math.hypot(...b),aa:Math.atan2(a[1],a[0]),ab:Math.atan2(b[1],b[0]),home,ph:[.25,.75,0,.5][n],foot:home.clone(),pp:0,py:0,sh:0}});
const lt=V3(0,0,0),iqq=new T.Quaternion();
function solve(L){const i=L.i;child(i,L.par);if(L.sh)Jc[i].addScaledVector(Fd,L.sh).addScaledVector(Zd,L.sh*.5);
 // two-bone IK in the leg's own plane, with a sideways swing for reach across
 lt.copy(L.foot).sub(Jc[i]).applyQuaternion(iqq.copy(Q[L.par]).invert());const f0=lt.dot(Fd),side=lt.dot(Ld),rs=Jr[i+2].clone().sub(Jr[i]).dot(Ld);
 let x=f0,z=lt.z,d=Math.hypot(x,z);const mx=(L.la+L.lb)*.995;const dd=Math.min(mx,Math.max(.09,d));x*=dd/d;z*=dd/d;d=dd;
 const base=Math.atan2(z,x),c1=Math.acos(Math.max(-1,Math.min(1,(L.la*L.la+d*d-L.lb*L.lb)/(2*L.la*d)))),s=L.front?-1:1; // elbow back, knee forward
 const A1=base+s*c1,kx=Math.cos(A1)*L.la,kz=Math.sin(A1)*L.la,A2=Math.atan2(z-kz,x-kx);
 // angle grows from forward to up; rotation about left axis is the opposite sense
 const wr=a=>Math.atan2(Math.sin(a),Math.cos(a)),out=Math.atan2(side-rs,Math.max(.12,d));const R=rq(z<-.08?Fd:Zd,out*(z<-.08?1:.9));
 Q[i].copy(Q[L.par]).multiply(R).multiply(rq(Ld,-wr(A1-L.aa)));Q[i+1].copy(Q[L.par]).multiply(R).multiply(rq(Ld,-wr(A2-L.ab)));
 child(i+1,i);child(i+2,i+1);Q[i+2].copy(rot(L.pp,L.py));setB(i);setB(i+1);setB(i+2)}
// ---------- prop: the photo ----------
const pc=document.createElement("canvas");pc.width=300;pc.height=360;const c2=pc.getContext("2d");{const c=c2;c.fillStyle="#fffaf2";c.fillRect(0,0,300,360);const g=c.createLinearGradient(0,20,0,280);g.addColorStop(0,"#5a6fc0");g.addColorStop(.55,"#f0a487");g.addColorStop(1,"#ffd9a0");c.fillStyle=g;c.fillRect(20,20,260,260);c.fillStyle="#fff2cf";c.beginPath();c.arc(190,150,30,0,7);c.fill();c.fillStyle="#3d4a86";c.beginPath();c.moveTo(20,280);c.lineTo(20,210);c.lineTo(95,140);c.lineTo(165,215);c.lineTo(215,180);c.lineTo(280,235);c.lineTo(280,280);c.fill()}
const ptx=new T.CanvasTexture(pc);ptx.colorSpace=T.SRGBColorSpace;const card=new T.Mesh(new T.BoxGeometry(.20,.008,.24),[0,1,2,3,4,5].map(i=>new T.MeshBasicMaterial(i==2||i==3?{map:ptx}:{color:0xe9dfd0})));card.visible=false;S.add(card);
const cp=V3(0,0,0),cv_=V3(0,0,0),cr=V3(0,0,0),cw=V3(0,0,0);const PG=[];for(let g=0;g<G;g++)for(let k=0;k<4;k++)if(gbi[g*4+k]==5&&gbw[g*4+k]>.6)PG.push(g);
const HW=.10*Math.cos(.42)+.004,toe=()=>{let m=-9;for(const g of PG)m=Math.max(m,gc[g*3]*Fd.x+gc[g*3+1]*Fd.y);return m+.014};
let push=0,cardOn=0,cardFree=false,cardDone=false,hold=false,onHit=null;
// put what is really being sent on the card: a picture or a line of text, plus how many there are
function face({img,text,n=1}){const c=c2;if(img||text){c.fillStyle="#fffaf2";c.fillRect(0,0,300,360)}
 if(img){const s=Math.min(img.width,img.height);c.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,20,20,260,260)}
 else if(text){c.fillStyle="#2f3a68";c.fillRect(20,20,260,260);c.fillStyle="#f6ead9";c.font="36px sans-serif";c.textBaseline="top";let y=36,l="";for(const ch of text.replace(/\s+/g," ").slice(0,160)){if(c.measureText(l+ch).width>228){c.fillText(l,36,y);l="";y+=44;if(y>236)break}l+=ch}if(y<=236)c.fillText(l,36,y)}
 if(n>1){c.fillStyle="#f3b27a";c.beginPath();c.arc(248,312,36,0,7);c.fill();c.fillStyle="#2a1d18";c.font="bold 30px sans-serif";c.textAlign="center";c.textBaseline="middle";c.fillText(n,248,314);c.textAlign="start"}
 ptx.needsUpdate=true}
// ---------- interaction ----------
const ray=new T.Raycaster(),mouse=new T.Vector2(),floor=new T.Plane(Zd,.385),X_=V3(0,0,0);
let hit=null,last=null,stroke=V3(0,0,0),pend=false,down=false,pet=0,dn=null;const el=ren.domElement;
// the moving fur is picked through its guide points
const at=e=>{mouse.set(e.clientX/vw()*2-1,1-e.clientY/vh()*2);ray.setFromCamera(mouse,cam);const o=cat.worldToLocal(ray.ray.origin.clone()),d=ray.ray.direction.clone().applyQuaternion(cat.quaternion.clone().invert());let bt=99,bg=-1;
 for(let g=0;g<G;g++){const x=gc[g*3]-o.x,y=gc[g*3+1]-o.y,z=gc[g*3+2]-o.z,t=x*d.x+y*d.y+z*d.z,q=x*x+y*y+z*z-t*t;if(q<.0021&&t<bt){bt=t;bg=g}}
 if(bg<0)return null;const cur=o.addScaledVector(d,bt),i=bg*3;return{cur,rest:V3(gp[i]+cur.x-gc[i],gp[i+1]+cur.y-gc[i+1],gp[i+2]+cur.z-gc[i+2])}};
el.addEventListener("pointerdown",e=>{dn=[e.clientX,e.clientY];if(at(e)){ctl.enabled=false;down=true;last=null;dn=null;$("tip").style.opacity=0}},true);
addEventListener("pointerup",e=>{if(dn&&e.target==el&&Math.hypot(e.clientX-dn[0],e.clientY-dn[1])<5){mouse.set(e.clientX/vw()*2-1,1-e.clientY/vh()*2);ray.setFromCamera(mouse,cam);if(ray.ray.intersectPlane(floor,X_)&&X_.length()<2.2){goal=X_.clone();$("tip").style.opacity=0}}dn=null;down=false;ctl.enabled=true;last=null;hit=null;el.style.cursor="grab"});
el.addEventListener("pointermove",e=>{pend=e});
// ---------- behaviour ----------
let bounceV=0,bz=0,sq=0,sqv=0,wind=0,windOn=false,roam=false,goal=null,head_=0,px_=0,py_=0,wk=0,gait=0,act=null,at_=0,hopT=-1,drop=0,dropV=0,bump=0;
const fwd0=Math.atan2(Fd.y,Fd.x),S01=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)},seg=(t,a,b)=>S01((t-a)/(b-a)),bell=(t,a,b)=>t<a||t>b?0:Math.sin(Math.PI*(t-a)/(b-a));
const Z={pitch:0,yaw:0,hy:0,hp:0,hr:0,low:0,back:0},Y={...Z};// current, target
window.fx={hop(){if(hopT<0&&bz<=0&&!act)hopT=0},wind(){windOn=!windOn;$("wind").classList.toggle("on",windOn)},
 walk(){roam=!roam;goal=null;$("walk").classList.toggle("on",roam)},punch(){if(act&&act!="face")return;goal=null;roam=false;$("walk").classList.remove("on");act="turn";at_=0;cardFree=cardDone=false;cardOn=0},
 // keep tapping until release(), then knock the card off; hit() runs at the moment it leaves
 send(what,hit){face(what);hold=true;onHit=hit;if(act=="punch"){at_=0;cardFree=cardDone=false;cardOn=0}else fx.punch()},release(){hold=false},
 cancel(){hold=false;onHit=null;if(act=="turn"){act="face";at_=0}else if(act=="punch"&&!cardFree){cardDone=true;at_=3.5}}};
if(!APP){for(const k of["punch","walk","hop","wind"])$(k).onclick=()=>{$("tip").style.opacity=0;fx[k]()};
$("old").onclick=()=>{const o=fur.visible;fur.visible=!o;skin.material.uniforms.uOld.value=o?1:0;$("old").classList.toggle("on",o)};
$("len").oninput=e=>U.uLen.value=+e.target.value;$("soft").oninput=e=>U.uSoft.value=+e.target.value;$("den").oninput=e=>sg.instanceCount=MAX*e.target.value|0;
sg.instanceCount=MAX;for(const k of['len','soft','den'])$(k).dispatchEvent(new Event('input'))}else{U.uLen.value=1.5;U.uSoft.value=.9;sg.instanceCount=MAX}
// centre the cat in the free space between the tip and the button panel, and zoom out if that space is short
const fit=()=>{const W=vw(),H=vh(),top=$("tip").getBoundingClientRect().bottom,bot=$("ui").getBoundingClientRect().top,free=Math.max(80,bot-top);
 ren.setSize(W,H);cam.aspect=W/H;const f=cam.aspect<1?28/Math.max(.55,cam.aspect):28,t=Math.tan(f*Math.PI/360);
 cam.fov=Math.atan(Math.max(t,Math.tan(14*Math.PI/180)*.8*H/free))*360/Math.PI;cam.setViewOffset(W,H,0,H/2-(top+bot)/2,W,H)};addEventListener("resize",fit);new ResizeObserver(fit).observe($("ui"));fit();
const q=V3(0,0,0),iq=new T.Quaternion(),acc=V3(0,0,0),paw=V3(0,0,0),tmp=V3(0,0,0);let time=0,first=true;
const FACE=.32,SIDE=1.22; // how far the cat stands turned away from the viewer: at rest, and side-on for the punch
const CF=.315,CZ=-.165;const TAP1=.95,TAP2=1.75,HITT=3.02,END=4.7;
function pose(dt){
 // locomotion
 if(roam&&!goal&&!act)goal=V3((Math.random()-.5)*1.7,(Math.random()-.5)*1.3,0);
 if(act=="face"&&(goal||roam))act=null;
 let want=0,turn=0;if(goal&&!act){const c=V3(-.0,-.09,0).applyQuaternion(rq(Zd,head_)),dx=goal.x-px_-c.x,dy=goal.y-py_-c.y,ds=Math.hypot(dx,dy);
  if(ds<.12)goal=null;else{let e=Math.atan2(dy,dx)-fwd0-head_;e=Math.atan2(Math.sin(e),Math.cos(e));turn=Math.max(-1,Math.min(1,e*1.6));want=1}}
 if(act=="turn"||act=="face"){const c=Math.atan2(cam.position.y-py_,cam.position.x-px_);let e=c-(act=="turn"?SIDE:FACE)-fwd0-head_;e=Math.atan2(Math.sin(e),Math.cos(e));turn=Math.max(-1,Math.min(1,e*2.2));at_+=dt;if(Math.abs(e)<.07||at_>3.2){act=act=="turn"?"punch":null;at_=0}else want=1}
 wk+=(want-wk)*Math.min(1,dt*4.5);const T0=.92,duty=.64,sp=act=="turn"||act=="face"?.02*wk:.235*wk*(1-.55*Math.abs(turn));
 gait=(gait+dt/T0*(wk>.03?1:0))%1;head_+=turn*1.15*dt*wk;px_+=Math.cos(fwd0+head_)*sp*dt;py_+=Math.sin(fwd0+head_)*sp*dt;
 // default targets: look towards the viewer while idle, ahead while walking
 for(const k in Y)Y[k]=0;const sway=Math.sin(time*.6);
 Y.hy=-.72*wk+turn*.35*wk+(1-wk)*(-.10+.05*sway);Y.hp=.06*wk+.02*Math.sin(time*1.1);Y.hr=pet*.16+.02*sway;Y.hp+=pet*.10;Y.yaw=turn*.16*wk;Y.low=.010*wk;let fast=7;
 // punch choreography
 const R=LEG[0];let pw=0,pz=0,pf=0,ps=0,tilt=0;R.sh=0;
 if(act=="punch"){at_+=dt;if(hold&&at_>2&&at_<2.2)at_-=TAP2-TAP1;const t=at_,on=seg(t,.25,.6)*(1-seg(t,4.0,4.6));
  Y.hy=(-.42)*on+Y.hy*(1-on);Y.hp=.03;Y.pitch=-.10*on;Y.back=.012*on;Y.hr=.17*bell(t,.35,.95)-.2*bell(t,2.05,2.75);
  const tap=bell(t,TAP1-.16,TAP1+.18)+bell(t,TAP2-.16,TAP2+.18),lift=seg(t,.55,.8)*(1-seg(t,3.35,3.75)),wind_=seg(t,2.15,2.62)*(1-seg(t,2.92,2.99)),smack=seg(t,2.94,HITT)*(1-seg(t,3.22,3.5));
  Y.pitch-=.07*wind_;Y.low+=.022*on;Y.pitch+=.14*smack;Y.back+=.035*wind_-.055*smack;Y.low+=.018*wind_;Y.hp+=.38*seg(t,3.05,3.3)*(1-seg(t,4.0,4.5));Y.hr+=.10*Math.sin(t*26)*.25*wind_;if(t>2.9&&t<3.5)fast=20;
  pw=lift;pf=.085+.105*tap-.045*wind_+.20*smack;pz=.165-.005*tap+.135*wind_-.055*smack;ps=.0-.012*tap-.02*smack;tilt=-.42+.40*tap-1.28*wind_+.02*smack;R.sh=lift*(.012+.06*tap+.085*smack);
  if(t>END){act="face";at_=0;cardFree=false}}
 // hop: crouch, spring, tuck, land
 if(hopT>=0){hopT+=dt;Y.low=.055;fast=16;if(hopT>.26){hopT=-1;bounceV=1.9;dropV=-.5}}
 if(bz>0||bounceV>0){bz+=bounceV*dt;bounceV-=6.2*dt;Y.pitch-=Math.max(-.22,Math.min(.22,bounceV*.16));fast=14;if(bz<=0){bz=0;dropV+=Math.min(1.5,-bounceV*.75);sqv+=Math.min(1,-bounceV*.4);bounceV=0}}
 dropV+=(-drop*210-dropV*17)*dt;drop=Math.max(-.02,Math.min(.075,drop+dropV*dt));
 for(const k in Z)Z[k]+=(Y[k]-Z[k])*Math.min(1,dt*fast);
 sqv+=(-sq*230-sqv*11)*dt;sq+=sqv*dt;U.uSq.value=Math.max(-.06,Math.min(.09,sq));
 // body
 const w2=gait*Math.PI*2,bob=wk*.0045*Math.cos(w2*2),rl=wk*.035*Math.sin(w2+.6);
 Q[0].copy(rot(Z.pitch,-Z.yaw*.6+wk*.045*Math.sin(w2),rl));Jc[0].copy(Jr[0]).addScaledVector(Fd,-Z.back);Jc[0].z+=bob-Z.low-drop+Math.max(0,-Z.pitch)*.02;
 Q[1].copy(Q[0]).multiply(rot(Z.pitch*.35,Z.yaw-wk*.075*Math.sin(w2)+Z.hy*.12,-rl*1.6));child(1,0);
 Q[2].copy(rot(Z.pitch*.3+Z.hp+wk*.02*Math.cos(w2*2+.8),0,0)).premultiply(rq(Zd,Z.hy*.88+Z.yaw*.8)).multiply(rq(V3(.98,.17,0).normalize(),Z.hr));child(2,1);
 for(let i=0;i<3;i++)setB(i);
 // legs
 for(const L of LEG){const f=(gait+L.ph)%1,A=sp*T0*duty/2;let x,z=0,pp=0;if(f<duty)x=A*(1-2*f/duty);else{const k=(f-duty)/(1-duty);x=-A+2*A*S01(k);z=Math.sin(Math.PI*k)*.042*wk;pp=wk*(.55*Math.sin(Math.PI*Math.min(1,k*1.5))-.28*bell(k,.55,1))}
  L.foot.copy(L.home).addScaledVector(Fd,x+(L.front?0:-.0));L.foot.addScaledVector(Ld,-Math.sign(L.home.clone().sub(Jr[0]).dot(Ld))*.012*wk);L.foot.z+=z;L.pp=pp;L.py=0;
  if(bz>0){const k=Math.min(1,bz*5);L.foot.z+=k*.055;L.foot.addScaledVector(Fd,(L.front?.045:-.05)*k*(bounceV>0?-.3:1));L.pp=(L.front?.35:.6)*k*(bounceV>0?1:-.3)}
  if(L===R&&pw>0){tmp.copy(L.home).addScaledVector(Fd,pf).addScaledVector(Ld,ps);tmp.z+=pz;L.foot.lerp(tmp,pw);L.pp=tilt*pw;L.py=-.10*pw}
  solve(L)}
 // tail follows through bone by bone
 let par=0;for(let k=0;k<4;k++){const i=BN.t+k,p=time*(1.25+wk*.9)-k*.75,e=act=="punch"?1:0;child(i,par);
  Q[i].copy(Q[par]).premultiply(rq(Zd,(.13+.05*k)*Math.sin(p)*(1+pet*.6)+e*.10*Math.sin(time*7-k)-turn*.10*wk)).multiply(rq(Ld,(k<2?.30:.16)*wk+(k==3?.10:.05)*Math.sin(time*.9-k*.6)+.05+bounceV*(bz>0?-.10:0)));setB(i);par=i}
 gz.x+=(gaze.x*.10*(act?.2:1)+(act=="punch"&&at_<3.6?-.12:0)-gz.x)*dt*7;gz.y+=((act=="punch"&&at_>3.05&&at_<4.2?-.13:gaze.y*.08)-gz.y)*dt*7;
 cat.position.set(px_,py_,bz);cat.rotation.set(0,0,head_);cat.updateMatrixWorld();
 // photo
 card.visible=act=="punch"&&!cardDone;if(card.visible){if(!cardFree){cardOn=seg(at_,0,.35);cp.copy(Jr[5]).addScaledVector(Fd,CF).addScaledVector(Ld,.0);const need=toe()-(cp.dot(Fd)-HW);push=Math.max(need,push*Math.exp(-dt*7),0);cp.addScaledVector(Fd,push);cp.z=CZ+.012*Math.sin(time*2.1)+(1-cardOn)*.25;cat.localToWorld(cp);cp.z-=bz;
   const tp=bell(at_,TAP1,TAP1+.5)*Math.sin((at_-TAP1)*22)+bell(at_,TAP2,TAP2+.5)*Math.sin((at_-TAP2)*22)*1.4;bump=tp*.16;cr.set(bump,bump*.5,0);cv_.set(0,0,0);
   if(at_>HITT-.02){cardFree=true;onHit?.();onHit=null;tmp.copy(Fd).applyQuaternion(cat.quaternion);cv_.copy(tmp).multiplyScalar(.95);cv_.z=.35;cw.set(5.5,2.5,3)}}
  else{cv_.z-=7.5*dt;cp.addScaledVector(cv_,dt);tmp.copy(cp);cat.worldToLocal(tmp);if(tmp.z>-.34){const need=toe()-(tmp.dot(Fd)-.112);if(need>0)cp.addScaledVector(paw.copy(Fd).applyQuaternion(cat.quaternion),need)}cr.addScaledVector(cw,dt);cardOn=Math.min(1,(cp.z+1.25)*3);if(cardOn<=0)cardDone=true}
  card.position.copy(cp);card.scale.setScalar(Math.max(.001,cardOn));card.rotation.set(cr.x,cr.y,head_+fwd0+Math.PI-.42+cr.z,"ZXY")}
 const sc=1+bz*.5;shadow.position.set(px_+.0,py_,-.388);shadow.rotation.z=head_+fwd0+.12;shadow.scale.setScalar(sc);shadow.material.opacity=1-Math.min(.7,bz*2.2);
 ctl.target.x+=(px_*.55+.06-ctl.target.x)*dt*1.4;ctl.target.y+=(py_*.55-.08-ctl.target.y)*dt*1.4}
const E_=U.uB.value;
function step(dt){time+=dt;U.uT.value=time;pet*=Math.exp(-dt*1.2);wind+=((windOn?1:0)-wind)*dt*2;pose(dt);iq.copy(cat.quaternion).invert();const mw=cat.matrixWorld,s1=1-U.uSq.value;
 for(let g=0;g<G;g++){const i=g*3,X=gp[i],Y0=gp[i+1],Z0=gp[i+2];let a=0,b=0,c=0,r0=0,r1=0,r2=0,r3=0,r4=0,r5=0,r6=0,r7=0,r8=0;
  for(let k=0;k<4;k++){const w=gbw[g*4+k];if(w==0)continue;const e=E_[gbi[g*4+k]].elements;r0+=w*e[0];r1+=w*e[1];r2+=w*e[2];r3+=w*e[4];r4+=w*e[5];r5+=w*e[6];r6+=w*e[8];r7+=w*e[9];r8+=w*e[10];a+=w*e[12];b+=w*e[13];c+=w*e[14]}
  q.set(r0*X+r3*Y0+r6*Z0+a,r1*X+r4*Y0+r7*Z0+b,r2*X+r5*Y0+r8*Z0+c);q.z=(q.z+.39)*s1-.39;gc[i]=q.x;gc[i+1]=q.y;gc[i+2]=q.z;q.applyMatrix4(mw);
  const vx=(q.x-prev[i])/dt,vy=(q.y-prev[i+1])/dt,vz=(q.z-prev[i+2])/dt;prev[i]=q.x;prev[i+1]=q.y;prev[i+2]=q.z;if(first){pv[i]=pv[i+1]=pv[i+2]=0;continue}
  acc.set(vx-pv[i],vy-pv[i+1],vz-pv[i+2]).divideScalar(dt).clampLength(0,40);pv[i]=vx;pv[i+1]=vy;pv[i+2]=vz;acc.x+=vx*5;acc.y+=vy*5;acc.z+=vz*5;
  if(wind>.01){const w=wind*(9+8*Math.sin(time*3.1+X*7-Y0*5)+3*Math.sin(time*7.3+Z0*15));acc.x+=w*.75;acc.y-=w*.6;acc.z-=w*.12}
  acc.applyQuaternion(iq);const fl=Math.min(1.5,.35+gl[g]*17),K=165/fl,Dm=7.5/Math.sqrt(fl);
  let ax=-acc.x*5*fl,ay=-acc.y*5*fl,az=-acc.z*5*fl;
  if(hit){const dx=X-hit.x,dy=Y0-hit.y,dz=Z0-hit.z,k=Math.exp(-(dx*dx+dy*dy+dz*dz)/.0055);if(k>.02){ax+=stroke.x*k*300;ay+=stroke.y*k*300;az+=stroke.z*k*300}}
  const f0=ax*r0+ay*r1+az*r2,f1=ax*r3+ay*r4+az*r5,f2=ax*r6+ay*r7+az*r8;
  for(let a=0;a<3;a++){const f=a==0?f0:a==1?f1:f2;gv[i+a]+=(f-go[i+a]*K-gv[i+a]*Dm)*dt;go[i+a]=Math.max(-1.9,Math.min(1.9,go[i+a]+gv[i+a]*dt));gt[g*4+a]=go[i+a]}}
 first=false;stroke.multiplyScalar(Math.exp(-dt*9))}
window.dbg=()=>({px:+px_.toFixed(2),py:+py_.toFixed(2),head:+head_.toFixed(2),wk:+wk.toFixed(2),act,t:+at_.toFixed(2),tip:(v=>[v.dot(Fd),v.dot(Ld),v.z].map(x=>+x.toFixed(3)))(V3(0,0,0).copy(Fd).multiplyScalar(.055).add(V3(0,0,-.03)).applyQuaternion(Q[5]).add(Jc[5])),gap:(()=>{const l=cat.worldToLocal(cp.clone());return +(l.dot(Fd)-HW-toe()+.014).toFixed(3)})(),card:[cp.x,cp.y,cp.z].map(x=>+x.toFixed(2)),foot:LEG.map(L=>+(Jc[L.i+2].distanceTo(L.foot)).toFixed(3))});

let pt=performance.now(),rem=0,fr=0,ft=pt;
window.tick=(ms)=>{rem+=Math.min(.06,ms/1000);if(pend){const e=pend;pend=false;const h=at(e);if(!down)el.style.cursor=h?"pointer":"grab";
  if(h&&(down||e.pointerType=="mouse"&&!e.buttons)){if(last&&hit){const d=h.cur.clone().sub(last);if(d.length()<.25){stroke.addScaledVector(d,16).clampLength(0,1.3);if(down)pet=Math.min(1,pet+d.length()*2)}}last=h.cur;hit=h.rest}else if(!h){last=null}}
 while(rem>=1/120){step(1/120);rem-=1/120}gtex.needsUpdate=true;ctl.update();ren.render(S,cam)};
window.stat=()=>{let a=0,b=0;for(let g=0;g<G;g++){const l=Math.hypot(go[g*3],go[g*3+1],go[g*3+2]);a+=l/G;b=Math.max(b,l)}return[a.toFixed(2),b.toFixed(2),pet.toFixed(2)]};window.V=view;
ren.setAnimationLoop(()=>{const t=performance.now();tick(t-pt);pt=t;if(++fr%60==0){$("fps").textContent=Math.round(60000/(t-ft))+" fps";ft=t}});
$("load").remove();
