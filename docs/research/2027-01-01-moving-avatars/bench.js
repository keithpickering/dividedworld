/* A measuring page's script, not product code: splitting a GIF, APNG or animated WebP into one-frame files, cutting, encoding, putting together, checking against Chromium's ImageDecoder (truth), and judging flashes. README.md says what it found. */
// split → native decode → composite → crop → dirty rect → wasm encode → mux
const enc=s=>[...s].map(c=>c.charCodeAt(0));const u16=(b,a)=>b[a]|b[a+1]<<8;
function splitGif(b){const w=u16(b,6),h=u16(b,8);let p=13;const gct=b[10]&128?3*2**((b[10]&7)+1):0;const head=b.slice(0,13+gct);p+=gct;const out=[];let gce=null;
 while(p<b.length&&b[p]!==0x3b){if(b[p]===0x21){const s=p,l=b[p+1];p+=2;while(b[p])p+=b[p]+1;p++;if(l===0xf9)gce=b.slice(s,p)}
 else if(b[p]===0x2c){const s=p;const x=u16(b,p+1),y=u16(b,p+3),fw=u16(b,p+5),fh=u16(b,p+7);p+=10;if(b[s+9]&128)p+=3*2**((b[s+9]&7)+1);p++;while(b[p])p+=b[p]+1;p++;
 const im=b.slice(s,p);im[1]=im[2]=im[3]=im[4]=0;const hd=head.slice();hd[6]=fw&255;hd[7]=fw>>8;hd[8]=fh&255;hd[9]=fh>>8;
 const d=gce?(gce[3]>>2)&7:0;let ms=gce?u16(gce,4)*10:100;if(ms<20)ms=100;out.push({x,y,w:fw,h:fh,ms,dispose:d,blob:new Blob([hd,gce??new Uint8Array(),im,new Uint8Array([0x3b])],{type:'image/gif'})});gce=null}else break}
 return {w,h,frames:out}}
function mux(W,H,fr,alpha){const parts=[];const u24=n=>[n&255,n>>8&255,n>>16&255],u32=n=>[...u24(n),n>>>24];
 const chunk=(k,d)=>{parts.push(new Uint8Array([...enc(k),...u32(d.length)]),d);if(d.length&1)parts.push(new Uint8Array(1))};
 chunk('VP8X',new Uint8Array([2|(alpha?16:0),0,0,0,...u24(W-1),...u24(H-1)]));chunk('ANIM',new Uint8Array(6));
 for(const f of fr){let b=f.bytes,o=12;const keep=[];while(o<b.length){const k=String.fromCharCode(...b.slice(o,o+4)),s=b[o+4]|b[o+5]<<8|b[o+6]<<16,e=o+8+s+(s&1);if(k==='ALPH'||k==='VP8 '||k==='VP8L')keep.push(b.slice(o,e));o=e}
 const n=keep.reduce((a,c)=>a+c.length,16),d=new Uint8Array(n);d.set([...u24(f.x/2),...u24(f.y/2),...u24(f.w-1),...u24(f.h-1),...u24(f.ms),2]);let q=16;for(const k of keep){d.set(k,q);q+=k.length}chunk('ANMF',d)}
 const n=parts.reduce((a,c)=>a+c.length,4);return new Blob([new Uint8Array([...enc('RIFF'),...u32(n),...enc('WEBP')]),...parts],{type:'image/webp'})}
window.run=async(bytes,width,quality,opts={})=>{const t0=performance.now();const g=splitGif(new Uint8Array(bytes));const t1=performance.now();
 const full=new OffscreenCanvas(g.w,g.h),fc=full.getContext('2d',{willReadFrequently:true});
 const cw=Math.min(g.w,g.h*1),ch=Math.min(g.h,cw*2),W=width||cw,H=Math.round(W*ch/cw);const out=new OffscreenCanvas(W,H),oc=out.getContext('2d',{willReadFrequently:true});oc.imageSmoothingQuality='high';
 let prev=null,dec=0,encT=0,alpha=false;const fr=[];let undo=null;
 for(const f of g.frames){let t=performance.now();const bm=await createImageBitmap(f.blob);if(f.dispose===3)undo=fc.getImageData(0,0,g.w,g.h);fc.drawImage(bm,f.x,f.y);bm.close();
 oc.clearRect(0,0,W,H);oc.drawImage(full,(g.w-cw)/2,0,cw,ch,0,0,W,H);const d=oc.getImageData(0,0,W,H);dec+=performance.now()-t;
 if(f.dispose===2)fc.clearRect(f.x,f.y,f.w,f.h);else if(f.dispose===3)fc.putImageData(undo,0,0);
 let x0=0,y0=0,x1=W,y1=H;if(prev){const a=new Uint32Array(prev.data.buffer),b=new Uint32Array(d.data.buffer);x0=W;y0=H;x1=0;y1=0;for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++)if(a[i]!==b[i]){if(x<x0)x0=x;if(x>=x1)x1=x+1;if(y<y0)y0=y;if(y>=y1)y1=y+1}
  if(x1===0){fr.at(-1).ms+=f.ms;continue}x0&=~1;y0&=~1}
 prev=d;t=performance.now();const part=oc.getImageData(x0,y0,x1-x0,y1-y0);
 for(let i=3;i<d.data.length&&!alpha;i+=4)if(d.data[i]<255)alpha=true;
 const bytes=new Uint8Array(await window.encode(part,quality==='ll'?{lossless:1,method:opts.method??4}:{quality,method:opts.method??4}));encT+=performance.now()-t;fr.push({x:x0,y:y0,w:x1-x0,h:y1-y0,ms:f.ms,bytes})}
 const blob=mux(W,H,fr,alpha);let ok='?';const img=new Image();img.src=URL.createObjectURL(blob);try{await img.decode();ok=img.naturalWidth+'x'+img.naturalHeight}catch{ok='BAD'}
 let count=null;if(window.ImageDecoder){const d=new ImageDecoder({data:await blob.arrayBuffer(),type:'image/webp'});await d.tracks.ready;await d.completed;count=d.tracks.selectedTrack.frameCount;for(let i=0;i<count;i++)await d.decode({frameIndex:i})}
 return{src:g.w+'x'+g.h,n:g.frames.length,kept:fr.length,ok,count,kb:Math.round(blob.size/1024),split:Math.round(t1-t0),dec:Math.round(dec),enc:Math.round(encT),total:Math.round(performance.now()-t0),heap:Math.round(performance.memory.usedJSHeapSize/1e6)}}
const u32b=(b,a)=>((b[a]<<24)|(b[a+1]<<16)|(b[a+2]<<8)|b[a+3])>>>0,u32l=(b,a)=>(b[a]|b[a+1]<<8|b[a+2]<<16)+b[a+3]*2**24,u24l=(b,a)=>b[a]|b[a+1]<<8|b[a+2]<<16;
const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n});const crc=b=>{let c=~0;for(const x of b)c=T[(c^x)&255]^(c>>>8);return~c>>>0};
const be=n=>[n>>>24,n>>16&255,n>>8&255,n&255];const pc=(k,d)=>{const t=new Uint8Array(4+d.length);t.set(enc(k));t.set(d,4);const o=new Uint8Array(d.length+12);o.set(be(d.length));o.set(t,4);o.set(be(crc(t)),8+d.length);return o};
function splitPng(b){let p=8,ih,pre=[],out=[],cur=null,act=false;while(p<b.length){const n=u32b(b,p),k=String.fromCharCode(...b.slice(p+4,p+8)),d=b.slice(p+8,p+8+n);p+=12+n;
 if(k==='IHDR')ih=d;else if(k==='acTL')act=true;else if(k==='PLTE'||k==='tRNS')pre.push(pc(k,d));else if(k==='fcTL'){cur={w:u32b(d,4),h:u32b(d,8),x:u32b(d,12),y:u32b(d,16),ms:1000*(d[20]<<8|d[21])/((d[22]<<8|d[23])||100),dispose:d[24]+1,blend:d[25],data:[]};out.push(cur)}else if(k==='IDAT'){cur?.data.push(d)}else if(k==='fdAT')cur.data.push(d.slice(4))}
 return{w:u32b(ih,0),h:u32b(ih,4),frames:out.map(f=>{const h=ih.slice();h.set(be(f.w));h.set(be(f.h),4);return{...f,ms:Math.round(f.ms)||100,blob:new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),pc('IHDR',h),...pre,...f.data.map(d=>pc('IDAT',d)),pc('IEND',new Uint8Array())],{type:'image/png'})}})}}
function splitWebp(b){let p=12,W,H,out=[];while(p<b.length){const k=String.fromCharCode(...b.slice(p,p+4)),n=u32l(b,p+4),s=p+8;if(k==='VP8X'){W=u24l(b,s+4)+1;H=u24l(b,s+7)+1}
 if(k==='ANMF'){const w=u24l(b,s+6)+1,h=u24l(b,s+9)+1,sub=b.slice(s+16,s+n);const al=String.fromCharCode(...sub.slice(0,4))==='ALPH';const x=al?new Uint8Array([...enc('VP8X'),10,0,0,0,16,0,0,0,w-1&255,w-1>>8,0,h-1&255,h-1>>8,0]):new Uint8Array();const t=4+x.length+sub.length;
 out.push({x:2*u24l(b,s),y:2*u24l(b,s+3),w,h,ms:u24l(b,s+12)||100,dispose:b[s+15]&1?2:1,blend:b[s+15]&2?0:1,blob:new Blob([new Uint8Array([...enc('RIFF'),t&255,t>>8&255,t>>16&255,0,...enc('WEBP')]),x,sub],{type:'image/webp'})})}p=s+n+(n&1)}return{w:W,h:H,frames:out}}
window.split=b=>b[0]===71?splitGif(b):b[0]===137?splitPng(b):splitWebp(b);
// reference check: composited frames vs the browser's own ImageDecoder
window.truth=async(bytes,type)=>{const b=new Uint8Array(bytes),g=split(b);const full=new OffscreenCanvas(g.w,g.h),c=full.getContext('2d',{willReadFrequently:true});const d=new ImageDecoder({data:bytes,type});await d.tracks.ready;await d.completed;const N=d.tracks.selectedTrack.frameCount;let worst=0,ms=0;const q=new OffscreenCanvas(g.w,g.h),qc=q.getContext('2d',{willReadFrequently:true});let undo;
 for(let i=0;i<g.frames.length;i++){const f=g.frames[i];const bm=await createImageBitmap(f.blob);if(f.dispose===3)undo=c.getImageData(0,0,g.w,g.h);if(f.blend===0)c.clearRect(f.x,f.y,f.w,f.h);c.drawImage(bm,f.x,f.y);const r=await d.decode({frameIndex:i});ms+=Math.abs(r.image.duration/1000-f.ms);qc.clearRect(0,0,g.w,g.h);qc.drawImage(r.image,0,0);r.image.close();const A=c.getImageData(0,0,g.w,g.h).data,B=qc.getImageData(0,0,g.w,g.h).data;let bad=0;for(let j=0;j<A.length;j++)if(Math.abs(A[j]-B[j])>3)bad++;worst=Math.max(worst,bad/A.length);if(f.dispose===2)c.clearRect(f.x,f.y,f.w,f.h);else if(f.dispose===3)c.putImageData(undo,0,0)}
 return{frames:g.frames.length,N,worst:+worst.toFixed(4),msDiff:ms}}
window.flash=async(bytes)=>{const g=split(new Uint8Array(bytes));const N=24;const full=new OffscreenCanvas(g.w,g.h),c=full.getContext('2d',{willReadFrequently:true}),s=new OffscreenCanvas(N,N),sc=s.getContext('2d',{willReadFrequently:true});let undo;const F=[];const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};
 for(const f of g.frames){const bm=await createImageBitmap(f.blob);if(f.dispose===3)undo=c.getImageData(0,0,g.w,g.h);if(f.blend===0)c.clearRect(f.x,f.y,f.w,f.h);c.drawImage(bm,f.x,f.y);sc.fillStyle='#fff';sc.fillRect(0,0,N,N);sc.imageSmoothingQuality='high';sc.drawImage(full,0,0,N,N);const d=sc.getImageData(0,0,N,N).data;F.push({ms:f.ms,l:Float64Array.from({length:N*N},(_,i)=>.2126*lin(d[i*4])+.7152*lin(d[i*4+1])+.0722*lin(d[i*4+2]))});if(f.dispose===2)c.clearRect(f.x,f.y,f.w,f.h);else if(f.dispose===3)c.putImageData(undo,0,0)}
 const total=F.reduce((a,f)=>a+f.ms,0),loops=Math.ceil(2000/total)+1;const at=[];let t=0;for(let L=0;L<loops;L++)for(const f of F){at.push([t,f.l]);t+=f.ms}
 // same-direction area per frame; a screen-level change is >=25% of cells turning the same way at once
 const ext=at[0][1].slice(),dir=new Int8Array(N*N);const ev=[];let peak=0;for(const [t,l] of at){let up=0,dn=0;for(let i=0;i<N*N;i++){const v=l[i],d=v-ext[i];if(dir[i]&&Math.sign(d)===dir[i])ext[i]=v;else if(Math.abs(d)>=.1&&Math.min(v,ext[i])<.8){dir[i]=Math.sign(d);ext[i]=v;d>0?up++:dn++}}
  up/=N*N;dn/=N*N;peak=Math.max(peak,up,dn);for(const [a,s] of [[up,1],[dn,-1]])if(a>=.25&&ev.at(-1)?.[1]!==s)ev.push([t,s])}
 let bad=false;for(let k=6;k<ev.length;k++)if(ev[k][0]-ev[k-6][0]<=1000)bad=true;return bad+" peak "+peak.toFixed(2)+" events "+ev.length+" ms "+total}
