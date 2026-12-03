const fs=require('fs'),p=require('path');const F=p.join(__dirname,'../../../instances/divided-world/ui/fonts/');
const faces=[['Anton',400,'Anton-Regular'],['Barlow Condensed',500,'BarlowCondensed-Medium'],['Barlow Condensed',600,'BarlowCondensed-SemiBold'],['Barlow Condensed',800,'BarlowCondensed-ExtraBold']];
const css=faces.map(([f,w,n])=>`@font-face{font-family:'${f}';font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(F+n+'.woff2').toString('base64')}) format('woff2')}`).join('\n');
fs.writeFileSync(p.join(__dirname,'ground-and-plates.html'),fs.readFileSync(p.join(__dirname,'ground-and-plates.src.html'),'utf8').replace('/*FONTS*/',css));
