import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { D, N, CH, NC, hAt, nAt, surfAt, rng } from './data.js';
import { detailTex, noClass, GROUND } from './ground.js';
// true when the polygon's winding agrees with the wanted outward normal
const faces = (q, n) => { const a = q[0], b = q[1], c = q[2], ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2]; return (uy*vz-uz*vy)*n[0]+(uz*vx-ux*vz)*n[1]+(ux*vy-uy*vx)*n[2] > 0; };
// +1 if a flat [x,z,...] outline runs so that (dz,-dx) points outwards, else -1
const turn = p => { let a = 0; const n = p.length; for (let i = 0; i < n; i += 2) { const j = (i+2)%n; a += p[i]*p[j+1]-p[j]*p[i+1]; } return a > 0 ? 1 : -1; };
const lerp = (a, b, t) => a+(b-a)*t; const V = { x: 0, y: 1, z: 0 };
export const U = { cam: { value: new THREE.Vector3() }, time: { value: 0 }, night: { value: 0 }, near: { value: 130 } };
const NOISE = `
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.5+vn(p*2.3+7.)*.27+vn(p*5.1+3.)*.15+vn(p*11.)*.08; }`;
// Adds world position + a snippet run after the map lookup
function patch(m, frag, key, vert = ''){
  m.onBeforeCompile = s => {
    s.uniforms.uNight = U.night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;' + vert);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uNight;' + NOISE).replace('#include <map_fragment>', '#include <map_fragment>\n{ float dc=distance(vW,cameraPosition);\n' + frag + '\n}');
  };
  m.customProgramCacheKey = () => key; return m;
}
const TERR = `float lm=dot(diffuseColor.rgb,vec3(.33)), st=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)); float nr=exp(-dc*.0035); float pv=(1.-smoothstep(.03,.16,st/(lm+.12)*.4))*smoothstep(.16,.42,lm); pv=max(pv,smoothstep(.0,.03,diffuseColor.b-diffuseColor.r)*smoothstep(.07,.2,lm)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.92,.84)*lm*.56+.035,pv*.85*nr); diffuseColor.rgb*=1.-.22*smoothstep(.35,.8,lm)*nr; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.075,.042),(1.-smoothstep(.0,.06,lm))*.6*nr);
 float f=exp(-dc*.012), g=exp(-dc*.0025); float a=fbm(vW.xz*1.7), b=fbm(vW.xz*.31+9.), c=vn(vW.xz*vec2(23.,21.))*vn(vW.xz*7.3);
 float gr=smoothstep(0.,.12,diffuseColor.g-max(diffuseColor.r,diffuseColor.b)+.05);
 diffuseColor.rgb*=mix(1.,.62+.62*a+.35*c,f*.85)*mix(1.,.86+.28*b,g);
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*mix(vec3(1.05,.99,.88),vec3(.9,1.06,.82),gr),f*.6);`;
const ROOF = `float f=exp(-dc*.02); diffuseColor.rgb=mix(diffuseColor.rgb,vRC,step(0.,vRC.r)*(.25+.55*exp(-dc*.004))); float r=fract(vRow*3.6); float t=floor(vRow*3.6); float s=h21(vec2(floor(vCol*2.6+h21(vec2(t,3.))*4.),t));
 diffuseColor.rgb=mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb,vec3(.33))), .1)*mix(1.,(.8+.36*s)*(.72+.28*smoothstep(0.,.16,r)),f*.8);`;
const lod = [2, 4, 8, 16], idx = [];
function gridIndex(n){ // n vertices per side + skirt ring
  const a = []; for (let j = 0; j < n-1; j++) for (let i = 0; i < n-1; i++) { const k = j*n+i; a.push(k, k+n, k+1, k+1, k+n, k+n+1); }
  const b = n*n, ring = []; for (let i = 0; i < n; i++) ring.push(i); for (let i = 1; i < n; i++) ring.push(i*n+n-1); for (let i = n-2; i >= 0; i--) ring.push((n-1)*n+i); for (let i = n-2; i > 0; i--) ring.push(i*n);
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i+1) % ring.length], r = b+i, s = b+(i+1) % ring.length; a.push(p, q, r, q, s, r); }
  return { ring, index: new THREE.BufferAttribute(new Uint16Array(a), 1) };
}
export class Scenery {
  constructor(scene, quality){
    this.scene = scene; this.q = quality; this.chunks = []; this.want = new Map(); this.tiles = new Map(); this.loading = 0;
    for (const s of lod) idx.push(gridIndex(CH / s + 1));
    this.carQ = []; this.seen = new Set();
    this.asphalt = patch(new THREE.MeshStandardMaterial({ color: 0x6b6a67, roughness: .93, metalness: 0, vertexColors: false }), `float f=exp(-dc*.03); float a=fbm(vW.xz*.23), b, p=smoothstep(.62,.64,vn(vW.xz*.09+40.)); float cr=abs(fbm(vW.xz*.9)-.5)+.03*vn(vW.xz*6.); vec2 lp=mod(vW.xz,48.); float f2=exp(-dc*.085); b=mix(.5,vn(lp*46.)*.45+vn(lp*97.)*.55,.75); b+=.55*f2*smoothstep(.80,.95,vn(lp*61.+9.))-.35*f2*smoothstep(.78,.95,vn(lp*53.+31.));
      float ck=0.; if(dc<70.){ vec2 q=vW.xz/vec2(6.5,5.2)+vec2(vn(vW.xz*.45),vn(vW.zx*.45+9.))*.35+(vn(vW.xz*3.1)-.5)*.035; vec2 ip=floor(q), fp=q-ip, mr=vec2(0.); float md=9.; vec2 mg=vec2(0.); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j), o=vec2(h21(ip+g),h21(ip+g+37.)), r=g+o-fp; float dd=dot(r,r); if(dd<md){ md=dd; mr=r; mg=g; } }
       float e1=9.; vec2 id=vec2(0.); for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j), o=vec2(h21(ip+g),h21(ip+g+37.)), r=g+o-fp; if(dot(mr-r,mr-r)>1e-5){ float ed=dot(.5*(mr+r),normalize(r-mr)); if(ed<e1){ e1=ed; id=floor((ip+mg)+(ip+g)); } } }
       float w=e1*5.8, seal=step(.6,h21(id+5.)), on=step(.5,h21(id+11.))*smoothstep(.42,.6,vn(vW.xz*.045+3.)), px=max(fwidth(vW.x)+fwidth(vW.z),.002)*.6, hw=mix(.006,.035,seal); ck=on*(1.-smoothstep(hw,hw+px,w))*clamp(hw*2./px,0.,1.)*mix(.8,.75,seal)*(1.-smoothstep(30.,70.,dc)); }
      diffuseColor.rgb*=(.8+.42*a)*(1.-.12*p)*mix(1.,.80+.40*b,f)*mix(1.,.55,ck);`, 'asph');
    this.concrete = patch(new THREE.MeshStandardMaterial({ color: 0x9b968b, roughness: .95, side: THREE.DoubleSide }), `float a=fbm(vW.xz*.7), b=vn(vW.xz*27.); diffuseColor.rgb*=(.82+.3*a)*(.93+.14*b);`, 'conc');
    this.walk = patch(new THREE.MeshStandardMaterial({ color: 0x9b968b, roughness: .95, side: THREE.DoubleSide }), `float a=fbm(vW.xz*.7), b=vn(vW.xz*27.); vec2 lp=mod(vW.xz,48.); float gs=length(vec2(dFdx(vAl),dFdy(vAl))), gw=length(vec4(dFdx(vW.xz),dFdy(vW.xz))); float t=vAl/1.52, sl=floor(t+.5), j=abs(t+.5-floor(t+.5)-.5+.0)*1.52; j=abs(fract(t+.5)-.5)*1.52; float ok=step(gs,gw*1.05)*step(gw*.02,gs);
      diffuseColor.rgb*=(.82+.3*a)*(.90+.10*b+.10*vn(lp*71.))*(1.+ok*(h21(vec2(sl,7.))-.5)*.16); diffuseColor.rgb*=1.-ok*.5*(1.-smoothstep(.008,.014+gs*1.2,j))*clamp(.03/max(gs,1e-4),0.,1.);`, 'walk');
    { const f = this.walk.onBeforeCompile; this.walk.onBeforeCompile = s => { f(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float al; varying float vAl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAl=al;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAl;'); }; }
    this.drive = patch(new THREE.MeshStandardMaterial({ color: 0xa8a297, roughness: .95, side: THREE.DoubleSide }), `float a=fbm(vW.xz*.5), b=vn(vW.xz*25.); diffuseColor.rgb*=(.78+.34*a)*(.94+.12*b);`, 'driv');
    this.dirt = patch(new THREE.MeshLambertMaterial({ color: 0xa08a68, transparent: true, depthWrite: false }), `float a=fbm(vW.xz*.35), b=fbm(vW.xz*3.1), c=vn(vW.xz*19.); diffuseColor.rgb*=(.66+.5*a)*(.8+.3*b)*(.88+.22*c); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.27,.13),smoothstep(.55,.8,b)*.45); diffuseColor.a=.38+.42*smoothstep(.25,.7,a*.6+b*.4);`, 'dirt');
    this.edgeM = new THREE.MeshStandardMaterial({ color: 0x6a655c, roughness: 1, side: THREE.DoubleSide });
    this.paint = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), `diffuseColor.rgb*=.72+.4*vn(vW.xz*9.);`, 'paint');
    this.wall = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, side: THREE.DoubleSide }), `float f=exp(-dc*.04); float n=vn(vec2(vW.x+vW.z,vW.y)*14.); float sd=step(.5,h21(floor(vColor.rg*400.))); float ln=fract(vW.y*5.2); diffuseColor.rgb*=mix(1.,mix(1.,.80+.2*smoothstep(0.,.14,ln)+.05*ln,sd),exp(-dc*.022)); diffuseColor.rgb*=mix(1.,.93+.12*n,f)*(.9+.1*vn(vW.xz*.4+vW.y));`, 'wall');
    this.trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
    this.stone = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide }), `vec3 wn=normalize(cross(dFdx(vW),dFdy(vW))); float u=dot(vW.xz,normalize(vec2(-wn.z,wn.x))), bk=step(vColor.g,.2), hh=mix(.17,.075,bk), ww=mix(.38,.21,bk), row=floor(vW.y/hh), uu=u/ww+h21(vec2(row,3.))*.8; vec2 cell=vec2(floor(uu),row), q=vec2(fract(uu),fract(vW.y/hh)); float k=h21(cell), m=min(min(q.x,1.-q.x)*ww,min(q.y,1.-q.y)*hh); float mort=1.-smoothstep(.004,.010+dc*.0012,m), fd=exp(-dc*.025);
      diffuseColor.rgb*=mix(1.,.62+.75*k,fd)*(.85+.3*vn(vec2(u,vW.y)*22.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.37,.33)*mix(.55,1.,bk),mort*fd*.8);`, 'stone');
    this.glass = new THREE.MeshStandardMaterial({ color: 0x222c34, roughness: .08, metalness: .35, envMapIntensity: 1.5, vertexColors: true });
    this.glass.onBeforeCompile = s => { s.uniforms.uNight = U.night; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float lit; attribute vec2 huv; varying float vL; varying vec2 vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=lit; vH=huv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vL; varying vec2 vH; uniform float uNight; float gFab;').replace('#include <map_fragment>', `#include <map_fragment>
      { float r=fract(vL), q=fract(r*7.3), cov=0., sh=1.; if(r<.36){ float w=.16+.2*q, e=min(vH.x,1.-vH.x); cov=smoothstep(w+.01,w-.01,e); sh=.72+.28*sin(vH.x*62.); } else if(r<.74){ float d=1.-(.25+.75*q); cov=smoothstep(d-.01,d+.01,vH.y); sh=.78+.22*smoothstep(.15,.5,abs(fract(vH.y*22.)-.5)*2.); }
        gFab=cov; vec3 f=mix(vec3(.50,.47,.41),vec3(.62,.62,.60),fract(q*5.)); diffuseColor.rgb=mix(diffuseColor.rgb*(.6+.8*vH.y),f*sh*.62,cov*.9); }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.72,.38)*floor(vL+.001)*uNight*(1.5-.75*gFab)*(.7+.3*vH.y);'); };
  }
  setBase(quads, far){ this.base = quads; this.farTex = far; }
  init(){
    this.noCls = noClass(); this.det = { value: detailTex(this.aniso) };
    const byC = Array.from({ length: 256 }, () => []);
    for (const b of D.build) { const i = Math.floor((b.c[0]+D.half)/CH), j = Math.floor((b.c[1]+D.half)/CH); if (i >= 0 && j >= 0 && i < 16 && j < 16) byC[j*16+i].push(b); }
    for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
      const k = j*NC+i, q = this.base[(j >> 3)*2 + (i >> 3)], t = q.clone(); t.repeat.set(1/8, 1/8); t.offset.set((i & 7)/8, (7-(j & 7))/8); t.needsUpdate = true;
      const terr = patch(new THREE.MeshLambertMaterial({ map: t }), TERR+GROUND, 'terr'), gu = { cls: { value: this.noCls }, on: { value: 0 } }, f0 = terr.onBeforeCompile;
      terr.onBeforeCompile = s => { f0(s); s.uniforms.uCls = gu.cls; s.uniforms.uGOn = gu.on; s.uniforms.uDet = this.det; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGuv=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGuv; uniform sampler2D uCls, uDet; uniform float uGOn;'); };
      const roof = new THREE.MeshStandardMaterial({ map: t, roughness: .95, side: THREE.DoubleSide });
      patch(roof, ROOF, 'roof'); const f = roof.onBeforeCompile;
      roof.onBeforeCompile = s => { f(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rc; attribute vec3 rk; varying vec3 vRC; varying float vRow; varying float vCol;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRow=rc.x; vCol=rc.y; vRC=rk;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRC; varying float vRow; varying float vCol;'); };
      const c = { gu, k, i, j, x: -D.half + (i+.5)*CH, z: -D.half + (j+.5)*CH, terr, roof, low: t, geo: [], lod: -1, b: byC[k], mesh: null, roads: null, shell: null, detail: null };
      this.chunks.push(c);
    }
    this.water(); this.far();
  }
  terrGeo(c, L){
    if (c.geo[L]) return c.geo[L];
    const s = lod[L], n = CH/s+1, st = s/2, { ring, index } = idx[L], T = n*n+ring.length, p = new Float32Array(T*3), nm = new Float32Array(T*3), uv = new Float32Array(T*2), i0 = c.i*216, j0 = c.j*216, H = D.H, M = D.mask, o = V;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const gi = i0+i*st, gj = j0+j*st, q = gj*N+gi; let y = H[q];
      if (L === 0) { if (M[q] & 3) y -= .2; }
      else if (L === 1) { let cv = 0, m = y; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const jj = gj+a, ii = gi+b; if (jj < 0 || ii < 0 || jj >= N || ii >= N) continue; const r = jj*N+ii; if (M[r] & 3) cv = 1; if (H[r] < m) m = H[r]; } if (cv) y = m - .45; }
      nAt(gi*2-D.half, gj*2-D.half, o, s);
      p[k*3] = i*s-CH/2; p[k*3+1] = y; p[k*3+2] = j*s-CH/2; nm[k*3] = o.x; nm[k*3+1] = o.y; nm[k*3+2] = o.z; uv[k*2] = i/(n-1); uv[k*2+1] = 1-j/(n-1);
    }
    const d = 1 + L*4; ring.forEach((r, i) => { const k = n*n+i; for (let a = 0; a < 3; a++) { p[k*3+a] = p[r*3+a]; nm[k*3+a] = nm[r*3+a]; } p[k*3+1] -= d; uv[k*2] = uv[r*2]; uv[k*2+1] = uv[r*2+1]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index); g.computeBoundingSphere();
    return c.geo[L] = g;
  }
  drape(xy, ind, c, lift){
    const n = xy.length/2, p = new Float32Array(n*3), nm = new Float32Array(n*3);
    for (let i = 0; i < n; i++) { const x = xy[i*2]/100, z = xy[i*2+1]/100; p[i*3] = x; p[i*3+2] = z; p[i*3+1] = hAt(x+c.x, z+c.z)+lift; nAt(x+c.x, z+c.z, V); nm[i*3] = V.x; nm[i*3+1] = V.y; nm[i*3+2] = V.z; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nm, 3)); g.setIndex(new THREE.BufferAttribute(ind, 1)); return g;
  }
  wallStrip(a, c, top, bot){
    const n = a.length/4, p = new Float32Array(n*12), nm = new Float32Array(n*12), ix = new Uint32Array(n*6);
    for (let i = 0; i < n; i++) {
      const x0 = a[i*4]/100, z0 = a[i*4+1]/100, x1 = a[i*4+2]/100, z1 = a[i*4+3]/100, h0 = hAt(x0+c.x, z0+c.z), h1 = hAt(x1+c.x, z1+c.z), l = Math.hypot(x1-x0, z1-z0) || 1, nx = -(z1-z0)/l, nz = (x1-x0)/l;
      p.set([x0, h0+top, z0, x1, h1+top, z1, x1, h1+bot, z1, x0, h0+bot, z0], i*12); for (let k = 0; k < 4; k++) nm.set([nx*.8, .6, nz*.8], i*12+k*3); ix.set([0, 1, 2, 0, 2, 3].map(v => v+i*4), i*6);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nm, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
  }
  makeRoads(c){
    const r = D.roads[c.k], G = new THREE.Group(), add = (g, m, s) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = false; G.add(o); return o; };
    if (r.ri.length) add(this.drape(r.rv, r.ri, c, .02), this.asphalt);
    if (r.ed.length) add(this.wallStrip(r.ed, c, .02, -.6), this.edgeM);
    if (r.si.length) { // sidewalk, with joints square to the street
      const g = this.drape(r.sv, r.si, c, .15), n = r.sv.length/2, a = new Float32Array(n); for (let i = 0; i < n; i++) { const X = r.sv[i*2]/100+c.x, Z = r.sv[i*2+1]/100+c.z, q = D.nearest(X, Z, e => e.cls !== 'track' && e.cls !== 'service', 1), q2 = q && q.e.one && D.nearest(X, Z, e => e.one && e !== q.e && e.name === q.e.name, 1), med = q2 && q2.d < 10 && q.d > q.e.w/2; a[i] = med ? 0 : q ? q.s+(q.e.id*13.7 % 50) : 0; } g.setAttribute('al', new THREE.BufferAttribute(a, 1)); add(g, this.walk); }
    if (r.di.length) add(this.drape(r.dv, r.di, c, .015), this.dirt);
    if (r.cu.length) add(this.wallStrip(r.cu, c, .15, -.5), this.concrete);
    if (r.mc.length) {
      const n = r.mc.length, ix = n*4 > 65535 ? new Uint32Array(n*6) : new Uint16Array(n*6), col = new Float32Array(n*12);
      for (let i = 0; i < n; i++) { const m = r.mk, o = i*8, ax = m[o+2]-m[o], az = m[o+3]-m[o+1], bx = m[o+4]-m[o], bz = m[o+5]-m[o+1], up = az*bx-ax*bz > 0; ix.set((up ? [0,1,2,0,2,3] : [0,2,1,0,3,2]).map(v => v+i*4), i*6); for (let k = 0; k < 4; k++) col.set(r.mc[i] ? [.85, .55, .07] : [.82, .82, .8], i*12+k*3); }
      const g = this.drape(r.mk, ix, c, .035); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); add(g, this.paint);
    }
    G.position.set(c.x, 0, c.z); return G;
  }
  // ---- houses
  makeShell(c){
    const W = { p: [], n: [], c: [], i: [] }, R = { p: [], n: [], uv: [], rc: [], k: [], i: [] };
    const pal = [[.72,.64,.48],[.72,.64,.48],[.54,.45,.32],[.54,.45,.32],[.41,.32,.22],[.76,.73,.65],[.76,.73,.65],[.78,.77,.73],[.55,.54,.51],[.46,.42,.35],[.46,.42,.35],[.37,.39,.29],[.27,.33,.38],[.31,.31,.31],[.27,.19,.13],[.68,.56,.33],[.48,.54,.57],[.49,.34,.25]];
    let rcol = [-1, -1, -1]; const wq = (pts, n, col) => { const b = W.p.length/3; for (const q of pts) { W.p.push(q[0]-c.x, q[1], q[2]-c.z); W.n.push(n[0], n[1], n[2]); W.c.push(...col); } const f = faces(pts, n); for (let i = 1; i < pts.length-1; i++) f ? W.i.push(b, b+i, b+i+1) : W.i.push(b, b+i+1, b+i); };
    const rq = (pts, rc) => {
      const [a, b1, d] = pts; let ux = b1[0]-a[0], uy = b1[1]-a[1], uz = b1[2]-a[2], vx = d[0]-a[0], vy = d[1]-a[1], vz = d[2]-a[2], nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx, l = Math.hypot(nx, ny, nz) || 1; if (ny < 0) l = -l;
      const b = R.p.length/3; pts.forEach((q, i) => { R.p.push(q[0]-c.x, q[1], q[2]-c.z); R.n.push(nx/l, ny/l, nz/l); R.uv.push((q[0]-c.x)/CH+.5, .5-(q[2]-c.z)/CH); R.rc.push(rc[i][0], rc[i][1]); R.k.push(...rcol); }); for (let i = 1; i < pts.length-1; i++) l > 0 ? R.i.push(b, b+i, b+i+1) : R.i.push(b, b+i+1, b+i);
    };
    for (const b of c.b) {
      const rn = rng((b.c[0]*131+b.c[1]*17) | 0), shade = .9+rn()*.16, col = b.col = (b.t === 1 ? [[.70,.66,.57],[.55,.48,.38],[.62,.61,.57],[.74,.72,.67],[.44,.40,.34],[.40,.26,.19]][rn()*6 | 0] : pal[rn()*pal.length | 0]).map(v => v*shade), tq = rn(); b.trim = tq < .5 ? [.84, .83, .79] : tq < .68 ? [.68, .61, .48] : tq < .84 ? [.16, .11, .08] : [.13, .14, .15];
      rcol = b.k ? b.k.map(v => Math.pow(v/255, 2.2)) : [-1, -1, -1]; if (b.t === 1) {
        const tn = turn(b.p), n = b.p.length/2, P = i => [b.p[(i%n)*2], b.p[(i%n)*2+1]];
        for (let i = 0; i < n; i++) { const [x0, z0] = P(i), [x1, z1] = P(i+1), l = Math.hypot(x1-x0, z1-z0) || 1; wq([[x0, b.g-2, z0], [x1, b.g-2, z1], [x1, b.h+.5, z1], [x0, b.h+.5, z0]], [(z1-z0)/l*tn, 0, -(x1-x0)/l*tn], col); }
        for (let i = 0; i < b.tri.length; i += 3) rq([0, 1, 2].map(k => { const [x, z] = P(b.tri[i+k]); return [x, b.h, z]; }), [[.5, 0], [.5, 0], [.5, 0]]); continue;
      }
      if (rn() < .42) { // chimney near the ridge of the main roof
        const r = b.r.reduce((m, q) => q[2]*q[3] > m[2]*m[3] ? q : m); if (r[5] && r[2]*r[3] > 60) { const u = (rn()-.5)*r[2]*.5, v = (rn()-.5)*r[3]*.35, ca = Math.cos(r[4]), sa = Math.sin(r[4]), y0 = r[6]-.2, y1 = r[6]+r[7]+.75, T = (x, z, y) => [r[0]+x*ca-z*sa, y, r[1]+x*sa+z*ca], cc = rn() < .5 ? [.42, .24, .18] : col.map(q => q*.9);
          for (const [x0, z0, x1, z1, nu, nv] of [[-.4,-.35,.4,-.35,0,-1],[-.4,.35,.4,.35,0,1],[-.4,-.35,-.4,.35,-1,0],[.4,-.35,.4,.35,1,0]]) wq([T(u+x0, v+z0, y0), T(u+x1, v+z1, y0), T(u+x1, v+z1, y1), T(u+x0, v+z0, y1)], [nu*ca-nv*sa, 0, nu*sa+nv*ca], cc);
          wq([T(u-.48, v-.43, y1), T(u+.48, v-.43, y1), T(u+.48, v+.43, y1), T(u-.48, v+.43, y1)], [0, 1, 0], [.5, .48, .45]); } }
      for (const r of b.r) {
        const [cx, cz, w, h, a, kind, e, s] = r, ca = Math.cos(a), sa = Math.sin(a), X = w/2, Y = h/2, T = (u, v, y) => [cx+u*ca-v*sa, y, cz+u*sa+v*ca], nn = (u, v) => [u*ca-v*sa, 0, u*sa+v*ca], g = b.g-1.6;
        const wall = (u0, v0, u1, v1, nu, nv, peak) => wq(peak ? [T(u0, v0, g), T(u1, v1, g), T(u1, v1, e), T((u0+u1)/2, (v0+v1)/2, e+s), T(u0, v0, e)] : [T(u0, v0, g), T(u1, v1, g), T(u1, v1, e), T(u0, v0, e)], nn(nu, nv), col);
        wall(-X, -Y, X, -Y, 0, -1, kind === 2); wall(-X, Y, X, Y, 0, 1, kind === 2); wall(-X, -Y, -X, Y, -1, 0, kind === 1); wall(X, -Y, X, Y, 1, 0, kind === 1);
        const o = .45, th = .17, fc = b.trim, fascia = (A, B, nu, nv) => wq([A, B, [B[0], B[1]-th, B[2]], [A[0], A[1]-th, A[2]]], nn(nu, nv), fc);
        if (kind === 0) { const x = X+.25, y = Y+.25, q = [T(-x, -y, e+.12), T(-x, y, e+.12), T(x, y, e+.12), T(x, -y, e+.12)]; rq(q, [[.5,0],[.5,0],[.5,0],[.5,0]]); fascia(q[0], q[1], -1, 0); fascia(q[1], q[2], 0, 1); fascia(q[2], q[3], 1, 0); fascia(q[3], q[0], 0, -1); }
        else {
          const long = kind === 1 || (kind === 3 && w >= h), A = long ? X : Y, B = long ? Y : X, Q = (u, v, y) => long ? T(u, v, y) : T(v, u, y), nq = (u, v) => long ? [u, v] : [v, u], sl = s/B, eo = e-o*sl+.06, top = e+s+.06, run = Math.hypot(B+o, top-eo);
          const hip = kind === 3 ? Math.max(0, A-B) : A+.3, ax = A+(kind === 3 ? o : .3);
          for (const sg of [-1, 1]) { const q = [Q(-ax, sg*(B+o), eo), Q(ax, sg*(B+o), eo), Q(hip, 0, top), Q(-hip, 0, top)]; rq(q, [[0, -ax], [0, ax], [run, hip], [run, -hip]]); fascia(q[0], q[1], ...nq(0, sg)); if (kind !== 3) { fascia(q[1], q[2], ...nq(1, 0)); fascia(q[3], q[0], ...nq(-1, 0)); } }
          if (kind === 3) for (const sg of [-1, 1]) { const q = [Q(sg*ax, -(B+o), eo), Q(sg*ax, B+o, eo), Q(sg*hip, 0, top)]; rq(q, [[0, -B], [0, B], [run, 0]]); fascia(q[0], q[1], ...nq(sg, 0)); }
        }
      }
    }
    const G = new THREE.Group(); if (!W.i.length) return G;
    const mk = (S, m, ex) => { const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)); f('position', S.p, 3); f('normal', S.n, 3); if (S.c) f('color', S.c, 3); if (S.uv) { f('uv', S.uv, 2); f('rc', S.rc, 2); f('rk', S.k, 3); } g.setIndex(S.i); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; G.add(o); };
    mk(W, this.wall); mk(R, c.roof); G.position.set(c.x, 0, c.z); return G;
  }
  makeDetail(c){
    const ST = { p: [], n: [], c: [], i: [] }, SH = [], fences = [], DR = { p: [], n: [], i: [] }, G = { p: [], n: [], c: [], l: [], h: [], i: [] }, F = { p: [], n: [], c: [], i: [] };
    const quad = (S, pts, n, col, lit) => { const b = S.p.length/3; for (const q of pts) { S.p.push(q[0]-c.x, q[1], q[2]-c.z); S.n.push(n[0], 0, n[2]); S.c.push(...col); if (S.l) { S.l.push((lit ? 1 : 0)+Math.abs(Math.sin(pts[0][0]*12.99+pts[0][1]*31.7+pts[0][2]*78.23)*43758.5)%1*.97); S.h.push(...[[0, 0], [1, 0], [1, 1], [0, 1]][pts.indexOf(q)]); } } faces(pts, n) ? S.i.push(b, b+1, b+2, b, b+2, b+3) : S.i.push(b, b+2, b+1, b, b+3, b+2); };
    for (const b of c.b) {
      if (b.t === 1) {
        const n = b.p.length/2, rn = rng((b.c[0]*77+b.c[1]*31) | 0), tn = turn(b.p), dark = [.10, .11, .12], pale = [.82, .81, .77], fr = rn() < .5 ? dark : pale, cap = rn() < .5 ? [.30, .31, .32] : pale, shop = rn() < .6;
        for (let i = 0; i < n; i++) { const x0 = b.p[i*2], z0 = b.p[i*2+1], x1 = b.p[(i+1)%n*2], z1 = b.p[(i+1)%n*2+1], l = Math.hypot(x1-x0, z1-z0); if (l < .5) continue; const dx = (x1-x0)/l, dz = (z1-z0)/l, nx = dz*tn, nz = -dx*tn, nm = [nx, 0, nz];
          const W = (S, m, u0, u1, y0, y1, o, col, lit) => quad(S, [[m, u0], [m, u1]].map(([q, u]) => [x0+dx*(q+u)+nx*o, y0, z0+dz*(q+u)+nz*o]).concat([[m, u1], [m, u0]].map(([q, u]) => [x0+dx*(q+u)+nx*o, y1, z0+dz*(q+u)+nz*o])), nm, col, lit);
          W(F, 0, -.06, l+.06, b.h+.12, b.h+.56, .06, cap); // parapet trim
          if (l < 4 || (l > 8 && rn() < .15)) continue; const k = Math.floor((l-.8)/3.7), door = k > 1 ? rn()*k | 0 : -1;
          for (let j = 0; j < k; j++) { const m = (j+.5)*l/k, gx = x0+dx*m, gz = z0+dz*m, gy = Math.max(hAt(gx+nx, gz+nz), hAt(gx-dx*1.4+nx, gz-dz*1.4+nz), hAt(gx+dx*1.4+nx, gz+dz*1.4+nz)); if (D.solid(gx+nx*.8, gz+nz*.8)) continue; const rows = Math.min(4, Math.floor((b.h-gy)/3.3)); if (rows < 1 && b.h-gy < 2.7) continue;
            for (let r = 0; r < Math.max(1, rows); r++) { const y = gy+r*3.3, lit = rn() < .4 ? 1 : 0;
              if (r === 0 && j === door) { W(F, m, -1.05, 1.05, y-.1, y+2.4, .04, fr); for (const q of [-.5, .5]) W(shop ? G : F, m, q-.43, q+.43, y+.05, y+2.28, .08, shop ? [1, 1, 1] : [.34, .22, .16], lit); continue; }
              const st = r === 0 && shop, lo = y+(st ? .45 : .95), hi = y+(st ? 2.65 : 2.35), hw = st ? 1.55 : 1.15; if (hi > b.h-.15) continue; W(F, m, -hw-.09, hw+.09, lo-.09, hi+.09, .04, fr); for (const q of [-.5, .5]) W(G, m, q*hw-hw*.5+.03, q*hw+hw*.5-.03, lo, hi, .08, [1, 1, 1], lit); } } }
        continue;
      }
      const rn = rng((b.c[0]*77+b.c[1]*31) | 0), near = D.nearest(b.c[0], b.c[1], e => e.cls !== 'track' && e.cls !== 'motorway', 2), rs = b.r;
      const inside = (x, z, me) => rs.some(r => { if (r === me) return false; const dx = x-r[0], dz = z-r[1], ca = Math.cos(r[4]), sa = Math.sin(r[4]); return Math.abs(dx*ca+dz*sa) < r[2]/2 && Math.abs(-dx*sa+dz*ca) < r[3]/2; });
      // choose the wall that faces the street for the garage and front door
      let best = null, bs = -1e9;
      const sides = []; for (const r of rs) for (const [nu, nv, l, d] of [[0,-1,r[2],r[3]/2],[0,1,r[2],r[3]/2],[-1,0,r[3],r[2]/2],[1,0,r[3],r[2]/2]]) {
        const ca = Math.cos(r[4]), sa = Math.sin(r[4]), nx = nu*ca-nv*sa, nz = nu*sa+nv*ca, mx = r[0]+nx*d, mz = r[1]+nz*d, S = { r, nx, nz, l, mx, mz, tx: -nz, tz: nx }; sides.push(S);
        if (near && l > 5.2 && !inside(mx+nx*.4, mz+nz*.4, r)) { const vx = near.x-mx, vz = near.z-mz, L = Math.hypot(vx, vz) || 1, sc = (vx*nx+vz*nz)/L*14-L+Math.min(l, 9)*.3; if (sc > bs) { bs = sc; best = S; } }
      }
      const white = b.trim || [.84, .83, .79], base = rn(), door = [[.35,.12,.09],[.12,.2,.28],[.3,.2,.12],[.15,.25,.18],[.85,.84,.8]][rn()*5 | 0], gar = rn() < .6 ? [.80, .78, .73] : rn() < .5 ? b.col.map(v => v*.9) : [.36, .25, .16], gs = rn() < .5 ? 1 : -1;
      const done = []; for (const S of sides) {
        const { r, nx, nz, l, mx, mz, tx, tz } = S, e = r[6], nm = [nx, 0, nz], P = (u, y, o) => [mx+tx*u+nx*o, y, mz+tz*u+nz*o], G0 = u => hAt(mx+tx*u+nx*.6, mz+tz*u+nz*.6);
        const pane = (u, y0, w, h) => { const wx = mx+tx*u, wz = mz+tz*u; if (inside(wx+nx*.3, wz+nz*.3, r) || done.some(q => Math.abs(q[1]-y0) < 1.7 && Math.hypot(q[0]-wx, q[2]-wz) < 2.2)) return; done.push([wx, y0, wz]); const a = u-w/2, z = u+w/2, y1 = y0+h, f = .09, lit = rn() < .45 ? .4+rn()*.6 : 0; quad(F, [P(a-f, y0-f, .035), P(z+f, y0-f, .035), P(z+f, y1+f, .035), P(a-f, y1+f, .035)], nm, white); quad(G, [P(a, y0, .06), P(u-.03, y0, .06), P(u-.03, y1, .06), P(a, y1, .06)], nm, [1, 1, 1], lit); quad(G, [P(u+.03, y0, .06), P(z, y0, .06), P(z, y1, .06), P(u+.03, y1, .06)], nm, [1, 1, 1], lit); };
        let g0 = -1e9, g1 = -1e9;
        if (S === best && b.a > 70) {
          const gw = Math.min(4.9, l-1.2), gu = gs*(l/2-gw/2-.5), y = Math.max(G0(gu), b.g-.2), gh = Math.min(2.25, e-y-.25);
          if (gh > 1.7) { quad(F, [P(gu-gw/2-.12, y-.3, .04), P(gu+gw/2+.12, y-.3, .04), P(gu+gw/2+.12, y+gh+.12, .04), P(gu-gw/2-.12, y+gh+.12, .04)], nm, white);
            for (let k = 0; k < 4; k++) quad(F, [P(gu-gw/2, y+k*gh/4+.02, .08), P(gu+gw/2, y+k*gh/4+.02, .08), P(gu+gw/2, y+(k+1)*gh/4-.02, .08), P(gu-gw/2, y+(k+1)*gh/4-.02, .08)], nm, gar); g0 = gu-gw/2-.3; g1 = gu+gw/2+.3; this.driveway(DR, c, P(gu-gw/2, 0, 0), P(gu+gw/2, 0, 0), nx, nz, near);
            if (l > gw+2.6) { const du = gu-gs*(gw/2+1.1), dy = Math.max(G0(du), b.g); if (e-dy > 2.2) { quad(F, [P(du-.6, dy, .04), P(du+.6, dy, .04), P(du+.6, dy+2.2, .04), P(du-.6, dy+2.2, .04)], nm, white); quad(F, [P(du-.46, dy, .08), P(du+.46, dy, .08), P(du+.46, dy+2.08, .08), P(du-.46, dy+2.08, .08)], nm, door); g0 = Math.min(g0, du-.8); g1 = Math.max(g1, du+.8); } } }
        }
        if (S === best && b.a > 70) for (const sd of [-1, 1]) { // side-yard fence, only when a neighbour's wall closes the gap
          const at = d => [mx+tx*sd*(l/2+d)-nx*1.4, mz+tz*sd*(l/2+d)-nz*1.4]; let d0 = .15, d1; while (d0 < 9 && D.solid(...at(d0))) d0 += .3; for (d1 = d0+.6; d1 < d0+10 && !D.solid(...at(d1)); d1 += .3); if (d1 >= d0+10 || d0 > 8) continue; const fm = at((d0+d1)/2); if (fences.some(q => Math.hypot(q[0]-fm[0], q[1]-fm[1]) < Math.max(3.5, (d1-d0)*.6))) continue; fences.push(fm); const wood = [.36+rn()*.1, .25+rn()*.06, .16]; const n = Math.ceil((d1-d0)/1.8);
          for (let i = 0; i < n; i++) { const A = at(d0+(d1-d0)*i/n), B = at(d0+(d1-d0)*(i+1)/n), h = hAt(...A), h2 = hAt(...B); if (surfAt(...A) || surfAt(...B)) break; const m = 24; for (let q = 0; q < 6; q++) { const f0 = q/6, f1 = (q+.93)/6, sh = .85+.3*((i*7+q*5)%6)/6, X = f => A[0]+(B[0]-A[0])*f, Z = f => A[1]+(B[1]-A[1])*f, y = h+(h2-h)*f0; quad(F, [[X(f0), y-.2, Z(f0)], [X(f1), y-.2, Z(f1)], [X(f1), y+1.78, Z(f1)], [X(f0), y+1.78, Z(f0)]], nm, wood.map(v => v*sh)); } } }
        if (S === best && base < .42 && b.a > 70) { // stone or brick base and a porch light on the street side
          const spans = g0 < -1e8 ? [[-l/2, l/2]] : [[-l/2, g0+.12], [g1-.12, l/2]]; for (const [u0, u1] of spans) for (let u = u0; u < u1-.05; u += 2) { const v = Math.min(u1, u+2), y = Math.max(G0(u), G0(v))+.95, n0 = Math.min(G0(u), G0(v))-.4; quad(ST, [P(u, n0, .1), P(v, n0, .1), P(v, y, .1), P(u, y, .1)], nm, base < .24 ? [.36, .31, .25] : [.33, .15, .10]); quad(F, [P(u, y-.02, .13), P(v, y-.02, .13), P(v, y+.07, .13), P(u, y+.07, .13)], nm, [.55, .52, .46]); } }
        if (S === best && g1 > -1e8) { const u = gs > 0 ? g0+.12 : g1-.12, y = Math.max(G0(u), b.g)+1.85; quad(F, [P(u-.09, y-.04, .1), P(u+.09, y-.04, .1), P(u+.09, y+.3, .1), P(u-.09, y+.3, .1)], nm, [.1, .1, .1]); quad(G, [P(u-.06, y, .13), P(u+.06, y, .13), P(u+.06, y+.23, .13), P(u-.06, y+.23, .13)], nm, [1, 1, 1], rn() < .7 ? 1 : 0); }
        if (S === best || rn() < .4) for (let u = -l/2+.5; u < l/2-.4; u += .8+rn()*1.5) { // planting along the wall
          if (rn() < .34 || (S === best && u > g0-.5 && u < g1+.5)) continue; const r1 = .32+rn()*.42, o = r1+.12, x = mx+tx*u+nx*o, z = mz+tz*u+nz*o; if (surfAt(x, z) || D.solid(x+nx*.2, z+nz*.2)) continue; const v = rn(), t = .13+.12*rn(), fl = v > .88 ? [.6, .24, .3] : v > .8 ? [.6, .57, .48] : [t*1.0, t*1.45, t*.5];
          SH.push([x-c.x, hAt(x, z)-.06, z-c.z, rn()*6.28, r1, .45+rn()*(b.a > 70 ? .95 : .5), fl.reduce((q, w) => q*256+(Math.min(255, w*255) | 0), 0), 7]); }
        const k = Math.floor((l-.8)/2.9); if (k < 1) continue;
        for (let row = 0; row < 4; row++) { const y0 = e-1.95-row*2.75; for (let j = 0; j < k; j++) { const u = (j+.5)*l/k-l/2; if (y0 < G0(u)+.5) continue; if (u > g0-.7 && u < g1+.7 && y0 < G0(u)+2.4) continue; if (rn() < .18) continue; pane(u, y0+(rn() < .2 ? .35 : 0), 1.2+rn()*.7, 1.15); } }
      }
    }
    const g = new THREE.Group(), mk = (S, m) => { if (!S.i.length) return; const q = new THREE.BufferGeometry(), f = (k, a, n) => q.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)); f('position', S.p, 3); f('normal', S.n, 3); f('color', S.c, 3); if (S.l) { f('lit', S.l, 1); f('huv', S.h, 2); } q.setIndex(S.i); const o = new THREE.Mesh(q, m); o.receiveShadow = true; g.add(o); };
    this.glass.side = THREE.DoubleSide; mk(F, this.trim); mk(ST, this.stone); mk(G, this.glass); if (DR.i.length) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(DR.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(DR.n, 3)); q.setIndex(DR.i); const o = new THREE.Mesh(q, this.drive); o.receiveShadow = true; g.add(o); } if (SH.length && this.shrubs) g.add(this.shrubs(SH, c)); if (DR.fur?.length) this.furniture(DR.fur, g); g.position.set(c.x, 0, c.z); return g;
  }
  furniture(L, g){
    if (!this.fur) { const pt = (q, c) => { q = q.index ? q.toNonIndexed() : q; const n = q.attributes.position.count, a = new Float32Array(n*3); for (let i = 0; i < n; i++) a.set(c, i*3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; }, bx = (w, h, l, x, y, z, c) => pt(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c), cy = (a, b, h, x, y, z, c, n = 12) => pt(new THREE.CylinderGeometry(b, a, h, n).translate(x, y, z), c), wood = [.33, .25, .17], blk = [.05, .05, .055], yel = [.80, .55, .06];
      const bin = c => mergeGeometries([pt((() => { const q = new THREE.CylinderGeometry(.41, .33, .92, 4, 1).rotateY(Math.PI/4).scale(1, 1, 1.12).translate(0, .52, 0); return q.toNonIndexed(); })(), c), bx(.62, .06, .70, 0, 1.01, .01, c.map(v => v*.8)), bx(.5, .04, .05, 0, .97, -.38, blk), pt(new THREE.CylinderGeometry(.1, .1, .5, 10).rotateZ(Math.PI/2).translate(0, .1, -.27), blk)]);
      this.fur = { m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), g: [mergeGeometries([bx(.09, 1.05, .09, 0, .52, 0, wood), bx(.17, .13, .46, 0, 1.11, .04, blk), pt(new THREE.CylinderGeometry(.085, .085, .46, 12, 1, false, 0, Math.PI).rotateX(Math.PI/2).rotateZ(Math.PI/2).translate(0, 1.175, .04), blk), bx(.012, .14, .03, .095, 1.2, -.02, [.6, .04, .03])]),
        mergeGeometries([cy(.15, .15, .05, 0, .03, 0, yel), cy(.105, .1, .5, 0, .28, 0, yel), cy(.13, .13, .05, 0, .54, 0, yel), cy(.12, .04, .13, 0, .62, 0, yel), cy(.03, .03, .06, 0, .71, 0, yel, 6), pt(new THREE.CylinderGeometry(.055, .055, .36, 10).rotateZ(Math.PI/2).translate(0, .4, 0), yel), pt(new THREE.CylinderGeometry(.07, .07, .16, 10).rotateX(Math.PI/2).translate(0, .37, .12), yel)]), bin([.10, .11, .12]), bin([.04, .12, .30]), bin([.06, .20, .09])] }; for (const q of this.fur.g) q.computeVertexNormals(); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < 5; k++) { const l = L.filter(f => f[0] === k); if (!l.length) continue; const o = new THREE.InstancedMesh(this.fur.g[k], this.fur.m, l.length); l.forEach((f, i) => o.setMatrixAt(i, m.compose(new THREE.Vector3(f[1], f[2], f[3]), q.setFromAxisAngle(Y, f[4]), one))); o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); g.add(o); }
  }
  // concrete apron from the garage to the kerb, draped on the ground
  driveway(S, c, A, B, nx, nz, near){
    const mx = (A[0]+B[0])/2, mz = (A[2]+B[2])/2, vx = near.x-mx, vz = near.z-mz, d = Math.hypot(vx, vz), f = (vx*nx+vz*nz)/d, e = near.e, end = d-e.w/2-.1; if (f < .55 || end < 1.5 || end > 26) return;
    const tx = -near.dz, tz = near.dx, sg = (A[0]-B[0])*tx*0+((B[0]-A[0])*-vz+(B[2]-A[2])*vx > 0 ? 1 : -1), hw = 2.5, ex = near.x-vx/d*(e.w/2+.1), ez = near.z-vz/d*(e.w/2+.1), px = -vz/d*sg, pz = vx/d*sg, E0 = [ex-px*hw, ez-pz*hw], E1 = [ex+px*hw, ez+pz*hw], n = Math.max(3, Math.ceil(end/1.6)), b = S.p.length/3, o = {};
    const lim = []; for (let k = 0; k <= 4; k++) { const u = k/4; let t = .15; for (; t < 1.25; t += .04) { const x = lerp(lerp(A[0], B[0], u), lerp(E0[0], E1[0], u), t), z = lerp(lerp(A[2], B[2], u), lerp(E0[1], E1[1], u), t), q = D.nearest(x, z, e => e.cls !== 'track', 1); if (q && q.d < q.e.w/2+.05 || t > .3 && surfAt(x, z) === 2) break; } lim.push(Math.max(.1, t-.02)); } if (Math.max(...lim) > 1.24) return;
    for (let i = 0; i <= n; i++) { for (let k = 0; k <= 4; k++) { const u = k/4, t = i/n*lim[k], x = lerp(lerp(A[0], B[0], u), lerp(E0[0], E1[0], u), t), z = lerp(lerp(A[2], B[2], u), lerp(E0[1], E1[1], u), t); const q = Math.max(hAt(x, z), hAt(x+.7, z), hAt(x-.7, z), hAt(x, z+.7), hAt(x, z-.7)); S.p.push(x-c.x, q+(i === n ? .03 : .165), z-c.z); nAt(x, z, o); S.n.push(o.x, o.y, o.z); } }
    // sometimes a car on it, once per house
    const id = Math.round(mx*2)+','+Math.round(mz*2), r = h => { const v = Math.sin(mx*12.9898+mz*78.233+h*37.7)*43758.5453; return v-Math.floor(v); }; const run = Math.min(...lim)*end;
    if (run > 7.6 && !this.seen.has(id) && r(1) < .5) { const u = r(2) < .5 ? .27 : .73, t = 3.3/end, x = lerp(lerp(A[0], B[0], u), lerp(E0[0], E1[0], u), t), z = lerp(lerp(A[2], B[2], u), lerp(E0[1], E1[1], u), t), g = r(3) < .7 ? -1 : 1; if ([-2.5, 0, 2.5].every(q => !D.solid(x+vx/d*q, z+vz/d*q))) this.carQ.push({ x, z, dx: vx/d*g, dz: vz/d*g, k: r(4)*3 | 0, c: r(5)*12 | 0, up: .17 }); }
    // mailbox by the driveway, now and then a hydrant, bins beside the garage
    { const fur = S.fur ||= [], hd = Math.atan2(-vx/d, -vz/d), first = !this.seen.has(id), put = (kind, x, z, h, rad) => { const q = D.nearest(x, z, e => e.cls !== 'track', 1); if (q && q.d < q.e.w/2+(kind < 2 ? .3 : 1.8) || kind > 1 && surfAt(x, z) === 2 || D.solid(x, z)) return; if (kind < 2 && surfAt(x+vx/d*.9, z+vz/d*.9) !== 2) return; fur.push([kind, x-c.x, hAt(x, z)+(kind < 2 ? .13 : .02), z-c.z, h]); if (first) { const K = Math.floor(x/12)+','+Math.floor(z/12); (D.trunks.get(K) || D.trunks.set(K, []).get(K)).push(x, z, rad); } };
      const side = r(6) < .5 ? E0 : E1, sg2 = side === E0 ? -1 : 1, back = .42; if (Math.min(...lim)*end > end-3.2) { if (r(7) < .62) put(0, side[0]+px*sg2*.75-vx/d*back, side[1]+pz*sg2*.75-vz/d*back, hd+Math.PI, .07); else if (r(7) < .74) put(1, side[0]+px*sg2*1.6-vx/d*back, side[1]+pz*sg2*1.6-vz/d*back, hd, .14); }
      if (r(8) < .55) { const Q = r(9) < .5 ? A : B, O = Q === A ? B : A, gl = Math.hypot(Q[0]-O[0], Q[2]-O[2]), ox = (Q[0]-O[0])/gl, oz = (Q[2]-O[2])/gl; for (let k = 0; k < (r(10) < .6 ? 2 : 3); k++) put(2+k, Q[0]+ox*(.55+k*.68)+nx*.55, Q[2]+oz*(.55+k*.68)+nz*.55, Math.atan2(nx, nz)+(r(11+k)-.5)*.3, .3); } }
    this.seen.add(id);
    const w = (B[0]-A[0])*vz-(B[2]-A[2])*vx > 0; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = b+i*5+k; w ? S.i.push(a, a+5, a+1, a+1, a+5, a+6) : S.i.push(a, a+1, a+5, a+1, a+6, a+5); }
  }
  water(){
    const p = [], n = []; for (const [h, t] of D.water) for (let i = 0; i < t.length; i += 6) { const [a, b, c, d, e, f] = t.slice(i, i+6), up = (d-b)*(e-a)-(c-a)*(f-b) > 0; for (const [x, z] of up ? [[a, b], [c, d], [e, f]] : [[a, b], [e, f], [c, d]]) { p.push(x, h, z); n.push(0, 1, 0); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    const m = new THREE.MeshStandardMaterial({ color: 0x2c4a4d, roughness: .12, metalness: .55, transparent: true, opacity: .94 });
    m.onBeforeCompile = s => { s.uniforms.uT = U.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=transformed;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT;' + NOISE).replace('#include <normal_fragment_maps>', `vec2 q=vW.xz*.35; float e=.15; float a=fbm(q+uT*.25)+fbm(q*1.7-uT*.2), ax=fbm(q+vec2(e,0)+uT*.25)+fbm((q+vec2(e,0))*1.7-uT*.2), az=fbm(q+vec2(0,e)+uT*.25)+fbm((q+vec2(0,e))*1.7-uT*.2); float k=.22*exp(-distance(vW,cameraPosition)*.002); normal=normalize((viewMatrix*vec4(normalize(vec3((a-ax)/e*k,1.,(a-az)/e*k)),0.)).xyz);`); };
    this.scene.add(new THREE.Mesh(g, m));
  }
  far(){
    const n = D.farN, S = D.farHalf*2/(n-1), p = [], uv = [], ix = []; const lim = D.half;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -D.farHalf+i*S, z = -D.farHalf+j*S, q = Math.max(Math.abs(x), Math.abs(z)); let y = D.far[j*n+i]/10; if (Math.abs(y-95.4) < 1.5) y -= 5; if (q < lim-10) y = hAt(x, z)-(q < lim-90 ? 60 : 12); p.push(x, y, z); uv.push(i/(n-1), 1-j/(n-1)); }
    for (let j = 0; j < n-1; j++) for (let i = 0; i < n-1; i++) { const x = -D.farHalf+(i+.5)*S, z = -D.farHalf+(j+.5)*S; if (Math.max(Math.abs(x), Math.abs(z)) < lim-200) continue; const k = j*n+i; ix.push(k, k+n, k+1, k+1, k+n, k+n+1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    this.scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: this.farTex })));
  }
  // ---- per-frame streaming: a small budget of geometry work each frame
  update(cx, cz, all){
    let budget = all ? 1e9 : 1; const t0 = performance.now(), work = () => budget > 0 && (all || performance.now()-t0 < 5), q = this.q;
    if (!this.order || Math.hypot(cx-this.ox, cz-this.oz) > 25) { this.ox = cx; this.oz = cz; for (const c of this.chunks) c.d = Math.hypot(Math.max(0, Math.abs(cx-c.x)-CH/2), Math.max(0, Math.abs(cz-c.z)-CH/2)); this.order = [...this.chunks].sort((a, b) => a.d-b.d); }
    for (const c of this.order) {
      const L = c.d < 330*q ? 0 : c.d < 900*q ? 1 : c.d < 2000 ? 2 : 3;
      if (!c.mesh) { c.mesh = new THREE.Mesh(this.terrGeo(c, 3), c.terr); c.lod = 3; c.mesh.position.set(c.x, 0, c.z); c.mesh.receiveShadow = true; this.scene.add(c.mesh); }
      if (c.lod !== L) { if (c.geo[L] || work()) { if (!c.geo[L]) budget--; c.mesh.geometry = this.terrGeo(c, L); c.lod = L; } }
      const rv = c.d < 900*q; if (rv && !c.roads && work()) { c.roads = this.makeRoads(c); this.scene.add(c.roads); budget--; } if (c.roads) c.roads.visible = rv && c.lod < 2;
      if (!c.shell && c.b.length && c.d < 3000 && work()) { c.shell = this.makeShell(c); this.scene.add(c.shell); budget--; } if (c.shell) c.shell.visible = c.d < 3200;
      const dv = c.d < 260*q; if (dv && !c.detail && c.shell && work()) { c.detail = this.makeDetail(c); this.scene.add(c.detail); budget--; } if (c.detail) c.detail.visible = dv;
      if (c.d > 1800) { if (c.geo[0]) { c.geo[0].dispose(); c.geo[0] = null; } for (const k of ['roads', 'detail']) if (c[k]) { this.scene.remove(c[k]); c[k].traverse(o => o.geometry?.dispose()); c[k] = null; } }
      if (c.d < 420*q && !c.hi && this.loading < 3) this.loadTile(c); else if (c.d > 900*q && c.hi && c.hi !== 1) { c.terr.map = c.roof.map = c.low; c.hi.dispose(); c.gu.on.value = 0; if (c.gu.cls.value !== this.noCls) { c.gu.cls.value.image.close?.(); c.gu.cls.value.dispose(); c.gu.cls.value = this.noCls; } c.hi.image.close?.(); c.hi = null; }
    }
  }
  loadTile(c){
    c.hi = 1; this.loading++; const id = c.j+'_'+c.i, s = document.createElement('script'), end = () => { this.loading--; s.remove(); };
    this.tiles.set(id, async (b, g) => { try { if (g) { const q = await texFrom(g, 1); q.colorSpace = THREE.NoColorSpace; c.gu.cls.value = q; } c.hi = await texFrom(b, this.aniso); c.gu.on.value = g ? 1 : 0; c.terr.map = c.roof.map = c.hi; this.onTile?.(c.hi); } finally { end(); } });
    s.onerror = () => { end(); }; s.src = 'data/t/'+id+'.js'; document.head.appendChild(s);
  }
}
export async function texFrom(b, aniso = 8){
  const u = Uint8Array.from(atob(b), c => c.charCodeAt(0)), im = await createImageBitmap(new Blob([u], { type: 'image/jpeg' }), { imageOrientation: 'flipY' });
  const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
}
