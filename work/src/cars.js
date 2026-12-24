import * as THREE from 'three';
import { D, hAt, nAt, surfAt, rng } from './data.js';
import { U } from './scenery.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
const tag = (g, v) => { g.setAttribute('wb', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; }; // wheelbase, or 99 on wheels
// Car body lofted from side-profile stations; faces +z
export function carGeo(kind = 0){
  const col = (g, r, gg, b) => { const n = g.attributes.position.count, a = new Float32Array(n*3); for (let i = 0; i < n; i++) a.set([r, gg, b], i*3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
  const H = [1.42, 1.72, 1.86][kind], L = [2.25, 2.3, 2.65][kind], belt = [.86, 1.02, 1.08][kind];
  const loft = (st, c, sharp = .5) => { // st: [z, y bottom, y top, half width bottom, half width top]; splined along z, rounded in section
    const S = []; for (let i = 0; i < st.length-1; i++) { const p0 = st[Math.max(0, i-1)], p1 = st[i], p2 = st[i+1], p3 = st[Math.min(st.length-1, i+2)], n = 4; for (let k = 0; k < n; k++) { const t = k/n; S.push(p1.map((v, j) => { if (j === 0) return p1[0]+(p2[0]-p1[0])*t; const d = p2[0]-p1[0] || 1e-6, m1 = (p2[j]-p0[j])/((p2[0]-p0[0]) || 1e-6)*d*sharp, m2 = (p3[j]-p1[j])/((p3[0]-p1[0]) || 1e-6)*d*sharp, t2 = t*t, t3 = t2*t; return (2*t3-3*t2+1)*v+(t3-2*t2+t)*m1+(3*t2-2*t3)*p2[j]+(t3-t2)*m2; })); } } S.push(st[st.length-1]);
    const p = [], ix = []; let M = 0; for (const [z, b, t, wb, wt] of S) { const h = t-b; let R = [[-wb*.9, b], [-wb, b+h*.16], [-(wb*.55+wt*.45)-.012, b+h*.6], [-wt, b+h*.9], [-wt*.84, t], [0, t+.018], [wt*.84, t], [wt, b+h*.9], [wb*.55+wt*.45+.012, b+h*.6], [wb, b+h*.16], [wb*.9, b]]; const Q = [R[0]]; for (let i = 0; i < R.length-1; i++) { const A = R[i], B = R[i+1]; Q.push([A[0]*.78+B[0]*.22, A[1]*.78+B[1]*.22], [A[0]*.22+B[0]*.78, A[1]*.22+B[1]*.78]); } Q.push(R[R.length-1]); M = Q.length; for (const [x, y] of Q) p.push(x, y, z); }
    for (let s = 0; s < S.length-1; s++) for (let i = 0; i < M; i++) { const a = s*M+i, b = s*M+(i+1)%M; ix.push(a, a+M, b, b, a+M, b+M); } const e = (S.length-1)*M; for (let i = 1; i < M-1; i++) { ix.push(0, i, i+1); ix.push(e, e+i+1, e+i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return col2(toCreasedNormals(g, .62), c); };
  const col2 = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n*3); for (let i = 0; i < n; i++) a.set(c, i*3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const body = [1, 1, 1], b0 = .28, parts = [], hood = belt-.1;
  parts.push(loft([[-L, .42, belt-.1, .78, .74], [-L+.12, .3, belt, .88, .84], [-L+.75, b0, belt+.02, .91, .87], [-.2, b0, belt, .92, .88], [.75, b0, belt-.02, .92, .87], [L-.75, b0, hood-.03, .91, .84], [L-.16, .3, hood-.11, .87, .79], [L, .38, hood-.22, .8, .72]], body));
  const cab = kind === 2 ? [[-.35, belt-.04, belt, .84, .8], [-.2, belt-.04, H-.05, .84, .68], [.35, belt-.04, H, .84, .68], [.95, belt-.04, belt+.02, .84, .8]] : kind === 1 ? [[-L+.12, belt-.04, belt+.1, .84, .78], [-L+.5, belt-.04, H-.06, .85, .7], [.2, belt-.04, H, .85, .7], [1.05, belt-.04, belt, .84, .78]] : [[-L+.6, belt-.04, belt, .82, .76], [-1.0, belt-.04, H-.04, .84, .64], [-.05, belt-.04, H, .84, .64], [.95, belt-.04, belt-.02, .82, .76]];
  parts.push(loft(cab, [.045, .055, .07]));
  const rz = kind === 1 ? [-L+.55, .18] : kind === 2 ? [-.22, .35] : [-1.02, -.03]; const box = (w, h, l, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, l).translate(x, y, z); return col(g, ...c); };
  const WB = [1.32, 1.4, 1.7][kind]; 
  const bar = (a, b, t) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.BoxGeometry(t, t*.7, A.distanceTo(B)), m = new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0)); m.setPosition(A.add(B).multiplyScalar(.5)); g.applyMatrix4(m); return col(g, ...body); }; { const t = cab[2][4], yr = cab[1][2], a = cab[1][0], b = cab[2][0]; parts.push(loft([[a-.1, yr-.13, yr-.02, t+.055, t+.02], [a+.1, yr-.12, yr+.035, t+.06, t+.035], [b-.1, H-.12, H+.045, t+.06, t+.035], [b+.1, H-.13, H-.005, t+.055, t+.02]], body)); }
  for (const s of [-1, 1]) { { const q = i => [s*cab[i][4]*.9, cab[i][2], cab[i][0]], w = i => [s*(cab[i][3]+cab[i][4])/2, belt, cab[i][0]]; parts.push(bar(q(1), w(0), .085), bar(q(2), w(3), .07)); const mz = kind === 2 ? -.2 : -.28; for (const z of kind === 2 ? [.0] : [-.1, -1.0]) parts.push(box(.035, .03, .17, s*.905, belt-.15, z, body)); parts.push(bar([s*cab[2][4]*1.0, H-.03, mz], [s*.875, belt, mz], .065)); if (kind === 1) parts.push(bar([s*cab[2][4]*1.0, H-.05, -1.2], [s*.875, belt, -1.25], .065)); } parts.push(box(.2, .13, .1, s*.99, belt+.06, .72, body)); parts.push(box(.34, .14, .07, s*.53, hood-.31, L-.015, [1.6, 1.6, 1.5])); if (s > 0) parts.push(box(.66, .13, .05, 0, hood-.31, L-.01, [.03, .03, .035])); parts.push(box(.3, .15, .06, s*.6, belt-.18, -L+.01, [.75, .03, .03])); }
  if (kind === 2) parts.push(box(1.5, .06, 1.85, 0, belt+.01, -1.42, [.06, .06, .06]));
  parts.push(box(1.12, .13, .06, 0, .44, L-.0, [.03, .03, .03])); parts.push(box(1.4, .1, .09, 0, .42, -L-.005, [.05, .05, .05])); parts.push(box(.34, .13, .03, 0, .64, -L-.015, [.9, .9, .85]));
  return { geo: tag(mergeGeometries(parts.map(g => { for (const k in g.attributes) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; })), WB), wb: WB, L };
}
export function wheelGeo(){
  const a = new THREE.CylinderGeometry(.34, .34, .23, 20).rotateZ(Math.PI/2).toNonIndexed(), set = (g, f) => { const n = g.attributes.position.count, c = new Float32Array(n*3), p = g.attributes.position; for (let i = 0; i < n; i++) c.set(f(p.getX(i), Math.hypot(p.getY(i), p.getZ(i))), i*3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
  const L = [set(a, () => [.03, .03, .032])]; for (const s of [-1, 1]) { L.push(set(new THREE.CircleGeometry(.23, 20).rotateY(s*Math.PI/2).translate(s*.118, 0, 0).toNonIndexed(), () => [.16, .16, .17])); const al = () => [.60, .61, .63]; L.push(set(new THREE.RingGeometry(.205, .245, 28).rotateY(s*Math.PI/2).translate(s*.124, 0, 0).toNonIndexed(), al), set(new THREE.CircleGeometry(.055, 14).rotateY(s*Math.PI/2).translate(s*.128, 0, 0).toNonIndexed(), al)); for (let k = 0; k < 5; k++) { const q = new THREE.BoxGeometry(.016, .2, .085), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i)*(p.getY(i) > 0 ? 1.15 : .62)); q.computeVertexNormals(); L.push(set(q.translate(s*.12, .125, 0).rotateX(k*Math.PI*.4).toNonIndexed(), al)); } }
  return tag(mergeGeometries(L), 99);
}
// Shared look of all cars: panel seams, wheel wells and sills drawn on the body, and a street skyline in the reflections
export const glassFix = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float wb; varying vec3 vP; varying float vWb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position; vWb=wb;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vP; varying float vWb; float cH(float x){ return fract(sin(x*91.7)*4373.1); }
vec3 street(vec3 rad, vec3 r){ float a=atan(r.x,r.z)*7., i=floor(a), f=smoothstep(.35,.65,fract(a)); float h=.05+.17*mix(cH(i),cH(i+1.),f); float l=dot(rad,vec3(.33)); return mix(mix(vec3(.30,.29,.27),vec3(.16,.19,.11),step(0.,r.y))*l,rad,smoothstep(h-.025,h+.025,r.y)); }`)
   .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
 bool gl=vColor.r<.06&&vColor.b>.06; if(gl) roughnessFactor=.05; float well=0.;
 if(vWb<50.&&!gl){ float ax=abs(vP.x), fw=fwidth(vP.z)+fwidth(vP.y)+.002, sd=smoothstep(.74,.78,ax); float dw=min(distance(vP.zy,vec2(vWb,.36)),distance(vP.zy,vec2(-vWb,.36))); well=(1.-smoothstep(.405,.405+fw,dw))*step(.70,ax); float sill=1.-smoothstep(.355,.355+fw,vP.y);
  float q=min(abs(vP.z-.86),abs(vP.z+.28)); if(vWb<1.6) q=min(q,abs(vP.z+1.2)); float ln=(1.-smoothstep(.004,.006+fw,q))*sd*step(.36,vP.y)*(1.-step(1.1,vP.y))*step(.425,dw); ln=max(ln,(1.-smoothstep(.004,.006+fw,abs(ax-.73)))*step(1.1,vP.z)*step(.62,vP.y)); ln*=clamp(.016/fw,0.,1.);
  diffuseColor.rgb*=1.-.8*ln; float bk=max(well,sill); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.014),bk); roughnessFactor=mix(roughnessFactor,.9,bk); well=bk; }`)
   .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n if(gl) material.clearcoat=0.; material.clearcoat*=1.-well;')
   .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
 { vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix); radiance=street(radiance,rw)*(gl?4.2:1.6);
 #ifdef USE_CLEARCOAT
  clearcoatRadiance=street(clearcoatRadiance,rw)*3.;
 #endif
 }`); };
const PAINT = [0xe8e8e6, 0xd9dadb, 0x1b1c1f, 0x3a3d42, 0x8d9196, 0x17356b, 0x7a1418, 0x2c4b3a, 0x5b6770, 0xb8ab90, 0x9aa3ab, 0x204a78];
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), O = {}, NN = {};
export function pose(m, x, z, dx, dz, y){ nAt(x, z, NN, 1.6); _y.set(NN.x, NN.y, NN.z); _z.set(dx, 0, dz); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z); m.makeBasis(_x, _y, _z); m.setPosition(x, y ?? hAt(x, z)+.02, z); return m; }
export function control(e, f){ // signal or stop sign facing traffic that reaches this end of the edge
  const k = f ? 'cf' : 'cb'; if (e[k] !== undefined) return e[k]; const q = D.along(e, f ? e.len : 0, {}), g = f ? 1 : -1, h = Math.atan2(q.dx*g, q.dz*g); let best = null, bd = 27;
  for (const p of D.props) { if (p[0] === 'name') continue; const d = Math.hypot(p[1]-q.x, p[2]-q.z), a = Math.abs(Math.atan2(Math.sin(p[3]-h), Math.cos(p[3]-h))); if (a < .6 && d < (p[0] === 'stop' ? 16 : bd)) { best = p; bd = d; } } return e[k] = best; }
export class Traffic {
  constructor(scene, count = 44){
    this.scene = scene; this.r = rng(99); this.cars = []; this.night = 0;
    const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .35, metalness: .25, clearcoat: .5, clearcoatRoughness: .2, envMapIntensity: .8 }); this.mat = mat;
    const kinds = [0, 1, 2].map(k => { const c = carGeo(k), ws = wheelGeo(), w = []; for (const x of [-.8, .8]) for (const z of [-c.wb, c.wb]) w.push(ws.clone().translate(x*1.06, .34, z)); return { ...c, all: mergeGeometries([c.geo, ...w]) }; }); this.kinds = kinds;
    // wheels must stay dark whatever the paint colour, so only near-white vertices take the instance colour
    mat.onBeforeCompile = s => { glassFix(s); s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.xyz=color.r>.99&&color.g>.99&&color.b>.99&&color.r<1.5?instanceColor.xyz:color.xyz;\n#endif'); };
    const pm = mat.clone(); pm.onBeforeCompile = mat.onBeforeCompile; const base = mat.onBeforeCompile; mat.onBeforeCompile = s => { base(s); s.uniforms.uNight = U.night; s.fragmentShader = 'uniform float uNight;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if(vColor.r>1.4) totalEmissiveRadiance+=vec3(1.,.93,.78)*6.*uNight; else if(vColor.r>.6&&vColor.g<.1) totalEmissiveRadiance+=vec3(1.,.02,.01)*1.3*uNight;'); }; mat.customProgramCacheKey = () => 'tcar'; pm.customProgramCacheKey = () => 'pcar';
    this.M = kinds.map(k => { const m = new THREE.InstancedMesh(k.all, mat, 40); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; for (let i = 0; i < 40; i++) m.setColorAt(i, new THREE.Color(PAINT[(i*7+3)%12])); scene.add(m); return m; });
    this.P = kinds.map(k => { const m = new THREE.InstancedMesh(k.all, pm, 500); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return m; });
    for (let i = 0; i < count; i++) this.cars.push({ k: this.r()*3 | 0, id: i, e: null, x: 0, z: 0, dx: 0, dz: 1, v: 0 });
    this.park();
  }
  park(){ // parked cars along residential kerbs
    this.parked = []; this.pcell = new Map(); const r = rng(7), o = O;
    for (const e of D.edges) { if (e.cls !== 'residential' || e.dens < 2 || e.w < 8.4) continue;
      for (let s = 13; s < e.len-13; s += 7+r()*5) for (const sd of [-1, 1]) { if (r() > .3) continue; D.along(e, s, o); const off = (e.w/2-1.15)*sd, x = o.x-o.dz*off, z = o.z+o.dx*off, q = D.nearest(x, z, f => f !== e && f.cls !== 'track', 1); if (q && q.d < q.e.w/2+2.5 || surfAt(x, z) !== 2) continue; const c = { x, z, dx: o.dx*sd, dz: o.dz*sd, k: r()*3 | 0, c: r()*12 | 0 }; this.parked.push(c); const k = Math.floor(x/16)+','+Math.floor(z/16); (this.pcell.get(k) || this.pcell.set(k, []).get(k)).push(c); } }
  }
  parkLots(){ const r = rng(21); for (const [x, z, dx, dz] of D.lots || []) if (!D.solid(x+dx*2, z+dz*2) && !D.solid(x-dx*2, z-dz*2) && surfAt(x, z) !== 2) this.addParked({ x, z, dx, dz, k: r()*3 | 0, c: r()*12 | 0, up: .03 }); }
  addParked(c){ this.parked.push(c); const k = Math.floor(c.x/16)+','+Math.floor(c.z/16); (this.pcell.get(k) || this.pcell.set(k, []).get(k)).push(c); this.px = undefined; }
  showParked(x, z){
    if (this.px !== undefined && Math.hypot(x-this.px, z-this.pz) < 40) return; this.px = x; this.pz = z; const n = [0, 0, 0], col = new THREE.Color();
    for (const c of this.parked) if (Math.abs(c.x-x) < 380 && Math.abs(c.z-z) < 380 && n[c.k] < 500) { const m = this.P[c.k], i = n[c.k]++; pose(_m, c.x, c.z, c.dx, c.dz, c.up ? hAt(c.x, c.z)+c.up : undefined); m.setMatrixAt(i, _m); m.setColorAt(i, col.set(PAINT[c.c])); }
    this.P.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
  }
  spawn(c, x, z, first){
    for (let t = 0; t < 30; t++) { const a = this.r()*6.283, R = first ? 60+this.r()*450 : 300+this.r()*220, q = D.nearest(x+Math.cos(a)*R, z+Math.sin(a)*R, e => !['service', 'track'].includes(e.cls) && e.len > 30, 1); if (!q || q.d > 60) continue; if (q.e.cls === 'residential' && this.r() < .55) continue; if (this.cars.some(o => o !== c && o.e && Math.hypot(o.x-q.x, o.z-q.z) < 14)) continue;
      c.nx = null; c.so = null; c.e = q.e; c.f = q.e.one ? q.e.one > 0 : this.r() < .5; c.s = c.f ? q.s : q.e.len-q.s; c.v = 8; c.w = 0; return; }
    c.e = null;
  }
  next(e, f){ const n = f ? e.b : e.a; let L = (D.nodes.get(n) || []).filter(o => o !== e && o.cls !== 'service' && o.cls !== 'track' && !(o.one === 1 && o.a !== n) && !(o.one === -1 && o.b !== n)); if (!L.length) return e.one ? null : [e, !f]; const live = L.filter(o => !o.dead); if (live.length && this.r() < .92) L = live; const q = L[this.r()*L.length | 0]; return [q, q.a === n]; }
  lane(e){ const n = e.lanes >= 4 || e.w > 15.5 ? 2 : 1; return e.one ? 0 : n === 2 ? e.w*.3 : e.cls === 'residential' ? Math.max(.9, Math.min(1.9, e.w/2-3.25)) : e.w > 9 ? 1.9 : e.w*.22; }
  update(dt, px, pz, pv){
    const cnt = [0, 0, 0];
    for (const c of this.cars) {
      if (!c.e || Math.hypot(c.x-px, c.z-pz) > 640) { this.spawn(c, px, pz, !c.init); c.init = 1; if (!c.e) continue; const o = D.along(c.e, c.f ? c.s : c.e.len-c.s, O); c.x = o.x; c.z = o.z; c.dx = 0; c.dz = 0; }
      let tv = c.e.sp*.447*.95; const rem = c.e.len-c.s; if (!c.nx) c.nx = this.next(c.e, c.f);
      if (rem < 26) { const q = c.nx; if (q) { const a = D.along(c.e, c.f ? c.e.len : 0, {}), b = D.along(q[0], q[1] ? 0 : q[0].len, {}), dt_ = (a.dx*(c.f ? 1 : -1))*(b.dx*(q[1] ? 1 : -1))+(a.dz*(c.f ? 1 : -1))*(b.dz*(q[1] ? 1 : -1)); if (dt_ < .8) tv = Math.min(tv, 3.6+rem*.35); if (q[0] === c.e) tv = Math.min(tv, 2+rem*.3); } }
      const ct = control(c.e, c.f); if (ct && rem < 42) { if (ct[0] === 'signal') { if (this.phase && this.phase(ct[3], this.time) !== 2 && rem > 6) tv = Math.min(tv, Math.max(0, (rem-10)*.5)); } else if (c.so !== c.e) { tv = Math.min(tv, Math.max(0, (rem-7.5)*.5)); if (rem < 10 && c.v < .4) c.so = c.e; } }
      let gap = 1e9; const chk = (x, z) => { const ax = x-c.x, az = z-c.z, l = ax*c.dx+az*c.dz; if (l > 0 && l < 34 && Math.abs(ax*c.dz-az*c.dx) < 1.9) gap = Math.min(gap, l); };
      for (const o of this.cars) if (o !== c && o.e && o.dx*c.dx+o.dz*c.dz > -.3) chk(o.x, o.z); chk(px, pz); if (gap < 30) tv = Math.min(tv, Math.max(0, (gap-7)*.7));
      if (c.v < .3) { c.w += dt; if (c.w > 24 && Math.hypot(c.x-px, c.z-pz) > 80) { c.e = null; c.w = 0; continue; } } else c.w = 0;
      c.v += Math.max(-7*dt, Math.min(2.4*dt, tv-c.v)); c.s += c.v*dt;
      while (c.s > c.e.len) { if (!c.nx) { c.e = null; break; } c.s -= c.e.len; [c.e, c.f] = c.nx; c.nx = this.next(c.e, c.f); } if (!c.e) continue;
      const g = c.f ? 1 : -1, o = D.along(c.e, c.f ? c.s : c.e.len-c.s, O), off = this.lane(c.e), tx = o.x-o.dz*g*off, tz = o.z+o.dx*g*off; if (!c.dx && !c.dz) { c.x = tx; c.z = tz; c.dx = o.dx*g; c.dz = o.dz*g; }
      const k = Math.min(1, dt*5); c.x += o.dx*g*c.v*dt*(1-k)+(tx-c.x)*k; c.z += o.dz*g*c.v*dt*(1-k)+(tz-c.z)*k; const kk = Math.min(1, dt*4); c.dx += (o.dx*g-c.dx)*kk; c.dz += (o.dz*g-c.dz)*kk; const l = Math.hypot(c.dx, c.dz) || 1; c.dx /= l; c.dz /= l;
      const i = cnt[c.k]++; pose(_m, c.x, c.z, c.dx, c.dz); this.M[c.k].setMatrixAt(i, _m);
    }
    this.M.forEach((m, i) => { m.count = cnt[i]; m.instanceMatrix.needsUpdate = true; }); this.showParked(px, pz);
  }
}
