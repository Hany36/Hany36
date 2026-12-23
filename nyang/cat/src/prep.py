import numpy as np, scipy.sparse as sp, json, base64
from scipy.sparse.csgraph import dijkstra,connected_components
from scipy.ndimage import map_coordinates
from PIL import Image,ImageDraw
import colorsys
m=np.load("m.npz"); v,t,uv=m["v"],m["t"],m["uv"]; n=len(v)
def adj(t,n):
    e=np.unique(np.sort(np.vstack([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]),1),axis=0)
    A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)).tocsr(); return e,A+A.T
e,A=adj(t,n); lab=connected_components(A)[1]; big=np.bincount(lab).argmax(); keep=lab==big
k=keep[t[:,0]]; t,uv=t[k],uv[k]; re=np.cumsum(keep)-1; v=v[keep]; t=re[t]; n=len(v); e,A=adj(t,n)
P=sp.diags(1/np.maximum(A.sum(1).A1 if hasattr(A.sum(1),"A1") else np.asarray(A.sum(1)).ravel(),1))@A
im=np.asarray(Image.open("tex_fix.png").convert("RGB")).astype(float); H,W,_=im.shape
xy=uv.reshape(-1,2); c=im[((1-xy[:,1])*H).astype(int)%H,(xy[:,0]*W).astype(int)%W]
cnt=np.bincount(t.ravel(),minlength=n); col=np.stack([np.bincount(t.ravel(),c[:,i],n)/np.maximum(cnt,1) for i in range(3)],1)
nose=np.array([.4096,-.2796,.1455]); r=np.linalg.norm(v-nose,axis=1)
# eyes: saturated blue
b=(col[:,2]-col[:,0]>60)&(r<.25); bp=v[b]; print("blue",b.sum())
c0=bp[np.argmin(bp[:,1])]; c1=bp[np.argmax(bp[:,1])]
for _ in range(10):
    s=np.linalg.norm(bp-c0,axis=1)<np.linalg.norm(bp-c1,axis=1); c0,c1=bp[s].mean(0),bp[~s].mean(0)
print("eyes",c0,c1,[np.percentile(np.linalg.norm(bp[q]-cc,axis=1),[50,95]) for q,cc in((s,c0),(~s,c1))])
c0=c0+[0,0,.006]; c1=c1+[0,0,.006]
ax0=np.array([.975,-.20,.05]); ax1=np.array([.965,.24,.05]); ax0/=np.linalg.norm(ax0); ax1/=np.linalg.norm(ax1)
from scipy.ndimage import binary_dilation
bl=binary_dilation(im[...,2]-im[...,0]>14,iterations=4); im[bl]=[62,51,46]
col=np.stack([np.bincount(t.ravel(),im[((1-xy[:,1])*H).astype(int)%H,(xy[:,0]*W).astype(int)%W][:,i],n)/np.maximum(cnt,1) for i in range(3)],1)
de=np.minimum(np.linalg.norm(v-c0,axis=1),np.linalg.norm(v-c1,axis=1))
def geo(v):
    w=np.linalg.norm(v[e[:,0]]-v[e[:,1]],axis=1)+1e-9
    G=sp.coo_matrix((w,(e[:,0],e[:,1])),(n,n)).tocsr(); return dijkstra(G+G.T,indices=int(np.argmin(r)))
ss=lambda a,b,x:(lambda q:q*q*(3-2*q))(np.clip((x-a)/(b-a),0,1))
z=v[:,2]
# smoothing strength: off on face centre, ears, paws
sm=ss(.13,.19,r)*ss(.06,.09,de)*(1-ss(.25,.29,z))*ss(-.33,-.25,z)
tail=ss(.2,.26,v[:,1])
sm=np.maximum(sm,tail)
for _ in range(5): sm=P@sm
p=v.copy()
for i in range(160): p=p+(.6*sm)[:,None]*(P@p-p)
for cc,ax in((c0,ax0),(c1,ax1)):
    q0=p-cc; dp=q0@ax; ro=np.linalg.norm(q0-dp[:,None]*ax,axis=1); kk=(1-ss(.025,.042,ro))*(np.abs(dp)<.05)
    p=p+(kk*(np.minimum(dp,-.004)-dp))[:,None]*ax
g=geo(p); print("geo",np.percentile(g,[5,50,95,100]))
for _ in range(15): g=P@g
def normals(p):
    f=np.cross(p[t[:,1]]-p[t[:,0]],p[t[:,2]]-p[t[:,0]]); N=np.stack([np.bincount(t.ravel(),np.repeat(f[:,i],3),n) for i in range(3)],1)
    return f,N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
f,N=normals(p); a2=np.linalg.norm(f,axis=1)
NS=N.copy()
for _ in range(12): NS=P@NS
NS/=np.maximum(np.linalg.norm(NS,axis=1,keepdims=True),1e-9); w_=np.maximum(sm,.0)[:,None]; N=N*(1-w_)+NS*w_
bad=(N*NS).sum(1)<.55; N[bad]=NS[bad]; print("bad normals",bad.sum()); N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
# per-face gradient of g -> vertex flow
fn=f/np.maximum(a2,1e-12)[:,None]; gr=sum(g[t[:,i]][:,None]*np.cross(fn,p[t[:,(i+2)%3]]-p[t[:,(i+1)%3]]) for i in range(3))
F=np.stack([np.bincount(t.ravel(),np.repeat(gr[:,i],3),n) for i in range(3)],1); F/=np.maximum(np.linalg.norm(F,axis=1,keepdims=True),1e-12)
F[:,2]-=.35*(1-tail)*ss(.1,.25,g)
for _ in range(25):
    F=P@F; F-=N*(F*N).sum(1,keepdims=True); F/=np.maximum(np.linalg.norm(F,axis=1,keepdims=True),1e-9)
# length
hc=np.array([.27,-.30,.13]); rel=p-hc
L=.030*np.ones(n)
leg=1-ss(-.27,-.17,p[:,2]); L=L*(1-leg)+.013*leg
face=1-ss(.10,.24,r); L=L*(1-face)+.0085*face
cheek=ss(.16,.24,r)*(1-ss(.3,.38,r))*(1-ss(.18,.26,z)); L=np.maximum(L,.048*cheek*(1-leg))
chest=np.exp(-(((p-np.array([.33,-.29,-.09]))/np.array([.13,.17,.10]))**2).sum(1)); L=np.maximum(L,.072*chest)
ear=ss(.27,.31,z); L=L*(1-ear)+.009*ear
rump=ss(.05,.2,p[:,1])*(1-tail)*(1-leg); L=np.maximum(L,.042*rump)
L=L*(1-tail)+.075*tail
L*=ss(.036,.062,de)*ss(.018,.034,r)
for _ in range(4): L=P@L
L[(de<.036)|(r<.018)]=0
print("area",a2.sum()/2,"tailbase",p[np.abs(v[:,1]-.2)<.01].mean(0))
C=col.copy()
for _ in range(3): C=P@C
B=C.copy()
for _ in range(120): B=P@B
body=ss(.22,.30,r)*(1-ss(.17,.23,p[:,2]))*(1-ss(.6,.9,tail))
dv=np.abs(C-B).max(1); lum=C.mean(1)-B.mean(1)
k=body*np.maximum(ss(12,26,-lum),ss(6,14,(B[:,0]-B[:,2])-(C[:,0]-C[:,2]))*.9)
for _ in range(4): k=P@k
C=C*(1-k[:,None])+B*k[:,None]
C=C*(1-.7*tail[:,None])+(np.array([84,70,62])+.25*(C-C.mean(1,keepdims=True)))*.7*tail[:,None]
mixv=np.clip(.35+k*1.5+tail+ss(.25,.35,r)*.3,0,1); mixv*=1-(.65*(1-ss(.16,.22,r)))
# even cream muzzle
la=(v-nose)@np.array([-.17,.98,0.])
mz=(1-ss(.060,.092,r))*ss(.020,.030,r)*(1-ss(.002,.020,v[:,2]-nose[2]))*(1-ss(.055,.075,np.abs(la)))
for _ in range(2): mz=P@mz
cream=np.array([233,223,213.]); C=C*(1-mz[:,None])+cream*mz[:,None]; mixv=np.maximum(mixv,np.minimum(1,mz*1.6))
# skeleton (rest pose)
Fd=np.array([.79,-.613,0]); Ld=np.array([.613,.79,0])
J=dict(hips=[-.2,.03,-.06],chest=[-.01,-.10,-.05],head=[.18,-.225,.03],
 fl1=[.12,-.145,-.11],fl2=[.185,-.172,-.245],fl3=[.235,-.197,-.325],
 fr1=[.085,-.29,-.11],fr2=[.148,-.32,-.245],fr3=[.199,-.343,-.325],
 hl1=[-.19,.10,-.11],hl2=[-.150,.115,-.225],hl3=[-.163,.133,-.318],
 hr1=[-.285,-.0,-.11],hr2=[-.285,-.01,-.225],hr3=[-.318,-.028,-.318],
 t1=[-.325,.165,-.09],t2=[-.345,.24,-.2],t3=[-.308,.33,-.258],t4=[-.29,.41,-.262])
names=list(J); Jt=np.array([J[k] for k in names]); W_=np.zeros((n,len(names))); ix=names.index
rem=np.ones(n)
# tail
tp=np.vstack([Jt[ix('t1'):],[[-.27,.5,-.265]]]); best=np.full(n,9.); tpar=np.zeros(n)
for i in range(4):
    a,b2=tp[i],tp[i+1]; h=np.clip(((p-a)@(b2-a))/((b2-a)@(b2-a)),0,1); dd=np.linalg.norm(p-a-h[:,None]*(b2-a),axis=1); k=dd<best; best[k]=dd[k]; tpar[k]=i+h[k]
tl=ss(.12,.19,p[:,1]+.35*np.maximum(0,-.15-p[:,0]-.1))*(1-ss(-.25,-.21,p[:,0]+np.maximum(0,p[:,1]-.2)*-2)); tl[p[:,1]>.24]=1
for i in range(4): W_[:,ix('t1')+i]=tl*np.clip(1-np.abs(np.clip(tpar-.25,0,3)-i),0,1)
rem-=tl
# legs
def axis_(l):
    a,b2,c2=[np.array(J[l+x]) for x in '123']; ft=c2+Fd*.03+[0,0,-.05]; pts=[a,b2,c2,ft]; zt=np.clip(p[:,2],-.375,-.11)
    return np.linalg.norm(p[:,:2]-np.array([np.interp(-zt,[-q[2] for q in pts],[q[i] for q in pts]) for i in(0,1)]).T,axis=1)
HD=np.stack([axis_(l) for l in('fl','fr','hl','hr')],1); own=HD.argmin(1)
for li,l in enumerate(('fl','fr','hl','hr')):
    a,b2,c2=[np.array(J[l+x]) for x in '123']; ft=c2+Fd*.03+[0,0,-.05]
    pts=[a,b2,c2,ft]; zt=np.clip(p[:,2],-.375,-.11); cx=np.array([np.interp(-zt,[-q[2] for q in pts],[q[i] for q in pts]) for i in(0,1)]).T
    hd=np.linalg.norm(p[:,:2]-cx,axis=1); near=1-ss(.085,.125,hd); near=np.where(p[:,2]<-.245,(hd<.14)*1.,near)
    w=near*(1-ss(-.245,-.125,p[:,2]))*(own==li); w=np.minimum(w,rem)
    e1=1-ss(b2[2]-.035,b2[2]+.035,p[:,2]); e2=1-ss(c2[2]-.022,c2[2]+.028,p[:,2])
    W_[:,ix(l+'1')]=w*(1-e1); W_[:,ix(l+'2')]=w*e1*(1-e2); W_[:,ix(l+'3')]=w*e2; rem=rem-w
rel=p-Jt[ix('head')]; hw=ss(-.05,.12,rel@(Fd*.62+np.array([0,0,.78])))*ss(-.17,-.05,p[:,2])
bw=ss(-.11,.09,(p-Jt[ix('chest')])@Fd)
W_[:,ix('head')]=rem*hw; W_[:,ix('chest')]=rem*(1-hw)*bw; W_[:,ix('hips')]=rem*(1-hw)*(1-bw)
for _ in range(7): W_=P@W_
top=np.argsort(-W_,1)[:,:4]; tw4=np.take_along_axis(W_,top,1); tw4/=tw4.sum(1,keepdims=True); print("bones",dict(zip(names,W_.sum(0).round().astype(int))))
q=lambda a,s,dt:base64.b64encode(np.round(np.clip(a*s,np.iinfo(dt).min,np.iinfo(dt).max)).astype(dt).tobytes()).decode()
Image.fromarray(im.astype(np.uint8)).save("t.jpg",quality=90)
json.dump(dict(n=n,p=q(p,30000,np.int16),p0=q(v,30000,np.int16),nn=q(N,127,np.int8),f=q(F,127,np.int8),C=q(C,1,np.uint8),mz=q(mz,255,np.uint8),J=Jt.tolist(),bi=base64.b64encode(top.astype(np.uint8).tobytes()).decode(),bw=q(tw4,255,np.uint8),mx=q(mixv,255,np.uint8),eyes=[[c0.tolist(),ax0.tolist()],[c1.tolist(),ax1.tolist()]],L=q(L,2000,np.uint8),tw=q(ss(1.05,1.5,g)*ss(.15,.22,p[:,1]),255,np.uint8),idx=base64.b64encode(t.astype(np.uint16).tobytes()).decode(),uv=q(uv%1.0000001,65535,np.uint16),img=base64.b64encode(open("t.jpg","rb").read()).decode()),open("d.json","w"))
I=Image.new("RGB",(1500,700),"white"); d=ImageDraw.Draw(I)
for K,(ax,ay,ox) in enumerate(((0,1,30),(1,2,780))):
    for i in range(0,n,2):
        cc=tuple(int(255*x) for x in colorsys.hsv_to_rgb(L[i]/.08*.8,1,.85)); x=ox+(p[i,ax]+.5)*650; y=680-(p[i,ay]+.5)*650
        d.rectangle([x,y,x+1,y+1],fill=cc)
        if i%16==0: d.line([x,y,x+F[i,ax]*16,y-F[i,ay]*16],fill="black")
I.save("g.png")
