// Decoding of the packed world data and basic height queries
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function gunzip(s){
  const r = new Response(new Blob([b64(s)]).stream().pipeThrough(new DecompressionStream('gzip')));
  return new Uint8Array(await r.arrayBuffer());
}
export const N = 3457, STEP = 2, CH = 432, NC = 16;
export const D = { };
export async function loadWorld(progress){
  const W = window.WORLD, m = W.meta; Object.assign(D, m); const H2 = m.half;
  progress('Unpacking terrain');
  const g = await gunzip(W.grid), n = N * N, h = new Float32Array(n), q = new Int32Array(n);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    let d = g[k] | (g[n + k] << 8); if (d > 32767) d -= 65536;
    let p = 0; if (i && j) p = q[k-1] + q[k-N] - q[k-N-1]; else if (i) p = q[k-1]; else if (j) p = q[k-N];
    q[k] = p + d; h[k] = q[k] / 50;
  }
  D.H = h; D.mask = await gunzip(W.carve);
  progress('Unpacking roads');
  const J = async s => JSON.parse(new TextDecoder().decode(await gunzip(s)));
  const rb = (await gunzip(W.roads)).buffer; const hd = new Uint32Array(rb, 0, 256 * 9); let o = 256 * 36; D.roads = [];
  for (let c = 0; c < 256; c++) {
    const [rv, ri, sv, si, cu, mk, ed, dv, di] = hd.subarray(c * 9, c * 9 + 9), t = (T, l) => { const a = new T(rb, o, l); o += l * 2; return a; };
    D.roads.push({ rv: t(Int16Array, rv*2), ri: t(Uint16Array, ri), sv: t(Int16Array, sv*2), si: t(Uint16Array, si), cu: t(Int16Array, cu*4), mk: t(Int16Array, mk*8), mc: t(Uint16Array, mk), ed: t(Int16Array, ed*4), dv: t(Int16Array, dv*2), di: t(Uint16Array, di) });
  }
  [D.graph, D.props, D.build] = await Promise.all([J(W.graph), J(W.props), J(W.build)]);
  progress('Planting trees');
  const tb = (await gunzip(W.trees)).buffer; D.treeCount = new Uint32Array(tb, 0, 256); D.treeRaw = new DataView(tb, 1024); D.treeN = (tb.byteLength - 1024) / 10;
  D.far = new Int16Array((await gunzip(W.far)).buffer);
  window.WORLD = null;
}
export function hAt(x, z){
  const H = D.H, u = Math.min(Math.max((x + D.half) / STEP, 0), N - 1.001), v = Math.min(Math.max((z + D.half) / STEP, 0), N - 1.001);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (H[k] * (1-a) + H[k+1] * a) * (1-b) + (H[k+N] * (1-a) + H[k+N+1] * a) * b;
}
export function nAt(x, z, o, e = 2){
  const dx = (hAt(x - e, z) - hAt(x + e, z)) / (2*e), dz = (hAt(x, z - e) - hAt(x, z + e)) / (2*e), l = 1 / Math.hypot(dx, 1, dz);
  o.x = dx * l; o.y = l; o.z = dz * l; return o;
}
// 2 = paved road, 1 = sidewalk/verge next to a road, 0 = open ground
export function surfAt(x, z){
  const i = Math.round((x + D.half) / STEP), j = Math.round((z + D.half) / STEP); if (i < 0 || j < 0 || i >= N || j >= N) return 0;
  const m = D.mask[j * N + i]; return m & 2 ? 2 : m & 1;
}
export const veg = (x, z) => { const i = Math.round((x + D.half) / STEP), j = Math.round((z + D.half) / STEP); return i < 0 || j < 0 || i >= N || j >= N ? 0 : D.mask[j * N + i] >> 2; };
export function rng(s){ return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Road graph with nearest-edge lookup
export function buildGraph(){
  const G = D.graph, E = G.edges.map((e, id) => {
    const [a, b, c, n, one, w, sp, lanes, dens, xy] = e, p = [], s = [0];
    for (let i = 0; i < xy.length; i += 2) p.push([xy[i], xy[i+1]]);
    for (let i = 1; i < p.length; i++) s.push(s[i-1] + Math.hypot(p[i][0]-p[i-1][0], p[i][1]-p[i-1][1]));
    const cls = G.cls[c], def = { motorway: 65, primary: 40, secondary: 35, tertiary: 30, service: 15, track: 15 }[cls] || 25;
    return { id, a, b, cls, name: G.names[n], one, w, sp: sp || def, posted: !!sp, lanes, dens, p, s, len: s[s.length-1] };
  });
  const node = new Map(), cell = new Map(), add = (k, v) => { let l = cell.get(k); if (!l) cell.set(k, l = []); l.push(v); };
  for (const e of E) {
    for (const n of [e.a, e.b]) { if (!node.has(n)) node.set(n, []); node.get(n).push(e); }
    for (let i = 1; i < e.p.length; i++) {
      const [x0, z0] = e.p[i-1], [x1, z1] = e.p[i];
      for (let X = Math.floor(Math.min(x0, x1)/40); X <= Math.floor(Math.max(x0, x1)/40); X++) for (let Z = Math.floor(Math.min(z0, z1)/40); Z <= Math.floor(Math.max(z0, z1)/40); Z++) add(X + ',' + Z, [e, i]);
    }
  }
  D.edges = E; D.nodes = node;
  // roads that only lead to dead ends
  const deg = new Map(), through = e => e.cls !== 'service' && e.cls !== 'track'; for (const e of E) if (through(e)) { deg.set(e.a, (deg.get(e.a) || 0)+1); deg.set(e.b, (deg.get(e.b) || 0)+1); }
  for (let ch = true; ch;) { ch = false; for (const e of E) if (through(e) && !e.dead && (deg.get(e.a) < 2 || deg.get(e.b) < 2)) { e.dead = ch = true; deg.set(e.a, deg.get(e.a)-1); deg.set(e.b, deg.get(e.b)-1); } }
  D.nearest = (x, z, ok, R = 2) => {
    let best = null, bd = 1e9; const X = Math.floor(x/40), Z = Math.floor(z/40);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (const [e, k] of cell.get((X+i)+','+(Z+j)) || []) {
      if (ok && !ok(e)) continue;
      const [x0, z0] = e.p[k-1], [x1, z1] = e.p[k], dx = x1-x0, dz = z1-z0, l2 = dx*dx+dz*dz || 1e-9, t = Math.min(1, Math.max(0, ((x-x0)*dx + (z-z0)*dz)/l2)), px = x0+dx*t, pz = z0+dz*t, d = Math.hypot(px-x, pz-z);
      if (d < bd) { bd = d; const l = Math.sqrt(l2); best = { e, d, x: px, z: pz, dx: dx/l, dz: dz/l, s: e.s[k-1] + l*t }; }
    }
    return best;
  };
  D.along = (e, s, o) => {
    s = Math.min(Math.max(s, 0), e.len); let i = 1; while (i < e.s.length - 1 && e.s[i] < s) i++;
    const l = e.s[i] - e.s[i-1] || 1e-6, t = (s - e.s[i-1]) / l, a = e.p[i-1], b = e.p[i];
    o.x = a[0] + (b[0]-a[0])*t; o.z = a[1] + (b[1]-a[1])*t; o.dx = (b[0]-a[0])/l; o.dz = (b[1]-a[1])/l; return o;
  };
}
