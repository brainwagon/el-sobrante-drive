import * as THREE from 'three';
import { D, CH, hAt, rng } from './data.js';
import { U } from './scenery.js';
// Leaf sprays: left half broad leaves, right half narrow leaves / needles
function leafTex(){
  const S = 512, c = document.createElement('canvas'); c.width = S*2; c.height = S; const g = c.getContext('2d'), r = rng(5);
  for (let k = 0; k < 2; k++) { const ox = k*S+S/2, oy = S/2, tw = [];
    for (let i = 0; i < 26; i++) { const a = i*2.39996+r()*.6, l = S*(.2+.27*r()), b = (r()-.5)*.9; tw.push([a, l, b]); g.strokeStyle = 'rgb(92,80,62)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ox, oy); g.quadraticCurveTo(ox+Math.cos(a)*l*.5, oy+Math.sin(a)*l*.5, ox+Math.cos(a+b)*l, oy+Math.sin(a+b)*l); g.stroke(); }
    const n = k ? 2100 : 1500; for (let i = 0; i < n; i++) { const [a, l, b] = tw[r()*tw.length | 0], t = Math.sqrt(r()), A = a+b*t*t, x = ox+Math.cos(A)*l*t+(r()-.5)*44, y = oy+Math.sin(A)*l*t+(r()-.5)*44, e = i/n, v = 78+e*105+r()*62; if (Math.hypot(x-ox, y-oy) > S*.47) continue;
      g.save(); g.translate(x, y); g.rotate(k ? A+1.57+(r()-.5)*1.3 : r()*6.283); g.fillStyle = `rgb(${v*(.94+.1*r())|0},${v|0},${v*.86|0})`; g.beginPath(); k ? g.ellipse(0, 0, 2.6, 13+r()*9, 0, 0, 6.3) : g.ellipse(0, 0, 5+r()*3.5, 9+r()*5, 0, 0, 6.3); g.fill(); g.restore(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// Unit trees: radius 1, height 1. Shapes: 0 spreading oak, 1 upright street tree, 2 lopsided broadleaf, 3 tall eucalyptus, 4 bushy eucalyptus, 5 redwood/fir, 6 pine/cypress, 7 shrub
export const NV = 8, KIND = [[0, 1, 2], [3, 4], [5, 6], [7]];
function treeGeo(id){
  const ty = [0, 0, 0, 1, 1, 2, 2, 3][id], r = rng(31+id*7), p = [], n = [], uv = [], c = [], ix = [], asp = [.32, .24, .28, .17, .2, .2, .24, .6][id], half = ty === 1 || ty === 2 ? .5 : 0;
  const card = (x, y, z, s, sh, nx, ny, nz, tilt = 1.3) => { const a = r()*6.283, t = (r()-.5)*tilt, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t), b = p.length/3, sp = r()*6.283, cp = Math.cos(sp), sq = Math.sin(sp);
    for (const [u0, v0] of [[-1,-1],[1,-1],[1,1],[-1,1]]) { const u = u0*cp-v0*sq, v = u0*sq+v0*cp; p.push(x+u*s*ca-v*s*st*sa, y+v*s*ct*asp, z+u*s*sa+v*s*st*ca); n.push(nx, ny, nz); uv.push(half+(u0+1)*.25, (v0+1)/2); const q = sh*(1+.13*v); c.push(q, q, q); } ix.push(b, b+1, b+2, b, b+2, b+3); };
  const bark = ty === 1 ? [1.15, 1.05, .92] : id === 5 ? [.5, .33, .24] : [.44, .37, .3];
  const limb = (P, w0, w1) => { const m = 6; let b0 = -1; P.forEach(([x, y, z], j) => { const b = p.length/3, w = w0+(w1-w0)*j/(P.length-1); for (let i = 0; i <= m; i++) { const a = i/m*6.283, X = Math.cos(a), Z = Math.sin(a), k = .85+.3*r(); p.push(x+X*w, y, z+Z*w); n.push(X, .2, Z); uv.push(-1, -1); c.push(bark[0]*k, bark[1]*k, bark[2]*k); if (i && b0 >= 0) { const q = b+i, o = b0+i; ix.push(o-1, q-1, o, o, q-1, q); } } b0 = b; }); };
  // a clump of sprays; shading follows both the clump and the whole crown so the tree reads as one lit mass
  const clump = (x, y, z, R, H, m, s, cy, low, high) => { for (let i = 0; i < m; i++) { const ph = Math.acos(1-2*(i+.5)/m), th = i*2.39996+r()*.7, q = .55+.45*Math.sqrt(r()), nx = Math.sin(ph)*Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph)*Math.sin(th), X = x+nx*R*q, Y = y+ny*H*q, Z = z+nz*R*q, o = Math.hypot(X, Z, (Y-cy)*1.6), up = (Y-low)/(high-low); let ax = X*.8+nx*.5, ay = (Y-cy)*1.7+ny*.45+.35, az = Z*.8+nz*.5; const l = Math.hypot(ax, ay, az) || 1; card(X, Y, Z, s*(.75+.5*r()), Math.min(1.12, .26+.36*Math.min(1, o)+.34*up+.16*ny+.12*r()), ax/l, ay/l, az/l); } };
  const crown = (tr, C, m, s, w, H0, H1, cy, low) => { limb(tr, w, w*.55); const top = tr[tr.length-1]; for (const [x, y, z, R, H] of C) { const f = .35+.5*r(), a = tr[tr.length-2], q = [a[0]+(top[0]-a[0])*f, a[1]+(top[1]-a[1])*f, a[2]+(top[2]-a[2])*f]; limb([q, [(q[0]+x)/2, (q[1]+y)/2-.03, (q[2]+z)/2], [x, y, z]], w*.45, w*.12); clump(x, y, z, R, H, Math.round(m*R/.45), s, cy, low, H1); } };
  const ring = (k, rad, y, R, H, j) => Array.from({ length: k }, (_, i) => { const a = i/k*6.283+j+(r()-.5)*.6, q = rad*(.8+.4*r()); return [Math.cos(a)*q, y+(r()-.5)*.13, Math.sin(a)*q, R*(.85+.3*r()), H*(.85+.3*r())]; });
  if (id === 0) crown([[0, -.05, 0], [.04, .16, .02], [0, .4, .04]], [...ring(6, .58, .46, .42, .2, 0), ...ring(4, .3, .7, .45, .2, .5), [.05, .82, 0, .36, .15]], 15, .3, .09, 0, 1, .5, .2);
  if (id === 1) crown([[0, -.05, 0], [.02, .22, 0], [0, .6, .02]], [...ring(5, .42, .42, .42, .17, .3), ...ring(4, .36, .65, .42, .16, 0), [0, .84, 0, .36, .13]], 16, .3, .07, 0, 1, .55, .22);
  if (id === 2) crown([[0, -.05, 0], [-.05, .2, .03], [.12, .5, 0]], [...ring(4, .5, .42, .42, .17, .9), [.45, .62, .1, .42, .17], [-.2, .68, .3, .42, .16], [.1, .82, -.12, .42, .15], [.3, .5, -.45, .34, .14]], 16, .3, .085, 0, 1, .55, .2);
  if (id === 3) crown([[0, -.04, 0], [.04, .35, .02], [-.05, .62, 0], [.03, .86, 0]], [...ring(3, .55, .56, .36, .09, .2), ...ring(4, .45, .73, .4, .1, 1), [.12, .9, .05, .42, .09], [-.2, .84, -.15, .36, .08]], 17, .32, .06, 0, 1, .7, .42);
  if (id === 4) crown([[0, -.04, 0], [.05, .25, 0], [0, .55, .04], [.02, .75, 0]], [...ring(4, .5, .42, .4, .11, .5), ...ring(5, .5, .62, .42, .12, 0), ...ring(3, .28, .83, .42, .12, .4)], 14, .32, .06, 0, 1, .6, .28);
  if (id === 5) { limb([[0, -.04, 0], [0, .5, 0], [0, .97, 0]], .075, .012); for (let i = 0; i < 128; i++) { const t = Math.pow(i/128, .8), R = (1-t)*.86+.04, a = i*2.39996, q = .45+.55*Math.sqrt(r()), X = Math.cos(a), Z = Math.sin(a); card(X*R*q, .1+t*.88-q*R*.06, Z*R*q, .27*(1-t*.6), .3+.3*t+.42*q*q, X*.75, .55, Z*.75, 2.2); } }
  if (id === 6) crown([[0, -.04, 0], [.03, .3, 0], [0, .65, .02], [0, .85, 0]], [...ring(4, .5, .38, .4, .1, .2), ...ring(4, .44, .56, .38, .1, .9), ...ring(3, .3, .73, .36, .1, .3), [0, .88, 0, .3, .1]], 15, .29, .065, 0, 1, .55, .25);
  if (id === 7) for (const q of [...ring(5, .45, .34, .46, .28, 0), [0, .58, 0, .5, .33]]) clump(...q, 9, .36, .3, 0, 1);
  const g = new THREE.BufferGeometry(), f = (k, a, m) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, m)); f('position', p, 3); f('normal', n, 3); f('uv', uv, 2); f('color', c, 3); g.setIndex(ix); return g;
}
const HEAD = 'attribute vec4 iA; attribute vec4 iB; uniform vec3 uCam; uniform float uNear; uniform float uTime; varying vec3 vT;\n';
export class Trees {
  constructor(scene, renderer){
    this.scene = scene; const leaf = leafTex(), geos = Array.from({ length: NV }, (_, i) => treeGeo(i)); this.near = []; this.meshes = [];
    const raw = D.treeRaw; let o = 0; const per = []; D.trunks = new Map();
    for (let k = 0; k < 256; k++) {
      const n = D.treeCount[k], lists = Array.from({ length: NV }, () => []), cx = -D.half+(k%16+.5)*CH, cz = -D.half+((k>>4)+.5)*CH;
      for (let i = 0; i < n; i++, o += 10) {
        const x = raw.getUint16(o, true)/9-D.half, z = raw.getUint16(o+2, true)/9-D.half, h = raw.getUint8(o+4)/4, ty = raw.getUint8(o+9), r = Math.max(raw.getUint8(o+5)/30, h*[.23, .15, .19, .4][ty]), v = ((i*7919) % 97)/97;
        let R = raw.getUint8(o+6)/255, G = raw.getUint8(o+7)/255, B = raw.getUint8(o+8)/255; // photo colour, pulled toward foliage green
        const lum = Math.min(.36, .085+(R+G+B)/3*.46)*(.8+.4*v), gr = Math.min(1, Math.max(0, (G-(R+B)/2)*7+.35)), wm = v > .93 ? .35 : 0; R = lum*(1.12-.32*gr+wm); G = lum*(1.03+.12*gr); B = lum*(.62-.14*gr);
        if (ty === 1) { R *= .92; B *= 1.35; } if (ty === 2) { R *= .68; G *= .78; B *= .85; }
        const id = KIND[ty][((i*31+k*17) % 101)*KIND[ty].length/101 | 0]; lists[id].push([x-cx, hAt(x, z)-.05, z-cz, v*6.28, r, h, (Math.min(255, R*255)|0)*65536+(Math.min(255, G*255)|0)*256+(Math.min(255, B*255)|0), id]);
        if (ty !== 3) { const q = Math.floor(x/12)+','+Math.floor(z/12); let l = D.trunks.get(q); if (!l) D.trunks.set(q, l = []); l.push(x, z, .12+h*.018); }
      }
      per.push({ cx, cz, lists });
    }
    const imp = this.impostors(geos, leaf, renderer);
    const sway = 'float sw=sin(uTime*1.3+iA.x*.3+iA.z*.2+transformed.y*3.)*.018*transformed.y;';
    const nearV = `float ds=distance((modelMatrix*vec4(iA.xyz,1.)).xz,uCam.xz); float ca=cos(iA.w),sa=sin(iA.w); transformed=ds>uNear?vec3(0.):vec3(ca*transformed.x-sa*transformed.z,transformed.y,sa*transformed.x+ca*transformed.z); ${sway} transformed=transformed*vec3(iB.x,iB.y,iB.x)+(ds>uNear?vec3(0.,-900.,0.):iA.xyz)+vec3(sw,0.,sw)*iB.y; vT=vec3(floor(iB.z/65536.),floor(mod(iB.z,65536.)/256.),mod(iB.z,256.))/255.;`;
    const hook = (m, vs, nrm, key, trunkUV) => { m.onBeforeCompile = s => { s.uniforms.uCam = U.cam; s.uniforms.uNear = U.near; s.uniforms.uTime = U.time;
        s.vertexShader = HEAD + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vs); if (nrm) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + nrm);
        s.fragmentShader = 'varying vec3 vT;\n' + s.fragmentShader; if (trunkUV) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n vec4 tx=vMapUv.x<-.5?vec4(1.):texture2D(map,vMapUv); diffuseColor*=tx; if(vMapUv.x>-.5) diffuseColor.rgb*=vT*1.5; else diffuseColor.rgb*=.42;\n#endif'); else s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb*=vT*1.5;'); }; m.customProgramCacheKey = () => key; return m; };
    this.matN = hook(new THREE.MeshLambertMaterial({ map: leaf, alphaTest: .42, vertexColors: true, side: THREE.DoubleSide }), nearV, 'float cn=cos(iA.w),sn=sin(iA.w); objectNormal=vec3(cn*objectNormal.x-sn*objectNormal.z,objectNormal.y,sn*objectNormal.x+cn*objectNormal.z);', 'treeN', true);
    // stop three.js flipping normals on back faces of leaf cards
    const f0 = this.matN.onBeforeCompile; this.matN.onBeforeCompile = s => { f0(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
    this.matD = hook(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaf, alphaTest: .42, side: THREE.DoubleSide }), nearV, null, 'treeD', true);
    const farV = `vec3 wp=(modelMatrix*vec4(iA.xyz,1.)).xyz; vec2 td=normalize(uCam.xz-wp.xz+1e-4); float ds=distance(wp.xz,uCam.xz); vec3 rt=vec3(td.y,0.,-td.x); float up=clamp((uCam.y-wp.y-iB.y)/max(ds,1.),0.,1.2); vec3 vu=normalize(vec3(-td.x*up,1.,-td.y*up)); float tp=step(.95,up); vec2 cr=vec2(cos(iA.w),sin(iA.w)); vec3 q=tp>.5?vec3((position.x*cr.x-(position.y*2.-1.)*cr.y)*iB.x*1.25,iB.y*.72,(position.x*cr.y+(position.y*2.-1.)*cr.x)*iB.x*1.25):rt*position.x*iB.x*1.25+vu*position.y*iB.y*1.05*mix(1.,.85,up); transformed=ds<=uNear?vec3(0.,-900.,0.):iA.xyz+q; vT=vec3(floor(iB.z/65536.),floor(mod(iB.z,65536.)/256.),mod(iB.z,256.))/255.;
      #ifdef USE_MAP
      vMapUv=vec2((uv.x+iB.w)/8.,(uv.y+tp)*.5);
      #endif`;
    this.matF = hook(new THREE.MeshLambertMaterial({ map: imp, alphaTest: .35, side: THREE.DoubleSide }), farV, 'objectNormal=normalize(vec3(normalize(uCam.xz-(modelMatrix*vec4(iA.xyz,1.)).xz+1e-4)*.35,1.).xzy);', 'treeF', false);
    const f1 = this.matF.onBeforeCompile; this.matF.onBeforeCompile = s => { f1(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1,-.02,0, 1,-.02,0, 1,.98,0, -1,.98,0], 3)); quad.setAttribute('normal', new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0], 3)); quad.setAttribute('uv', new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1], 2)); quad.setIndex([0,1,2,0,2,3]);
    const inst = (base, L, c) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); const a = new Float32Array(L.length*4), b = new Float32Array(L.length*4); let lo = 1e9, hi = -1e9; L.forEach((t, i) => { a.set(t.slice(0, 4), i*4); b.set(t.slice(4), i*4); lo = Math.min(lo, t[1]); hi = Math.max(hi, t[1]+t[5]); }); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = L.length; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (lo+hi)/2, 0), Math.hypot(CH*.72, (hi-lo)/2+5)); return g; };
    this.shrubs = (L, c) => { const q = new THREE.Mesh(inst(geos[7], L, c), this.matN); q.customDepthMaterial = this.matD; q.castShadow = q.receiveShadow = true; return q; };
    for (const c of per) {
      const all = c.lists.flat(); if (!all.length) continue;
      const m = new THREE.Mesh(inst(quad, all, c), this.matF); m.position.set(c.cx, 0, c.cz); scene.add(m);
      const g = new THREE.Group(); g.position.set(c.cx, 0, c.cz); g.visible = false; c.lists.forEach((l, t) => { if (!l.length) return; const q = new THREE.Mesh(inst(geos[t], l, c), this.matN); q.customDepthMaterial = this.matD; q.castShadow = true; q.receiveShadow = true; g.add(q); }); scene.add(g);
      this.meshes.push({ cx: c.cx, cz: c.cz, g, m });
    }
  }
  impostors(geos, leaf, R){
    const rt = new THREE.WebGLRenderTarget(2048, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }), s = new THREE.Scene();
    // White-tinted capture: instance colour is multiplied in later
    const m = new THREE.ShaderMaterial({ uniforms: { map: { value: leaf } }, side: THREE.DoubleSide, vertexColors: true, vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vU=uv; vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D map; varying vec2 vU; varying vec3 vC; void main(){ vec4 t=vU.x<-.5?vec4(vec3(.55),1.):texture2D(map,vU); if(t.a<.42) discard; gl_FragColor=vec4(t.rgb*vC,1.); }' });
    geos.forEach((g, i) => { const o = new THREE.Mesh(g, m); o.position.x = i*2.5; s.add(o); });
    const cam = new THREE.OrthographicCamera(-1.25, 18.75, 1.03, -.02, -20, 20), old = R.getClearColor(new THREE.Color()), oa = R.getClearAlpha(); const top = new THREE.OrthographicCamera(-1.25, 18.75, 1.25, -1.25, -20, 20); top.position.y = 5; top.up.set(0, 0, -1); top.lookAt(0, 0, 0); R.setClearColor(0x55602f, 0); R.setRenderTarget(rt); R.clear(); const ac = R.autoClear; R.autoClear = false; rt.viewport.set(0, 0, 2048, 512); R.setRenderTarget(rt); R.render(s, cam); rt.viewport.set(0, 512, 2048, 512); R.setRenderTarget(rt); R.render(s, top); rt.viewport.set(0, 0, 2048, 1024); R.autoClear = ac; R.setRenderTarget(null); R.setClearColor(old, oa); return rt.texture;
  }
  update(x, z){ for (const c of this.meshes) c.g.visible = Math.max(Math.abs(x-c.cx), Math.abs(z-c.cz)) < CH/2+U.near.value+8; }
}
