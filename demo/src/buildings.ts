// Turns building outlines into walls, roofs and floors, merged into chunks.
import * as THREE from 'three'
import { City, area, rng, type Building, type P2 } from './map'
import { NOISE, PANE, patch, U, UNIFORMS } from './glsl'
import { bay, BLANK, box, facade, FACTORY, firstFloor, FLAT, gapsOn, INNER, PLAIN, ROOF, THICK, WALL } from './interiors'
import { area as AREA } from './area'

// How a wall is built and decorated in the drawn style. TRIM is the surface code of cornices, stepped gables and chimneys.
const PLAINWALL = 0, BRICKWALL = 1, TIMBER = 2, NOUVEAU = 3, PANEL = 4, STONE = 5, GUILD = 6, TRIM = 7
const PAINTED = ['#7f8a6a', '#9a7f4a', '#7a5238', '#6f8288', '#8a4f3c', '#a39468']

const PLASTER = ['#b08a4c', '#a87a45', '#9c5e46', '#b59a66', '#8a4f3e', '#a89878', '#7f8a78', '#b88f58', '#94644c', '#a8a090']
const TILES = ['#7a3b2a', '#6f3528', '#824732', '#613a32', '#4a4a4f']

// Teika: pale render, silicate brick, concrete, and the red brick of the old factories.
const MODERN = ['#96968e', '#a39c88', '#808488', '#8c8f8c', '#a5a08e', '#74797c', '#8a9088'], BRICK = '#8a4a36', TAR = ['#34353a', '#3b3a38', '#45433f']

export class Chunk {
  group = 0; grp: number[] = []; style = 0; sty: number[] = []
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; data: number[] = []
  tri(a: number[], b: number[], c: number[], uvs: number[][], colour: THREE.Color, d: number[], up: boolean | THREE.Vector3 = false) {
    const n = new THREE.Vector3().subVectors(new THREE.Vector3(...(b as [number, number, number])), new THREE.Vector3(...(a as [number, number, number]))).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]))
    if (n.lengthSq() < 1e-10) return
    n.normalize()
    if (up && (up === true ? n.y : n.dot(up)) < 0) { [b, c] = [c, b]; uvs = [uvs[0], uvs[2], uvs[1]]; n.negate() }
    for (const [i, p] of [a, b, c].entries()) { this.pos.push(...p); this.nor.push(n.x, n.y, n.z); this.col.push(colour.r, colour.g, colour.b); this.uv.push(...uvs[i]); this.data.push(...d); this.grp.push(this.group); this.sty.push(this.style) }
  }
  quad(a: number[], b: number[], c: number[], e: number[], uv: number[][], colour: THREE.Color, d: number[], want: THREE.Vector3) { this.tri(a, b, c, [uv[0], uv[1], uv[2]], colour, d, want); this.tri(a, c, e, [uv[0], uv[2], uv[3]], colour, d, want) }
  /** An upright box: centre, direction of its length, half length, half width, bottom and top. */
  block(x: number, z: number, dx: number, dz: number, hl: number, hw: number, y0: number, y1: number, colour: THREE.Color, d: number[], u0 = 0, v0 = 0) {
    const px = [x - dx * hl + dz * hw, x + dx * hl + dz * hw, x + dx * hl - dz * hw, x - dx * hl - dz * hw], pz = [z - dz * hl - dx * hw, z + dz * hl - dx * hw, z + dz * hl + dx * hw, z - dz * hl + dx * hw], v1 = v0 + y1 - y0
    const put = (i: number, y: number, nx: number, ny: number, nz: number, u: number, v: number) => { this.pos.push(px[i], y, pz[i]); this.nor.push(nx, ny, nz); this.col.push(colour.r, colour.g, colour.b); this.uv.push(u, v); this.data.push(d[0], d[1], d[2], d[3]); this.grp.push(this.group); this.sty.push(this.style) }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3, side = i & 1, nx = [dz, dx, -dz, -dx][i], nz = [-dx, dz, dx, -dz][i], len = side ? hw * 2 : hl * 2, ua = u0 + (i > 1 ? len : 0), ub = u0 + (i > 1 ? 0 : len)
      put(i, y0, nx, 0, nz, ua, v0); put(i, y1, nx, 0, nz, ua, v1); put(j, y1, nx, 0, nz, ub, v1); put(i, y0, nx, 0, nz, ua, v0); put(j, y1, nx, 0, nz, ub, v1); put(j, y0, nx, 0, nz, ub, v0)
    }
    for (const i of [0, 3, 2, 0, 2, 1]) put(i, y1, 0, 1, 0, u0, v1)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [name, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['aUv', this.uv, 2], ['aData', this.data, 4], ['aGroup', this.grp, 1], ['aStyle', this.sty, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n))
    return g
  }
}

function clip(p: P2[], side: (q: P2) => number): P2[] {
  const out: P2[] = []
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], sa = side(a), sb = side(b); if (sa >= 0) out.push(a); if (sa > 0 !== sb > 0 && sa !== sb) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) } })
  return out
}

function addBuilding(ch: Chunk, b: Building, city: City, chimneys: Map<number, THREE.Vector3>) {
  ch.group = b.group
  const r = rng(b.id), seed = b.seed, y0 = b.base, bx = box(b.p), size = area(b.p)
  const modern = AREA.style === 'modern', shades = modern ? MODERN : PLASTER, works = b.use === 'works' || /hangar|garage/.test(b.kind)
  const wallC = new THREE.Color(/brick/.test(b.material || '') || (modern && works && r() < 0.55) ? BRICK : shades[(r() * shades.length) | 0]), roofC = new THREE.Color(TILES[(r() * TILES.length) | 0])
  const own = (target: THREE.Color, s?: string) => { if (s && (/^#[0-9a-f]{3,6}$/i.test(s) || s.toLowerCase().replace(/[^a-z]/g, '') in THREE.Color.NAMES)) target.lerp(new THREE.Color(s.startsWith('#') ? s : s.toLowerCase().replace(/[^a-z]/g, '')), 0.8) }
  own(wallC, b.colour); own(roofC, b.roofColour)
  wallC.multiplyScalar(0.72); roofC.multiplyScalar(0.8)

  let roof = b.roof
  const compact = size / bx.a
  if (!roof || roof === 'side_hipped') roof = b.kind === 'part' && !b.roof ? 'flat' : b.holes.length === 0 && compact > 0.62 && bx.w < 24 && size > 12 && b.roofHeight !== 0 && b.min < 3 && (!modern || size < 260) ? 'gabled' : 'flat'
  if (['gambrel', 'saltbox', 'crosspitched', 'mansard', 'hipped', 'apse_gabled'].includes(roof)) roof = 'gabled'
  if (b.holes.length && roof !== 'flat') roof = 'flat'
  const eave = b.wallTop, rh = b.roofHeight ?? (roof === 'flat' ? 0 : Math.min(bx.w * 0.48, 8))
  const dir: P2 = b.across ? [-bx.dir[1], bx.dir[0]] : bx.dir, half = Math.max(0.5, (b.across ? bx.l : bx.w) / 2)
  const off = (q: P2) => -(q[0] - bx.c[0]) * dir[1] + (q[1] - bx.c[1]) * dir[0]
  const lift = (q: P2) => roof === 'gabled' ? rh * Math.max(0, 1 - Math.abs(off(q)) / half) : roof === 'skillion' ? rh * (off(q) / (half * 2) + 0.5) : 0

  // Style of the walls. Chance comes from the building's seed, so it never changes.
  const chance = (n: number) => { const v = Math.sin(seed * 913.7 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
  const guild = b.name === 'Melngalvju nams', church = /church|cathedral|chapel/.test(b.kind), brick = /brick/.test(b.material || '') || '#' + wallC.clone().multiplyScalar(1 / 0.72).getHexString() === BRICK
  const style = guild ? GUILD : church ? (brick ? BRICKWALL : STONE) : brick ? BRICKWALL : modern ? (roof === 'gabled' && eave < 8 && !works ? TIMBER : chance(1) < 0.55 ? PANEL : PLAINWALL) : chance(1) < 0.16 ? BRICKWALL : eave > 9 && size > 120 && chance(1) < 0.42 ? NOUVEAU : PLAINWALL
  if (guild) { wallC.set(0x8f3f2e); roofC.set(0x6a3428) } else if (style === BRICKWALL && !brick && !b.colour) wallC.set(['#8a4a36', '#7d4030', '#93553c'][(chance(2) * 3) | 0]).multiplyScalar(0.8); else if (style === TIMBER && !b.colour) wallC.set(PAINTED[(chance(2) * PAINTED.length) | 0]).multiplyScalar(0.8)
  ch.style = style
  const pale = wallC.clone().lerp(new THREE.Color(0x9a9078), 0.5), LIME = new THREE.Color(0xb0a68e)

  // Walls. A gabled wall gets an extra point where the ridge crosses it.
  const bottom = b.min > 0 ? y0 + b.min : y0 - 3
  const o = Math.max(b.min, 0), H = eave - o, hollow = b.min < 2.5 && bx.w > 1.4 && eave > 2, trim = new THREE.Color(0x7d725c), plain = [0, 0, seed, PLAIN]
  for (const [ri, ringPts] of [b.p, ...b.holes].entries()) for (let i = 0; i < ringPts.length; i++) {
    const n = ringPts.length, p = ringPts[i], q = ringPts[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 0.05) continue
    const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, sg = ri ? -1 : 1, out = new THREE.Vector3(dz * sg, 0, -dx * sg), kind = facade(b, len, modern), data = (k: number) => [len, H, seed, k]
    // How far the inner face is shortened or lengthened at each corner.
    const turn = (e: P2, f: P2) => { const l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1, ex = (f[0] - e[0]) / l, ez = (f[1] - e[1]) / l; return Math.max(-0.6, Math.min(0.6, (THICK * (dx * ez - dz * ex) * sg) / Math.max(0.15, 1 + dx * ex + dz * ez))) }
    const s0 = turn(ringPts[(i + n - 1) % n], p), s1 = turn(q, ringPts[(i + 2) % n])
    const outer = (u: number, y: number) => [p[0] + dx * u, y, p[1] + dz * u]
    const innerAt = (u: number, y: number) => { const c = u < 0.001 ? -s0 : u > len - 0.001 ? len + s1 : Math.max(-s0, Math.min(len + s1, u)); return [p[0] + dx * c - out.x * THICK, y, p[1] + dz * c - out.z * THICK] }
    const gaps = b.min < 2.5 ? gapsOn(p, q, city.openingsNear(p, q)) : [], cell = bay(kind, len), storey = firstFloor(kind, H)
    const blank = gaps.map((g) => (cell ? [Math.floor(g.from / cell + 0.01) * cell, Math.min(len, Math.ceil(g.to / cell - 0.01) * cell)] : [g.from, g.to]))
    const sp = off(p), sq = off(q), cuts = new Set([0, len, ...gaps.flatMap((g) => [g.from, g.to]), ...blank.flat()])
    if (roof === 'gabled' && sp > 0 !== sq > 0 && Math.abs(sp - sq) > 0.01) cuts.add((len * sp) / (sp - sq))
    const gable = roof === 'gabled' && b.min < 3 && sp > 0 !== sq > 0 && Math.min(Math.abs(sp), Math.abs(sq)) > half * 0.55 && rh > 1.5, open = !city.buildingAt(p[0] + dx * len / 2 + out.x * 0.6, p[1] + dz * len / 2 + out.z * 0.6)
    const bit = (u: number, hl: number, lo: number, hi: number, hw: number, o2: number, c: THREE.Color) => ch.block(p[0] + dx * u + out.x * o2, p[1] + dz * u + out.z * o2, dx, dz, hl, hw, y0 + lo, y0 + hi, c, [len, H, seed, TRIM], u - hl, lo)
    if (gable && ri === 0 && (guild ? rh > 10 : !modern && style !== TIMBER && !church && chance(5) < 0.45)) { // a stepped gable, as on the merchants' houses
      const ridge = (len * sp) / (sp - sq), n = guild ? 7 : Math.max(3, Math.min(6, Math.round(rh / 1.2)))
      for (const [from, to] of [[0, ridge], [len, ridge]]) for (let k = 0; k < n; k++) {
        const a = from + ((to - from) * k) / n, e = from + ((to - from) * (k + 1)) / n, lo = eave + rh * (k / n), hi = eave + rh * ((k + 1) / n) + 0.35, m = (a + e) / 2, hl = Math.abs(e - a) / 2 + 0.02
        bit(m, hl, lo - 0.3, hi, 0.2, -0.08, wallC); bit(m, hl + 0.08, hi, hi + 0.16, 0.28, -0.08, guild ? LIME : pale)
        if (guild) { const f = from === 0 ? a + 0.3 : a - 0.3; bit(f, 0.17, hi + 0.16, hi + 0.9, 0.17, -0.08, LIME); bit(f, 0.08, hi + 0.9, hi + 1.5, 0.08, -0.08, LIME) }
      }
      if (guild) { const t = eave + rh + 0.5; bit(ridge, 0.5, t, t + 1, 0.3, -0.08, LIME); bit(ridge, 0.3, t + 1, t + 2, 0.25, -0.08, wallC); bit(ridge, 0.12, t + 2, t + 3.4, 0.12, -0.08, LIME); bit(ridge, 0.24, t + 3.4, t + 3.8, 0.24, -0.08, new THREE.Color(0xd09a30)) }
    } else if (!gable && open && len > 1.6 && eave > 3.6 && b.min < 3 && Math.abs(lift(p) - lift(q)) < 0.3) { // a cornice along the eaves
      const t = eave + lift(p), big = style === NOUVEAU || guild ? 1.4 : modern ? 0.7 : 1; bit(len / 2, len / 2 + 0.1, t - 0.34 * big, t + 0.08, 0.2 * big, 0.08 * big, modern && style !== TIMBER ? wallC : pale)
      if (big > 1) bit(len / 2, len / 2 + 0.04, t - 0.62, t - 0.34 * big, 0.12, 0.06, wallC)
    }
    const us = [...cuts].filter((u) => u >= 0 && u <= len).sort((x, y) => x - y), topAt = (u: number) => eave + lift([p[0] + dx * u, p[1] + dz * u])
    for (let k = 1; k < us.length; k++) {
      const [ua, ub] = [us[k - 1], us[k]]; if (ub - ua < 0.004) continue
      const mid = (ua + ub) / 2, gap = gaps.find((g) => mid > g.from && mid < g.to), dull = blank.some(([f, t]) => mid > f && mid < t)
      const bands: [number, number | null, number][] = dull ? [[gap ? Math.min(o + gap.o.h, eave - 0.05) : bottom - y0, o + storey, BLANK], [o + storey, null, kind]] : [[bottom - y0, null, kind]]
      for (const [lo, hi, bk] of bands) {
        const ta = hi === null ? topAt(ua) : Math.min(hi, topAt(ua)), tb = hi === null ? topAt(ub) : Math.min(hi, topAt(ub)); if (Math.max(ta, tb) - lo < 0.01) continue
        const uv = [[ua, lo - o], [ub, lo - o], [ub, tb - o], [ua, ta - o]]
        ch.quad(outer(ua, y0 + lo), outer(ub, y0 + lo), outer(ub, y0 + tb), outer(ua, y0 + ta), uv, wallC, data(bk), out)
        if (hollow) ch.quad(innerAt(ua, y0 + lo), innerAt(ub, y0 + lo), innerAt(ub, y0 + tb), innerAt(ua, y0 + ta), uv, wallC, data(bk + INNER), out.clone().negate())
      }
    }
    if (hollow) for (const g of gaps) {
      const h = y0 + Math.min(o + g.o.h, eave - 0.05), along = new THREE.Vector3(dx, 0, dz), z4 = [[0, 0], [1, 0], [1, 1], [0, 1]]
      for (const [u, s] of [[g.from, 1], [g.to, -1]]) {
        ch.quad(outer(u, y0 - 1), innerAt(u, y0 - 1), innerAt(u, h), outer(u, h), z4, trim, plain, along.clone().multiplyScalar(s))
        if (g.o.leaf) { const c = u - s * 0.07; ch.block(p[0] + dx * c + out.x * 0.04, p[1] + dz * c + out.z * 0.04, dx, dz, 0.07, 0.05, y0 - 1, h + 0.14, trim, plain) } // door frame
      }
      // A pale step outside shows where the door is, even from above.
      { const c = (g.from + g.to) / 2, x = p[0] + dx * c + out.x * 0.5, z = p[1] + dz * c + out.z * 0.5; if (!city.buildingAt(p[0] + dx * c + out.x * 0.7, p[1] + dz * c + out.z * 0.7)) { const y = city.height(x, z); ch.block(x, z, dx, dz, (g.to - g.from) / 2 + 0.2, 0.5, y - 0.5, y + 0.1, new THREE.Color(0xb3ab98), plain) } }
      if (g.o.leaf) {
        const c = (g.from + g.to) / 2; ch.block(p[0] + dx * c + out.x * 0.04, p[1] + dz * c + out.z * 0.04, dx, dz, (g.to - g.from) / 2, 0.05, h, h + 0.14, trim, plain)
        // Most doors still hang, pushed open into the room.
        const dr = rng(Math.round(g.o.x * 10) * 7919 + Math.round(g.o.z * 10))
        if (dr() < 0.7) { const a = 1.35 + dr() * 0.5, hx = dx * Math.cos(a) - out.x * Math.sin(a), hz = dz * Math.cos(a) - out.z * Math.sin(a), hl = 0.52, e = innerAt(g.from + 0.05, 0); ch.block(e[0] + hx * hl, e[2] + hz * hl, hx, hz, hl, 0.03, y0 - 0.6, h - 0.05, new THREE.Color([0x4a2f1c, 0x2f3d33, 0x5a3524, 0x37424a][(dr() * 4) | 0]), plain) }
      }
    }
  }

  // Chimneys, close to the ridge. Smoke from a fire indoors leaves through the first one.
  if (b.min < 2 && size > 45 && !church && !works && b.kind !== 'roof' && b.use !== 'hall') for (let k = 0, n = size > 260 ? 3 : size > 110 ? 2 : 1; k < n; k++) {
    const s = (chance(7 + k) - 0.5) * 0.3 + (n === 1 ? 0.18 : (k + 0.5) / n - 0.5), t = (roof === 'gabled' ? 0.16 : 0.3) * (chance(11 + k) < 0.5 ? -1 : 1), L = b.across ? bx.w : bx.l
    const x = bx.c[0] + dir[0] * L * s * 0.9 - dir[1] * half * t, z = bx.c[1] + dir[1] * L * s * 0.9 + dir[0] * half * t; if (city.buildingAt(x, z)?.id !== b.id) continue
    const at = y0 + eave + lift([x, z]), top = roof === 'gabled' ? Math.max(at + 0.9, y0 + eave + rh + 0.6) : at + 1.3, c = new THREE.Color(modern && size > 260 ? 0x6a6a64 : 0x6e3f31), d = [1, 1, seed, TRIM]; ch.style = BRICKWALL
    ch.block(x, z, dir[0], dir[1], 0.42, 0.3, at - 0.9, top, c, d); ch.block(x, z, dir[0], dir[1], 0.5, 0.38, top, top + 0.16, pale, d); if (!chimneys.has(b.group)) chimneys.set(b.group, new THREE.Vector3(x, top + 0.2, z))
    ch.style = style
  }

  const rd = [bx.l, rh, seed, ROOF]
  const surface = (poly: P2[], holes: P2[][], y: (q: P2) => number, colour: THREE.Color, data: number[]) => {
    if (poly.length < 3) return
    const all = [...poly, ...holes.flat()]
    for (const f of THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(...q)), holes.map((h) => h.map((q) => new THREE.Vector2(...q))))) {
      const [i, j, k] = f.map((n) => all[n]), uv = (q: P2) => [q[0] * dir[0] + q[1] * dir[1], off(q)]
      ch.tri([i[0], y(i), i[1]], [j[0], y(j), j[1]], [k[0], y(k), k[1]], [uv(i), uv(j), uv(k)], colour, data, true)
    }
  }
  const PROFILE: Record<string, [number, number][]> = {
    pyramidal: [[1, 0], [0, 1]], cone: [[1, 0], [0, 1]],
    dome: [[1, 0], [0.93, 0.35], [0.74, 0.67], [0.42, 0.9], [0.12, 1], [0, 1.02]],
    onion: [[1, 0], [1.15, 0.2], [1, 0.45], [0.5, 0.7], [0.15, 0.88], [0, 1]],
  }
  if (roof in PROFILE) {
    const prof = PROFILE[roof], c = [b.p.reduce((s, q) => s + q[0], 0) / b.p.length, b.p.reduce((s, q) => s + q[1], 0) / b.p.length]
    const at = (q: P2, [s, h]: [number, number]) => [c[0] + (q[0] - c[0]) * s, y0 + eave + rh * h, c[1] + (q[1] - c[1]) * s]
    b.p.forEach((p, i) => { const q = b.p[(i + 1) % b.p.length]; for (let k = 1; k < prof.length; k++) { const A = at(p, prof[k - 1]), B = at(q, prof[k - 1]), C = at(q, prof[k]), D = at(p, prof[k]), z = [[0, 0], [1, 0], [1, 1], [0, 1]]; ch.tri(A, B, C, [z[0], z[1], z[2]], roofC, rd, true); ch.tri(A, C, D, [z[0], z[2], z[3]], roofC, rd, true) } })
  } else if (roof === 'gabled') {
    for (const s of [1, -1]) surface(clip(b.p, (q) => off(q) * s), [], (q) => y0 + eave + lift(q), roofC, rd)
  } else surface(b.p, b.holes, (q) => y0 + eave + lift(q), roof === 'flat' ? new THREE.Color(modern ? TAR[(r() * TAR.length) | 0] : 0x2c2b2b) : roofC, roof === 'flat' ? [size, works ? 1 : 0, seed, FLAT] : rd)

}

// When the player is in a building: no roof, nothing above this floor, and low walls on the near side.
const OWN = /* glsl */ `
if(uIn>.01&&abs(vGroup-uInside)<.5&&bayer4(gl_FragCoord.xy)<uIn){
  vec3 wn=(vec4(normalize(vNormal),0.)*viewMatrix).xyz; float hy=vWPos.y-uPlayer.y; bool skin=vData.w<7.5||vData.w>9.5;
  if((vData.w>.5&&vData.w<1.5)||(vData.w>5.5&&vData.w<6.5)||hy>2.9) discard;
  if(hy>.85){ if(skin&&dot(wn.xz,uCamH.xz)*(vData.w>9.5?-1.:1.)>.02) discard; if(!skin&&dot(vWPos.xz-uPlayer.xz,uCamH.xz)>.35) discard; }
}
`
const INDOORS = /* glsl */ `
bool indoor=kind>7.5; if(kind>8.5){ // plaster and old wallpaper, seen from inside
  float u=vUv2.x, v=vUv2.y; vec3 tint=hash21(vec2(seed*400.,1.))<.4?vec3(.16,.175,.15):hash21(vec2(seed*400.,2.))<.5?vec3(.2,.175,.13):vec3(.165,.15,.15); vec2 q=vec2(u+seed*50.,v);
  col=tint*1.35*(.6+.55*fbm(vec2(q.x*1.2,q.y*.35))); if(hash21(vec2(seed*400.,3.))<.45&&fract(u*2.4)<.3) col*=.8; if(v<1.1) col*=.66; if(v>1.1&&v<1.18) col*=1.5; if(v<.14) col*=.5;
  float bare=fbm(q*.6+9.); if(bare>.86-.3*uDecay){ vec2 b=q*vec2(3.6,9.); b.x+=mod(floor(b.y),2.)*.5; vec2 f=fract(b); col=mix(vec3(.12,.05,.034),vec3(.18,.08,.05),hash21(floor(b)))*((f.x<.12||f.y<.2)?.55:1.); }
  float damp=fbm(q*.35+40.); if(damp>.75-.2*uOver&&v<2.2*damp) col=mix(col,vec3(.028,.042,.02),.75);
  if(kind>9.5&&paneAt(kind-10.,u,v,vData.x,vData.y,seed)){ bool bar=fract(u*1.7)<.1||fract(v*1.3)<.08; col=vec3(.05); if(!bar) totalEmissiveRadiance+=uSky*.55; }
} else if(indoor) col*=.75+.4*fbm(vWPos.xz*3.+vWPos.y*2.);
else `
const DRAWN = /* glsl */ `if(uArt>.5&&!indoor&&!trim){ vec3 base=diffuseColor.rgb; float st=vStyle; bool holed=kind>.5&&kind<1.5||kind>5.5; leafy=0.;
 if(holed){ // roofs: darker than walls, so streets and rooms stand out
  float hole=fbm(w*.21+seed*90.), edge=1.02-(kind>5.5?.36:.42)*uDecay, patchy=fbm(w*.28+seed*17.); bool rim=hole>edge-.035;
  if(kind<1.5){ col=base*.8*ink(2.,vUv2,.3+.7*smoothstep(.4,.62,patchy)); if(vnoise(vUv2*.35+seed*9.)>.7) col*=.84;
    float moss=fbm(w*.5+seed*31.)+(uOver-1.)*.55; if(moss>.45) col=mix(vec3(.04,.062,.024),vec3(.058,.082,.03),step(.55,moss))*ink(6.,w,.4); else if(moss>.43) col*=.65; }
  else { col=base*.86*ink(8.,vUv2,.35+.5*smoothstep(.4,.62,patchy)); if(vnoise(floor(vUv2/vec2(4.,5.))+seed*50.)>.75) col*=1.22;
    if(vData.y>.5&&vData.x>500.){ vec2 f=vec2(mod(vUv2.x,9.)-4.5,mod(vUv2.y,7.)-3.5); if(abs(f.x)<3.&&abs(f.y)<.95){ bool bar=abs(f.x)>2.84||abs(f.y)>.8||fract(f.x*.8)<.14; col=bar?vec3(.12,.115,.1):hash21(floor(vec2(f.x*.8,0.))+floor(vUv2/vec2(9.,7.))*7.)<.2+.6*uDecay?vec3(.007):mix(vec3(.02,.03,.034),uSky*.3,.5); } }
    float grow=fbm(w*.26+seed*13.)+(uOver-1.)*.6; if(grow>.36) col=vec3(.066,.054,.035)*ink(7.,w,.4); if(grow>.43) col=mix(vec3(.09,.073,.04),grow>.52?vec3(.056,.078,.029):vec3(.042,.062,.025),uGrass)*ink(6.,w,.45); }
  if(rim) col=base*.22; else if(snowAt(w+seed*40.,kind>5.5?1.05:clamp(upward*1.25,0.,1.05))>.5) col=snowColour(w)*(kind<1.5?ink(2.,vUv2,.2):1.);
 } else { // walls: one calm colour, with detail in patches
  float u=vUv2.x, v=vUv2.y, len=vData.x, H=vData.y; vec2 q=vec2(u+floor(seed*50.),v); bool brick=st>.5&&st<1.5||st>5.5, timber=st>1.5&&st<2.5, jug=st>2.5&&st<3.5, grand=st>5.5; vec3 pale=mix(base,vec3(.42,.38,.3),.55);
  float patchy=fbm(q*.24+seed*20.), tile=brick?0.:timber?3.:st>3.5&&st<4.5?9.:st>4.5?13.:1.;
  col=base*1.18*ink(tile,q,timber?.75+.25*smoothstep(.4,.6,patchy):(brick?.12:.2)+.8*smoothstep(.45,.62,patchy));
  if(fbm(vec2(q.x*.5,q.y*.1)+seed*31.)>.6) col*=.86; if(v>H-1.&&v<H-.3) col*=.8;
  if(!brick&&!timber&&(st<.5||jug)){ float bare=fbm(q*.4+seed*20.), at=.92-.36*uDecay; if(bare>at) col=vec3(.17,.074,.045)*ink(0.,q,1.); else if(bare>at-.018) col*=.55; } // fallen plaster with a dark edge
  if(timber&&(u<.16||u>len-.16)) col=pale;
  if(v<.7) col=vec3(.1,.096,.088)*ink(13.,q,.6); else if(v<.8) col*=1.25; else if(v<1.2+1.2*vnoise(vec2(q.x*.8,3.))) col*=.84;
  float floors=max(1.,floor(H/3.2)), fh=H/floors, fy=mod(v,fh); if((st<.5||jug||brick)&&H>6.&&v>2.&&v<H-1.&&fy<.16) col=pale;
  if(grand&&v>1.){ if(fract(v/1.55)<.13) col=vec3(.4,.37,.31); if(u<.45||u>len-.45) col=vec3(.36,.33,.28)*ink(13.,q,.8); }
  if(jug&&v<H-.45&&v>H-1.35){ float a=mod(u,1.5)-.75, y=v-H+1.35; col=base*.75; if(abs(length(vec2(a,y-.85))-.5)<.09||length(vec2(a,y-.45))<.13) col=pale*1.1; if(y<.1||y>.8) col=pale; } // Art Nouveau frieze: garlands and drops
  if(kind<.5&&v<H-.5&&v>0.){
    float bays=max(1.,floor(len/2.7)); vec2 cs=vec2(len/bays,fh), id=floor(vec2(u,v)/cs), f=fract(vec2(u,v)/cs)*cs; f.x-=cs.x*.5; float h=hash21(id+floor(seed*977.)), ax=abs(f.x), top=2.55;
    if(jug&&H>6.){ if(cs.x*.5-ax<.17&&v>1.) col=pale*.92; if(id.y>.5){ float r=length(vec2(f.x,(f.y-2.62)*1.15)); if(r<.78&&f.y>2.6) col=r>.6?pale*1.1:r<.24?vec3(.3,.2,.06):base*.8; } } // half-round heads with a gilt boss
    else if(ax<.8&&f.y>top+.09&&f.y<top+.26) col=pale*1.1; else if(ax<.8&&f.y>top+.26&&f.y<top+.3+.35*(st<.5?step(ax,.62-(f.y-top-.26)*1.5):0.)) col=pale;
    if(timber&&ax>.7&&ax<1.08&&f.y>.95&&f.y<top&&hash21(id*7.+step(0.,f.x)+seed)>.35) col=(hash21(vec2(seed*91.,4.))>.5?vec3(.06,.1,.09):vec3(.16,.07,.045))*(fract(f.y*3.)<.25?.65:1.); // shutters
    if(f.y>.76&&f.y<.95&&ax<.78) col=uSnow>.15+.4*h?snowColour(q):pale*1.15; if(f.y>.62&&f.y<=.76&&ax<.72) col*=.62;
    if(ax<.7&&f.y>=.95&&f.y<top+.09){ col=pale*(timber?1.15:.95);
      if(ax<.55&&f.y<top){ float shade=f.y>top-.2||f.x<-.43?.5:1.; bool bar=ax<.05||abs(f.y-2.)<.05; vec2 pane=vec2(step(0.,f.x),step(2.,f.y));
        if(h>1.-.3*uDecay){ float k=(f.y+f.x*.12)*3.2; col=vec3(.13,.086,.05)*(.75+.5*hash21(vec2(floor(k),h*99.))); if(fract(k)<.2) col*=.35; }
        else { bool broken=hash21(id*3.+pane+seed)<.25+.6*uDecay; col=bar?vec3(.15,.138,.115):broken?vec3(.006,.008,.012):mix(vec3(.02,.03,.04),uSky*.36,fract(f.y*.62+f.x*.7+h)<.3?.75:.3)*shade; 
          if(!bar) for(int i=0;i<4;i++) if(abs(vGroup-uHearth[i].z)<.5){ vec2 d=w-uHearth[i].xy; totalEmissiveRadiance+=vec3(1.,.42,.12)*uHearth[i].w*1.5*exp(-dot(d,d)/50.)*(v<4.?1.:.3); } } } } }
  if(kind>3.5&&v>.3&&v<H-.55){
    float n=max(1.,floor(H/3.7)), sh=H/n, row=floor(v/sh), y=v-row*sh; bool glass=false, bar=false; vec2 pane=vec2(0.);
    if(kind<4.5){ float lo=row<.5?.35:1., hi=sh-.55, c=max(1.,floor(len/1.5)), cw=len/c; pane=vec2(floor(u/cw),row); float x=fract(u/cw)*cw; glass=y>lo&&y<hi&&u>.4&&u<len-.4; bar=x<.1||y<lo+.1||y>hi-.1||(row<.5&&abs(y-2.3)<.05); if(!glass&&y>=hi&&y<hi+.14) col=pale; if(!glass&&y<lo&&y>lo-.14) col*=.62; }
    else { float c=max(1.,floor(len/4.6)), cw=len/c, x=fract(u/cw)*cw-cw*.5; glass=abs(x)<1.55&&y>.95&&y<sh-.5; vec2 g=vec2(x+1.55,y-.95)/vec2(.62,.68); pane=floor(g)+vec2(floor(u/cw)*7.,row*9.); bar=fract(g.x)<.16||fract(g.y)<.15; if(abs(x)>cw*.5-.3) col*=1.2; if(abs(x)<1.75&&y>.76&&y<=.95) col=uSnow>.2?snowColour(q):pale; if(abs(x)<1.75&&y>=sh-.5&&y<sh-.24) col=pale*.9; }
    if(glass){ float ph=hash21(pane+floor(seed*911.)); col=bar?vec3(.08,.084,.082):ph<.12+.62*uDecay?vec3(.006,.008,.012):ph>.95?vec3(.11,.075,.045):mix(vec3(.018,.03,.038),uSky*.36,fract((y+u*.5)*.3)<.3?.75:.3);
      if(!bar) for(int i=0;i<4;i++) if(abs(vGroup-uHearth[i].z)<.5){ vec2 d=w-uHearth[i].xy; totalEmissiveRadiance+=vec3(1.,.42,.12)*uHearth[i].w*1.5*exp(-dot(d,d)/50.)*(v<4.?1.:.3); } } }
  if(v>H+.4&&kind<.5){ float x=u-len*.5, y=v-H; // gables: a window in the attic; on the House of the Blackheads, a clock and rows of niches
    if(grand){ vec2 c=vec2(x,y-4.6); float r=length(c); if(r<1.75) col=r>1.5?vec3(.46,.3,.07):r>1.05?vec3(.06,.12,.24)*(fract(atan(c.y,c.x)*1.9099)<.18?4.:1.):r<.16||abs(c.x)<.07&&c.y>0.||abs(c.y)<.07&&c.x>0.&&c.x<.7?vec3(.5,.33,.08):vec3(.07,.1,.19); else { float nx=abs(mod(x+.9,1.8)-.9), ny=mod(y,3.1); if(ny>.7&&ny<2.3-(nx>.3?.25:0.)&&nx<.62&&abs(x)<8.-y*.62) col=nx<.42&&ny>.85&&ny<2.1?vec3(.012,.015,.02):vec3(.42,.39,.32); } }
    else if(abs(x)<.72&&y>.75&&y<2.25){ col=pale; if(abs(x)<.5&&y>.92&&y<2.05) col=abs(x)<.05?pale*.7:vec3(.012,.015,.02); } }
  // ivy: solid masses with a ragged, leafy edge
  float reach=uOver*uOver*22.*smoothstep(.2,1.,vnoise(vec2(q.x*.16,seed*77.)))+uOver*1.6*vnoise(vec2(q.x*.9,3.)), climb=v+(fbm(q*.7)-.5)*7.; vec4 leaf=texture(uTiles,vec3(q/4.,12.),-.4);
  if(H>3.&&climb<reach-1.1*leaf.g&&leaf.g>.62-.62*max(uLeaves,.25)){ leafy=.4; float deep=step(reach-3.5,climb); vec3 lc=mix(vec3(.03,.054,.021),vec3(.046,.078,.026),deep); lc=mix(lc,vnoise(q*.6+4.)>.5?vec3(.16,.036,.02):vec3(.19,.09,.025),uAutumn); lc=mix(lc,vec3(.06,.045,.03),(1.-uLeaves)*(1.-uFresh)); col=lc*mix(1.,leaf.r*1.992,.85); }
  else if(H>3.&&climb<reach+.25&&leaf.g>.3&&uLeaves>.4) col*=.68;
  if(uSnow>.05&&v>0.&&v<uSnow*.8*vnoise(vec2(q.x*.5,seed*9.))) { col=snowColour(q); leafy=0.; }
 } }
if(uArt>.5&&kind>8.5){ // rooms: quiet walls
  float u=vUv2.x, v=vUv2.y; vec2 q=vec2(u+floor(seed*50.),v); bool glass=kind>9.5&&paneAt(kind-10.,u,v,vData.x,vData.y,seed);
  if(!glass){ vec3 tint=hash21(vec2(seed*400.,1.))<.4?vec3(.2,.22,.175):hash21(vec2(seed*400.,2.))<.5?vec3(.25,.215,.15):vec3(.21,.175,.17); col=tint*ink(1.,q,.6); if(hash21(vec2(seed*400.,3.))<.45&&fract(u*1.25)<.4) col*=.88;
    if(v<1.1) col=tint*.62*ink(3.,q.yx,.4); if(v>=1.1&&v<1.22) col=tint*1.4; if(v<.16) col=tint*.4;
    float bare=fbm(q*.5+9.), at=.86-.3*uDecay; if(bare>at) col=vec3(.16,.071,.045)*ink(0.,q,1.); else if(bare>at-.02) col*=.55; if(fbm(q*.35+40.)>.75-.2*uOver&&v<1.6) col*=vec3(.5,.62,.42); }
} else if(uArt>.5&&indoor) col=diffuseColor.rgb*1.05;
`
const COLOUR = /* glsl */ `
float upward=(vec4(normalize(vNormal),0.)*viewMatrix).y; float kind=vData.w, seed=vData.z; vec3 col=diffuseColor.rgb; float leafy=0.; vec2 w=vWPos.xz; bool trim=kind>6.5&&kind<7.5; if(trim&&uArt<.5) discard;
${INDOORS}if(trim){ col=diffuseColor.rgb*(upward>.6?1.25:1.1)*(vStyle>.5&&vStyle<1.5||vStyle>5.5?ink(0.,vUv2,.4):ink(1.,vUv2,.3)); if(upward>.6&&uSnow>.08) col=snowColour(w); }
else if(kind>5.5){ // flat roof: tar sheets, patches, factory skylights, and a young meadow
  float hole=fbm(w*.21+seed*90.); if(hole>1.02-.36*uDecay) discard; bool rim=hole>.98-.36*uDecay;
  col*=.75+.35*vnoise(w*.5+seed*9.); col*=.94+.12*hash21(floor(w*7.)); if(fract(vUv2.x/1.1)<.09||fract(vUv2.y/9.)<.012) col*=.62; if(vnoise(floor(vUv2/vec2(3.3,4.5))+seed*50.)>.8) col*=1.4;
  if(vData.y>.5&&vData.x>500.){ vec2 f=vec2(mod(vUv2.x,9.)-4.5,mod(vUv2.y,7.)-3.5); if(abs(f.x)<3.&&abs(f.y)<.95){ bool bar=abs(f.x)>2.88||abs(f.y)>.83||fract(f.x*.8)<.13; col=bar?vec3(.1,.095,.085):hash21(floor(vec2(f.x*.8,0.))+floor(vUv2/vec2(9.,7.))*7.)<.2+.6*uDecay?vec3(.007):mix(vec3(.02,.03,.034),uSky*.3,.5); } }
  float grow=fbm(w*.3+seed*13.)+(uOver-1.)*.6; if(grow>.36) col=mix(vec3(.05,.042,.026),vec3(.075,.062,.036),hash21(floor(w*6.))); if(grow>.42) col=mix(mix(vec3(.06,.05,.028),vec3(.1,.08,.042),hash21(floor(w*6.))),mix(vec3(.03,.044,.018),vec3(.06,.076,.028),hash21(floor(w*6.))),uGrass);
  if(rim) col*=.35; else if(snowAt(w+seed*40.,1.05)>.5) col=snowColour(w);
} else if(kind>.5&&kind<1.5){
  float hole=fbm(w*.21+seed*90.); if(hole>1.02-.42*uDecay) discard;
  vec2 t=vUv2*vec2(2.6,3.4); t.x+=mod(floor(t.y),2.)*.5; col*=.72+.45*hash21(floor(t)); if(fract(t.y)<.22) col*=.62;
  if(hole>.97-.42*uDecay) col*=.35; bool rim=hole>.97-.42*uDecay;
  float moss=fbm(w*.6+seed*31.)+(uOver-1.)*.55; if(moss>.42+.12*hash21(floor(w*6.))) { col=mix(vec3(.03,.05,.018),vec3(.06,.082,.028),hash21(floor(vWPos.xz*6.))); }
  if(!rim&&snowAt(w+seed*40.,clamp(upward*1.25,0.,1.05))>.5) col=snowColour(w)*(.94+.1*step(.22,fract(t.y)));
} else {
  float u=vUv2.x, v=vUv2.y, len=vData.x, H=vData.y; vec2 q=vec2(u+seed*50.,v);
  float stain=fbm(vec2(q.x*1.1,q.y*.16)); col*=.62+.6*stain; col*=.93+.12*hash21(floor(q*7.));
  float bare=fbm(q*.42+seed*20.); if(bare>.9-.36*uDecay){ vec2 b=q*vec2(3.6,9.); b.x+=mod(floor(b.y),2.)*.5; vec2 f=fract(b); col=mix(vec3(.13,.05,.032),vec3(.2,.085,.05),hash21(floor(b)))*((f.x<.12||f.y<.2)?.55:1.); }
  if(v<.7) col*=.62; if(v>H-.35&&v<H) col*=1.35; if(v>H-.5&&v<H-.35) col*=.55;
  if(kind<.5&&v<H-.5&&v>0.){
    float bays=max(1.,floor(len/2.7)), floors=max(1.,floor(H/3.2)); vec2 cs=vec2(len/bays,H/floors), id=floor(vec2(u,v)/cs), f=fract(vec2(u,v)/cs)*cs; f.x-=cs.x*.5;
    float h=hash21(id+floor(seed*977.)); bool door=false; float lo=door?.05:.95, hi=door?2.5:2.55, hw=door?.62:.55;
    if(f.y>hi+.05&&f.y<hi+.2&&abs(f.x)<hw+.2) col*=1.3; if(!door&&f.y>lo-.17&&f.y<lo&&abs(f.x)<hw+.17) col=uSnow>.15+.4*h?snowColour(q):col*1.4;
    if(abs(f.x)<hw+.09&&f.y>lo-.05&&f.y<hi+.09){
      col=vec3(.16,.145,.12)*(.7+.5*h);
      if(abs(f.x)<hw&&f.y>lo&&f.y<hi){
        if(door) col=mix(vec3(.06,.035,.022),vec3(.035,.05,.05),step(.1,h))*(abs(f.x)<.05?.4:1.);
        else if(h>1.-.3*uDecay){ float pl=floor((f.y+f.x*.12)*4.5); col=vec3(.12,.08,.048)*(.6+.6*hash21(vec2(pl,h*99.))); if(fract((f.y+f.x*.12)*4.5)<.16) col*=.25; }
        else { bool bar=abs(f.x)<.05||abs(f.y-lo-1.05)<.05; bool broken=hash21(id*3.+vec2(step(0.,f.x),step(lo+1.05,f.y))+seed)<.25+.6*uDecay;
          col=bar?vec3(.13,.12,.1):broken?vec3(.006,.007,.009):mix(vec3(.02,.028,.034),uSky*.3,.45+.25*step(.5,fract(f.y*1.1+f.x))); }
      } } }
  if(kind>3.5&&v>.3&&v<H-.55){
    float floors=max(1.,floor(H/3.7)), fh=H/floors, row=floor(v/fh), y=v-row*fh; bool glass=false; vec2 pane=vec2(0.); bool bar=false;
    if(kind<4.5){ // office: bands of glass
      float lo=row<.5?.35:1., hi=fh-.55, n=max(1.,floor(len/1.5)), cw=len/n; pane=vec2(floor(u/cw),row); float x=fract(u/cw)*cw; glass=y>lo&&y<hi&&u>.4&&u<len-.4; bar=x<.09||y<lo+.09||y>hi-.09||(row<.5&&abs(y-2.3)<.05); if(!glass&&y>=hi&&y<hi+.12) col*=1.3;
    } else { // factory: tall windows made of many small panes
      float n=max(1.,floor(len/4.6)), cw=len/n, x=fract(u/cw)*cw-cw*.5; glass=abs(x)<1.55&&y>.95&&y<fh-.5; vec2 g=vec2(x+1.55,y-.95)/vec2(.62,.68); pane=floor(g)+vec2(floor(u/cw)*7.,row*9.); bar=fract(g.x)<.15||fract(g.y)<.14; if(abs(x)>cw*.5-.28) col*=1.18; if(abs(x)<1.7&&y>.78&&y<=.95) col=uSnow>.2?snowColour(q):col*1.45;
    }
    if(glass){ float ph=hash21(pane+floor(seed*911.)); col=bar?vec3(.075,.078,.075):ph<.12+.62*uDecay?vec3(.006,.007,.009):ph>.95?vec3(.1,.07,.042):mix(vec3(.018,.03,.034),uSky*.34,.35+.4*step(.45,fract((y+u*.35)*.35))); }
  }
  // ivy climbs from the ground, thicker with overgrowth
  float reach=uOver*uOver*24.*vnoise(vec2(q.x*.13,seed*77.))+uOver*2.*vnoise(vec2(q.x*.9,3.)); float edge=v+(fbm(q*.8)-.5)*5.;
  vec2 lc=floor(q*5.5); float lh=hash21(lc); if(vData.y>3.&&edge<reach&&lh>1.-max(uLeaves,.3)+.12*uLeaves&&lh>.12+.5*smoothstep(reach-3.,reach,edge)){ leafy=1.; col=mix(vec3(.018,.036,.013),vec3(.055,.092,.026),lh*.75+.25*hash21(lc+5.)); col=mix(col,mix(vec3(.11,.022,.014),vec3(.17,.07,.02),hash21(lc+8.)),uAutumn*step(hash21(lc+2.),.85)); col=mix(col,vec3(.05,.036,.022),(1.-uLeaves)*(1.-uFresh)); }
  // snow on ledges and drifted against the foot of the wall
  float ledge=max(step(H-.5,v)*step(v,H-.36),0.); if(uSnow>.05&&v>0.&&(v<uSnow*.75*vnoise(vec2(q.x*.7,seed*9.))||(ledge>.5&&hash21(floor(q*5.))<uSnow))) { col=snowColour(q); leafy=0.; }
}
${DRAWN}if(!gl_FrontFacing) col=vec3(.022,.019,.017);
if(!indoor) col*=1.-.25*uWet; diffuseColor.rgb=col;
`
const ATTRIBUTES = 'attribute vec2 aUv; attribute vec4 aData; attribute float aGroup; attribute float aStyle;\n', VARYINGS = 'varying vec2 vUv2; varying vec4 vData; varying float vGroup; varying float vStyle;\n'
/** Shadow materials that let light through ground-floor glass, so sun, moon and lightning shine into rooms.
 *  Upper windows stay closed, because there are no ceilings to stop light falling down through the building. */
function shadow<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader = ATTRIBUTES + VARYINGS + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvUv2=aUv; vData=aData; vGroup=aGroup; vStyle=aStyle;')
    s.fragmentShader = UNIFORMS + NOISE + PANE + VARYINGS + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif(uArt<.5&&vData.w>6.5&&vData.w<7.5) discard;\n{ float k=vData.w>9.5?vData.w-10.:vData.w; if((vData.w<5.5||vData.w>9.5)&&vUv2.y<4.1) if(paneAt(k,vUv2.x,vUv2.y,vData.x,vData.y,vData.z)) discard; }')
  }
  return m
}
const depth = shadow(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })), dist = shadow(new THREE.MeshDistanceMaterial({ side: THREE.DoubleSide }))
const material = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
  attributes: ATTRIBUTES, varyings: VARYINGS, assign: 'vUv2=aUv; vData=aData; vGroup=aGroup; vStyle=aStyle;', early: OWN, colour: COLOUR, late: 'if(kind>8.5||(indoor&&texture2D(uRoom,(vWPos.xz+uExtent)/(2.*uExtent)).r>.3)) outgoingLight*=sight(vWPos.xz);', ambient: 'if(vData.w>8.5) irradiance=irradiance*1.55+vec3(.075,.08,.095)*uIndoor;',
  normal: 'if(leafy>.5) normal=normalize(normal+(vec3(hash21(floor(vWPos.xy*5.5)),hash21(floor(vWPos.zy*5.5)),.5)-.5)*1.1);',
})
material.shadowSide = THREE.DoubleSide
export function meshOf(c: Chunk) { const m = new THREE.Mesh(c.geometry(), material); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depth; m.customDistanceMaterial = dist; return m }

export function createBuildings(city: City) {
  const chunks = new Map<string, Chunk>(), chimneys = new Map<number, THREE.Vector3>()
  for (const b of city.d.buildings) {
    const k = `${Math.floor(b.p[0][0] / 90)},${Math.floor(b.p[0][1] / 90)}`
    if (!chunks.has(k)) chunks.set(k, new Chunk())
    addBuilding(chunks.get(k)!, b, city, chimneys)
  }
  const group = new THREE.Group()
  for (const c of chunks.values()) group.add(meshOf(c))
  return { group, chimneys }
}
