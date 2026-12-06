# Prototype (2026-12-05), a record: composites the layers in linear light and prints the difference from the direct render.
# Run: python -I composite.py <out-dir-of-render_layers> <sheet.png>   (numpy and pillow)
import numpy as np, sys
from PIL import Image
d=sys.argv[1]
def load(p):
    a=np.asarray(Image.open(p)).astype(np.float64); a/= 65535 if a.max()>255 else 255; return a
def lin(c): return np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=0.0031308,c*12.92,1.055*c**(1/2.4)-0.055)
def hexlin(h): return lin(np.array([int(h[i:i+2],16)/255 for i in (1,3,5)]))
def comp(f,wc,rc):
    W=load(f'{d}/wrap{f}.png');R=load(f'{d}/rib{f}.png');G=load(f'{d}/gloss{f}.png')
    cw=hexlin(wc)*2*lin(W[...,:3])*W[...,3:]; cr=hexlin(rc)*2*lin(R[...,:3])*R[...,3:]
    a=R[...,3:]+(1-R[...,3:])*W[...,3:]
    p=cr+(1-R[...,3:])*cw+lin(G[...,:3])*G[...,3:]
    out=srgb(p/np.maximum(a,1e-6)); return np.concatenate([out,a],-1)
outs=[]
for f in (0,4):
    c=comp(f,'#1f8a3c','#f4f1e8'); r=load(f'{d}/ref{f}.png')
    m=r[...,3]>0.99
    diff=np.abs(c[...,:3]-r[...,:3])[m]*255
    print(f'frame {f}: mean diff {diff.mean():.2f}/255, p99 {np.percentile(diff,99):.1f}, max {diff.max():.0f}')
    outs+= [r,c]
for w,rr in (('#6a2fb8','#ffd23f'),('#ff6fae','#2fb8d8'),('#1f3fd6','#d01818')): outs.append(comp(0,w,rr))
row=np.concatenate(outs,1)
def onbg(bg):
    b=np.array(bg)/255; return ((row[...,:3]*row[...,3:]+b*(1-row[...,3:]))*255).astype(np.uint8)
Image.fromarray(np.concatenate([onbg((255,255,255)),onbg((17,17,17))],0)).save(sys.argv[2])
