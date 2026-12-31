"""Vibration modes of a completely free square and round plate (Kirchhoff, nu=0.3).
Writes modes.json with int16-packed shapes. Frequencies: f = lam/(2 pi L^2) * h*sqrt(E/(12 rho (1-nu^2))),
L = side (square) or radius (round)."""
import numpy as np, json, base64
from numpy.polynomial import legendre as L
from scipy.linalg import eigh
from scipy.special import jv, iv, jvp, ivp
from scipy.optimize import brentq
nu=0.3; N=32; M=240
x,w=L.leggauss(64)
def d(i,k): 
    c=np.zeros(N); c[i]=np.sqrt((2*i+1)/2); return L.legval(x,L.legder(c,k) if k else c)
P=[np.array([d(i,k) for i in range(N)]) for k in range(3)]
G=lambda a,b:(P[a]*w)@P[b].T
I00,I11,I22,I20=G(0,0),G(1,1),G(2,2),G(2,0)
out=[]
for px in (0,1):
  for py in (0,1):
    ix=np.arange(px,N,2); iy=np.arange(py,N,2)
    s=lambda A,i:A[np.ix_(i,i)]
    K=np.kron(s(I22,ix),s(I00,iy))+np.kron(s(I00,ix),s(I22,iy))+nu*(np.kron(s(I20,ix),s(I20,iy).T)+np.kron(s(I20,ix).T,s(I20,iy)))+2*(1-nu)*np.kron(s(I11,ix),s(I11,iy))
    e,v=eigh((K+K.T)/2)
    for k in range(M//2):
        out.append((4*np.sqrt(max(e[k],0)),px,py,v[:,k]))
out.sort(key=lambda t:t[0]); out=out[:M]
sq=np.array([o[0] for o in out]); sq[:3]=0
print('square',np.round(sq[3:12],3),'top',sq[-1])
def pack(a):
    a=np.asarray(a); q=np.round(a/np.abs(a).max(axis=1,keepdims=True)*32767).astype('<i2'); return base64.b64encode(q.tobytes()).decode()
# round plate
def bc(n,k):
    J,J1,J2=jv(n,k),k*jvp(n,k),k*k*jvp(n,k,2); s=np.exp(-k)
    I,I1,I2=iv(n,k)*s,k*ivp(n,k)*s,k*k*ivp(n,k,2)*s
    m=lambda w,w1,w2:w2+nu*(w1-n*n*w)
    return m(J,J1,J2),m(I,I1,I2),-k*k*J1-(1-nu)*n*n*(J1-J),k*k*I1-(1-nu)*n*n*(I1-I)
f=lambda k,n:(lambda a,b,c,e:a*e-b*c)(*bc(n,k))
R=np.linspace(0,1,257); kmax=np.sqrt(sq[-1]/4); rd=[]
for n in range(0,40):
    ks=np.arange(max(0.8,n*0.5),kmax,0.02); fv=np.array([f(k,n) for k in ks])
    for i in np.where(fv[1:]*fv[:-1]<0)[0]:
        k=brentq(f,ks[i],ks[i+1],args=(n,)); a,b,_,_=bc(n,k); C=-a/b
        rd.append((k*k,n,jv(n,k*R)+C*iv(n,k*R)*np.exp(-k)))
rd.sort(key=lambda t:t[0]); rd=[(0,0,np.ones(257)),(0,1,R)]+rd
print('round',[(round(r[0],3),r[1]) for r in rd[2:10]],len(rd))
json.dump(dict(sq=dict(lam=[round(float(v),4) for v in sq],px=[o[1] for o in out],py=[o[2] for o in out],n=N//2,c=pack([o[3] for o in out])),
 rd=dict(lam=[round(float(r[0]),4) for r in rd],n=[int(r[1]) for r in rd],s=257,c=pack([r[2] for r in rd]))),open('modes.json','w'),separators=(',',':'))
