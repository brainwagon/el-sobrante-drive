import * as THREE from 'three';
import { hAt } from './data.js';
import { U } from './scenery.js';
// Hawks and vultures circling on rising air near the viewer, by day; two triangles a wing, held in a shallow V
export class Birds {
  constructor(scene){
    const p = [], q = (...v) => p.push(...v); for (const s of [-1, 1]) { q(0,0,.22, s*.36,.05,.24, 0,0,-.16,  s*.36,.05,.24, s*.38,.05,-.14, 0,0,-.16,  s*.36,.05,.24, s*.72,.14,.04, s*.38,.05,-.14); } q(-.05,0,.2, .05,0,.2, 0,0,.36,  -.05,0,-.12, .05,0,-.12, -.13,0,-.42,  .05,0,-.12, .13,0,-.42, -.13,0,-.42,  -.05,.02,.22, .05,.02,.22, 0,.02,-.2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
    this.o = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x2b211a, roughness: .9, side: THREE.DoubleSide }), 7); this.o.frustumCulled = false; scene.add(this.o); this.b = [];
    for (let i = 0; i < 7; i++) this.b.push({ x: 0, z: 0, y: 0, r: 22+i*7 % 30, a: i*2.1, w: .28-.012*i, s: 1.15+.25*(i%3), far: 1 });
  }
  update(dt, cam){
    this.o.visible = U.night.value < .3; if (!this.o.visible) return; const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), k = new THREE.Quaternion();
    this.b.forEach((b, i) => { if (b.far || Math.hypot(b.x-cam.x, b.z-cam.z) > 620) { const a = b.far ? i*.9+.4 : Math.random()*6.283, d = b.far ? 130+i*55 : 380+Math.random()*180; b.x = cam.x+Math.sin(a)*d; b.z = cam.z+Math.cos(a)*d; b.y = hAt(b.x, b.z)+28+(i*29 % 55); b.far = 0; }
      b.a += b.w*dt; b.x += .9*dt; const h = b.y+Math.sin(b.a*.31+i)*6, flap = Math.sin(U.time.value*.23+i*1.9) > .86 ? Math.sin(U.time.value*11)*.16 : 0;
      e.set(0, b.a+Math.PI/2, .38+flap); m.compose(new THREE.Vector3(b.x+Math.sin(b.a)*b.r, h, b.z+Math.cos(b.a)*b.r), k.setFromEuler(e), new THREE.Vector3(b.s, b.s*(1+flap*4), b.s)); this.o.setMatrixAt(i, m); }); this.o.instanceMatrix.needsUpdate = true;
  }
}
