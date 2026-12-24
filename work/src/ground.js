import * as THREE from 'three';
import { rng } from './data.js';
// Four tileable close-up patterns in one texture: R green grass, G dry grass, B soil and pebbles, A concrete. Each averages .5
export function detailTex(aniso){
  const S = 1024, out = new Uint8Array(S*S*4), r = rng(77), c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true });
  const wrap = (x, y, R, f) => { for (const a of [0, x < R ? S : x > S-R ? -S : null]) for (const b of [0, y < R ? S : y > S-R ? -S : null]) if (a !== null && b !== null) { g.save(); g.translate(x+a, y+b); f(); g.restore(); if (a === 0 && b === 0) continue; } };
  const grey = v => { v = Math.max(0, Math.min(255, v | 0)); return `rgb(${v},${v},${v})`; };
  const blades = (n, lo, hi, w, base, amp) => { for (let i = 0; i < n; i++) { const x = r()*S, y = r()*S, a = r()*6.283, l = lo+r()*(hi-lo), b = (r()-.5)*l*.5, t = i/n; g.strokeStyle = grey(base*(.35+.65*t)+amp*(r()-.35)); g.lineWidth = w*(.6+r()*.8); const ca = Math.cos(a), sa = Math.sin(a); wrap(x, y, hi, () => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(ca*l*.5-sa*b, sa*l*.5+ca*b, ca*l, sa*l); g.stroke(); }); } };
  const spots = (n, lo, hi, f) => { for (let i = 0; i < n; i++) { const x = r()*S, y = r()*S, q = lo+Math.pow(r(), 3)*(hi-lo), a = r()*3.14, e = .6+.4*r(), v = f(r()); wrap(x, y, hi*1.5, () => { g.fillStyle = v; g.beginPath(); g.ellipse(0, 0, q, q*e, a, 0, 6.3); g.fill(); }); } };
  const take = (k, con) => { const d = g.getImageData(0, 0, S, S).data; let m = 0; for (let i = 0; i < S*S; i++) m += d[i*4]; m /= S*S; for (let i = 0; i < S*S; i++) out[i*4+k] = Math.max(0, Math.min(255, 127.5+(d[i*4]-m)*con)); };
  const fill = v => { g.fillStyle = grey(v); g.fillRect(0, 0, S, S); };
  fill(40); blades(15000, 12, 34, 3, 135, 95); take(0, 1.15);
  fill(60); spots(500, 6, 40, v => `rgba(20,20,20,${.12+v*.2})`); blades(9000, 30, 95, 2.4, 140, 110); take(1, 1.1);
  fill(120); spots(2600, 8, 70, v => { const q = v > .5 ? 175 : 70; return `rgba(${q},${q},${q},.10)`; }); spots(9000, 1, 4, v => grey(70+v*120)); spots(700, 3, 15, v => grey(90+v*130)); blades(500, 10, 40, 1.8, 90, 140); take(2, 1);
  fill(128); spots(1500, 10, 90, v => { const q = v > .5 ? 165 : 95; return `rgba(${q},${q},${q},.07)`; }); spots(16000, .8, 2.4, v => grey(85+v*90)); take(3, 1);
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
export const noClass = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
export const GROUND = `{ float nw=uGOn*(1.-smoothstep(35.,170.,dc)); if(nw>.004){
  vec3 k=texture2D(uCls,vGuv).rgb; vec2 p1=vW.xz/2.7, p2=mat2(.8,.6,-.6,.8)*vW.xz/8.3; vec4 d=texture2D(uDet,p1)*.62+texture2D(uDet,p2)*.38; float mac=fbm(vW.xz*.55), e=(d.r+d.g-1.)*.35+(mac-.5)*.45;
  float gn=smoothstep(.3,.7,k.r+e), hd=k.g+(d.b-.5)*.18+(mac-.5)*.12, soil=smoothstep(.2,.4,hd), pave=smoothstep(.66,.74,hd), can=smoothstep(.3,.75,k.b+e*.5);
  vec3 tn=textureLod(map,vMapUv,3.6).rgb; float tl=dot(tn,vec3(.33)); tn=mix(vec3(tl),tn,.85); float tr=smoothstep(.03,.13,tl);
  vec3 grass=mix(mix(vec3(.36,.27,.13),tn*1.02,.5*tr),mix(vec3(.085,.135,.032),tn*vec3(.85,1.05,.7),.4*tr),gn);
  vec3 earth=mix(vec3(.23,.17,.11),tn*.9,.5*tr), conc=mix(vec3(.30,.285,.255),vec3(tl)*vec3(1.,.97,.9)*.8+.03,.35*tr);
  vec3 col=mix(grass,earth,soil); float det=mix(mix(d.g,d.r,gn),d.b,soil); vec3 lit=mix(vec3(.12,.082,.045),vec3(.075,.085,.03),gn*.55*smoothstep(.4,.65,mac)); float ca=can*(1.-pave)*.9; if(ca>.02&&dc<60.){ float lf=1.-smoothstep(22.,60.,dc); vec3 lc=vec3(0.); float la=0.; for(int L=0;L<3;L++){ vec2 q=(L==0?vW.xz:L==1?mat2(.6,.8,-.8,.6)*vW.xz:mat2(-.28,.96,-.96,-.28)*vW.xz)*(9.+2.*float(L)), ic=floor(q); float h1=h21(ic+float(L)*17.), h2=h21(ic+51.), an=h1*6.283; vec2 r=q-ic-.5-(vec2(h2,h21(ic+83.))-.5)*.35; r=mat2(cos(an),sin(an),-sin(an),cos(an))*r; float g=length(r*vec2(1.,2.1+h2)), aa=fwidth(q.x)+fwidth(q.y); float m=(1.-smoothstep(.40-aa*.5,.42+aa*.5,g))*step(.30,h1)/(1.+aa*.8); vec3 t=mix(mix(vec3(.30,.17,.07),vec3(.42,.31,.15),h2),vec3(.16,.09,.05),step(.72,h21(ic+7.))); lc=mix(lc,t*(.75+.5*r.x+.25*h1),m); la=max(la,m); } lit=mix(lit,lc,la*lf*.85*smoothstep(.2,.55,mac+.12)); }
  col=mix(col,lit,ca); det=mix(det,d.g*.5+d.b*.5,ca);
  col=mix(col,conc,pave); det=mix(det,.5+(d.a-.5)*.55,pave);
  col*=(.32+1.36*det)*(.84+.32*mac); diffuseColor.rgb=mix(diffuseColor.rgb,col,nw); } }`;
