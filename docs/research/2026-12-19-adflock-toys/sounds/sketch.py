import numpy as np, wave
SR=44100
def env(n,att,dec):
    t=np.arange(n)/SR; return np.minimum(t/att,1)*np.exp(-t/dec)
def bell(f,dur,dec,ratios=(1,2.76,5.4,8.93),amps=(1,.5,.25,.12)):
    n=int(SR*dur); t=np.arange(n)/SR; s=np.zeros(n)
    for r,a in zip(ratios,amps): s+=a*np.sin(2*np.pi*f*r*t)*np.exp(-t/(dec/(r**.5)))
    return s*np.minimum(t/0.002,1)
def fm(f,dur,dec,idx=2.0):
    n=int(SR*dur); t=np.arange(n)/SR; m=idx*np.exp(-t/(dec*.6))*np.sin(2*np.pi*f*2*t)
    return np.sin(2*np.pi*f*t+m)*env(n,0.004,dec)
def card(s):
    s=s/np.max(np.abs(s))*0.85; s=np.tanh(s*1.2)
    s2=s[:len(s)//2*2].reshape(-1,2).mean(1); s2=np.round(s2*127)/127; return np.repeat(s2,2)
def save(name,s):
    s=card(s); d=(s*32767).astype('<i2')
    with wave.open(name,'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(d.tobytes())
def pad(s,n): return np.pad(s,(0,max(0,n-len(s))))[:n]
# "chord": a bright FM major chord struck at once, with a short strum
n=int(SR*1.3); c=np.zeros(n)
for i,f in enumerate([392,493.9,587.3,784]):
    o=int(SR*0.012*i); c[o:]+=pad(fm(f,1.3,0.45,2.4),n-o)*(1-.1*i)
save('alert-chord.wav',c)
# "ding": one bell strike, a high glassy partial set
save('alert-ding.wav',bell(1318.5,1.0,0.35)+0.3*bell(2637,1.0,0.15))
# "chimes": a falling four-note arpeggio of bells
n=int(SR*1.6); ch=np.zeros(n)
for i,f in enumerate([1568,1318.5,1046.5,784]):
    o=int(SR*0.11*i); ch[o:]+=pad(bell(f,1.4,0.5),n-o)*(0.9**i)
save('alert-chimes.wav',ch)
# "critical stop": a dull low double thunk, the error pop-up
n=int(SR*0.6); e=np.zeros(n)
for i,f in enumerate([220,164.8]):
    o=int(SR*0.09*i); e[o:]+=pad(fm(f,0.5,0.12,3.0),n-o)
save('alert-error.wav',e)
