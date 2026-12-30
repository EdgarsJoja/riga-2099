// Loads the map of an area and answers questions about it: ground height, what is solid, what hides the player.
import * as THREE from 'three'
import { U } from './glsl'
import type { Surface } from './sound'
import { keyOf } from './world'
import { area as AREA, areaId } from './area'
import { area, bay, distance, facade, firstFloor, gapsOn, inside, planRooms, rng, useOf, type Opening, type Plan, type Use } from './interiors'
import { FLAT_ITEMS, type Item } from './furnish'
export { area, inside, rng } from './interiors'

export type P2 = [number, number]
export type Building = { id: number; p: P2[]; holes: P2[][]; name?: string; kind: string; height?: number; levels?: number; min: number; roof?: string; roofHeight?: number; across?: boolean; colour?: string; roofColour?: string; material?: string; owner?: number; wallTop: number; top: number; base: number; use: Use; group: number; seed: number }
export type Road = { p: P2[]; kind: string; w: number; s: 'asphalt' | 'cobble'; area?: boolean; bridge?: boolean; passage?: boolean }
type MapData = { size: P2; buildings: Building[]; roads: Road[]; rails: P2[][]; railways?: P2[][]; parking?: P2[][]; greens: P2[][]; water: P2[][]; trees: P2[]; lamps: P2[] }

const segDist = (x: number, z: number, a: P2, b: P2) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

const MARGIN = 60 // ground continues this far past the mapped area
const HSTEP = 2

type Seg = [P2, P2, boolean?] // the last value marks furniture, which stops the player but not the view
export type Found = { it: Item; b: Building; room: Plan['rooms'][number]; segs: Seg[] }
export class City {
  hx: number; hz: number // half size including the margin
  private hw: number; private hh: number; private heights: Float32Array
  private rw: number; private solid: Float32Array; private cover: Float32Array
  private segs = new Map<number, Seg[]>()
  circles: { x: number; z: number; r: number; min: number; tree?: boolean }[] = [] // active when overgrowth >= min
  mask!: Uint8Array; maskW = 0; maskScale = 3

  constructor(public d: MapData) {
    this.hx = d.size[0] / 2 + MARGIN; this.hz = d.size[1] / 2 + MARGIN
    this.hw = Math.ceil((this.hx * 2) / HSTEP) + 1; this.hh = Math.ceil((this.hz * 2) / HSTEP) + 1
    this.heights = this.buildHeights()
    this.rw = Math.ceil(this.hx * 2)
    this.solid = new Float32Array(this.rw * Math.ceil(this.hz * 2)); this.cover = new Float32Array(this.solid.length)
    d.buildings = d.buildings.filter((b) => b.p.some(([x, z]) => Math.abs(x) < this.hx - 2 && Math.abs(z) < this.hz - 2))
    this.buildSolids()
    this.buildMask()
    this.buildDoors()
    this.buildRoomMask()
  }

  // OSM has no ground heights. The land rises gently away from the real river bank.
  private buildHeights() {
    const out = new Float32Array(this.hw * this.hh), banks: [P2, P2][] = []
    const near = (p: P2) => Math.abs(p[0]) < this.hx + 200 && Math.abs(p[1]) < this.hz + 200
    for (const w of this.d.water) w.forEach((a, i) => { const b = w[(i + 1) % w.length]; if (near(a) || near(b)) banks.push([a, b]) })
    const decks = this.d.roads.filter((r) => r.bridge && !r.area)
    for (let j = 0; j < this.hh; j++) for (let i = 0; i < this.hw; i++) {
      const x = i * HSTEP - this.hx, z = j * HSTEP - this.hz
      let dist = 1e9
      for (const [a, b] of banks) dist = Math.min(dist, segDist(x, z, a, b))
      const wet = this.d.water.some((w) => inside(x, z, w))
      const bumps = Math.sin(x * 0.05 + Math.sin(z * 0.037) * 2) * 0.16 + Math.sin(z * 0.071 + x * 0.023) * 0.14
      let h = wet ? 0.35 - Math.min(dist / 3, 1) * 4.5 : 0.35 + 3.3 * smooth(0, 260, dist) + bumps * smooth(0, 20, dist)
      if (wet || dist < 30) {
        let dd = 1e9
        for (const r of decks) for (let k = 1; k < r.p.length; k++) dd = Math.min(dd, segDist(x, z, r.p[k - 1], r.p[k]) - r.w / 2)
        h = Math.max(h, h + (2.3 - h) * (1 - smooth(1, 4, dd)))
      }
      out[j * this.hw + i] = h
    }
    const tex = new THREE.DataTexture(out, this.hw, this.hh, THREE.RedFormat, THREE.FloatType)
    tex.needsUpdate = true
    U.uHeight.value = tex; U.uExtent.value.set(this.hx, this.hz)
    return out
  }

  height(x: number, z: number) {
    const u = Math.max(0, Math.min(this.hw - 1.001, (x + this.hx) / HSTEP)), v = Math.max(0, Math.min(this.hh - 1.001, (z + this.hz) / HSTEP))
    const i = u | 0, j = v | 0, fx = u - i, fz = v - j, H = this.heights, k = j * this.hw + i
    return (H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fz) + (H[k + this.hw] * (1 - fx) + H[k + this.hw + 1] * fx) * fz
  }

  private buildSolids() {
    const groups = new Map<number, number>()
    for (const b of this.d.buildings) {
      const key = b.owner ?? b.id; if (!groups.has(key)) groups.set(key, groups.size); b.group = groups.get(key)!
      b.use = useOf(b, AREA.style === 'modern'); b.seed = Math.floor(rng(b.id)() * 255) / 255
      const r = rng(b.id), a = area(b.p)
      const total = b.height ?? undefined
      const low = /service|shed|garage|kiosk|greenhouse|hangar/.test(b.kind), canopy = /^(roof|shelter)$/.test(b.kind)
      if (canopy && !b.min) { b.min = 2.6; b.levels = 0.85; b.roof = 'flat' }
      const guess = b.kind === 'part' ? 3 : low ? 1 : AREA.style === 'modern' ? (a < 90 ? 1 : a < 1200 ? 1 + (r() * 3 | 0) : 2 + (r() * 2 | 0)) : a < 40 ? 1 : a < 150 ? 2 + (r() * 2 | 0) : 3 + (r() * 3 | 0)
      const roofH = b.roofHeight, storey = AREA.style === 'modern' && a > 900 ? 3.9 : 3.3
      b.wallTop = total !== undefined ? total - (roofH ?? 0) : (b.levels ?? guess) * storey + 0.6
      b.wallTop = Math.max(b.wallTop, b.min + 0.3)
      b.top = total ?? b.wallTop + (roofH ?? 4)
      b.base = Math.min(...b.p.map(([x, z]) => this.height(x, z)))
      this.raster(b.p, (k) => { this.cover[k] = Math.max(this.cover[k], b.top + b.base); if (b.min < 2.5) this.solid[k] = Math.max(this.solid[k], b.top) }, b.holes)
      if (b.min < 2.5) {
        const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1])
        for (let i = Math.floor(Math.min(...xs) / 16); i <= Math.floor(Math.max(...xs) / 16); i++) for (let j = Math.floor(Math.min(...zs) / 16); j <= Math.floor(Math.max(...zs) / 16); j++) { const k = i * 100003 + j; const l = this.byCell.get(k); if (l) l.push(b); else this.byCell.set(k, [b]) }
      }
    }
  }
  private byCell = new Map<number, Building[]>(); private openingCells = new Map<number, Opening[]>(); private plans = new Map<Building, Plan>()
  openings: Opening[] = []
  /** The building standing on a point, by exact outline. */
  buildingAt(x: number, z: number, group = -1) { return (this.byCell.get(Math.floor(x / 16) * 100003 + Math.floor(z / 16)) ?? []).find((b) => (group < 0 || b.group === group) && inside(x, z, b.p) && !b.holes.some((h) => inside(x, z, h))) }
  /** Openings that could touch an edge. */
  openingsNear(a: P2, b: P2) {
    const out = new Set<Opening>(), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) + 1
    for (let i = 0; i <= n; i++) for (const o of this.openingCells.get(this.cell(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) ?? []) out.add(o)
    return [...out]
  }
  private addOpening(o: Opening) {
    this.openings.push(o)
    for (const k of new Set([-3, 0, 3].flatMap((ox) => [-3, 0, 3].map((oz) => this.cell(o.x + ox, o.z + oz))))) { const l = this.openingCells.get(k); if (l) l.push(o); else this.openingCells.set(k, [o]) }
  }

  // Every building gets a door to each separate open space it touches, so courtyards are reachable too.
  private buildDoors() {
    const ground = this.d.buildings.filter((b) => b.min < 2.5), edges = (b: Building) => [b.p, ...b.holes].flatMap((p, ri) => p.map((a, i) => { const q = p[(i + 1) % p.length], len = Math.hypot(q[0] - a[0], q[1] - a[1]), s = ri ? -1 : 1; return { a, q, len, dx: (q[0] - a[0]) / len, dz: (q[1] - a[1]) / len, nx: ((q[1] - a[1]) / len) * s, nz: (-(q[0] - a[0]) / len) * s } })).filter((e) => e.len > 0.05)
    for (const b of ground) for (const e of edges(b)) this.addSegment(e.a, e.q)
    const raw = this.segs, clearance = (x: number, z: number) => { let d = 9; for (const [a, b] of raw.get(this.cell(x, z)) ?? []) d = Math.min(d, segDist(x, z, a, b)); return d }

    // Label the separate open spaces.
    const label = new Int32Array(this.solid.length), sizes = [0], stack: number[] = []
    for (let k = 0; k < label.length; k++) {
      if (label[k] || this.solid[k] > 0) continue
      const id = sizes.length; let n = 0; label[k] = id; stack.push(k)
      while (stack.length) { const c = stack.pop()!, x = c % this.rw; n++; for (const o of [x > 0 ? c - 1 : -1, x < this.rw - 1 ? c + 1 : -1, c - this.rw, c + this.rw]) if (o >= 0 && o < label.length && !label[o] && this.solid[o] === 0) { label[o] = id; stack.push(o) } }
      sizes.push(n)
    }
    const space = (x: number, z: number) => { for (const [ox, oz] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) { const i = Math.floor(x + ox + this.hx), j = Math.floor(z + oz + this.hz), l = i < 0 || j < 0 || i >= this.rw ? 0 : label[j * this.rw + i]; if (l && sizes[l] > 3) return l } return 0 }

    // Mapped passages through buildings.
    for (const road of this.d.roads) if (road.passage) for (let i = 1; i < road.p.length; i++) {
      const [a, b] = [road.p[i - 1], road.p[i]]
      for (const g of ground) for (const e of edges(g)) {
        const rx = b[0] - a[0], rz = b[1] - a[1], den = rx * (e.q[1] - e.a[1]) - rz * (e.q[0] - e.a[0]); if (Math.abs(den) < 1e-6) continue
        const t = ((e.a[0] - a[0]) * (e.q[1] - e.a[1]) - (e.a[1] - a[1]) * (e.q[0] - e.a[0])) / den, u = ((e.a[0] - a[0]) * rz - (e.a[1] - a[1]) * rx) / den
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) this.addOpening({ x: a[0] + rx * t, z: a[1] + rz * t, nx: e.nx, nz: e.nz, w: Math.min(e.len - 0.2, 3), h: Math.min(3.2, g.wallTop - 0.3), leaf: false })
      }
    }

    const groups = new Map<number, Building[]>(); for (const b of ground) (groups.get(b.group) ?? groups.set(b.group, []).get(b.group)!).push(b)
    for (const [id, members] of groups) {
      type Spot = { x: number; z: number; nx: number; nz: number; w: number; h: number; score: number; where: number }
      const spots: Spot[] = [], r = rng(members[0].id + 3); let round = 0
      for (const b of members) for (const e of edges(b)) {
        round += e.len
        // Where parts of one building meet, the wall between them becomes a wide arch.
        if (members.length > 1) { let run = -1; for (let u = 0; ; u += 0.4) { const end = u > e.len, hit = !end && !!members.find((o) => o !== b && inside(e.a[0] + e.dx * u + e.nx * 0.3, e.a[1] + e.dz * u + e.nz * 0.3, o.p)); if (hit && run < 0) run = u; if (!hit && run >= 0) { const l = Math.min(u, e.len) - run; if (l > 0.9) { const c = run + l / 2; this.addOpening({ x: e.a[0] + e.dx * c, z: e.a[1] + e.dz * c, nx: e.nx, nz: e.nz, w: Math.max(0.9, Math.min(l - 0.2, 6)), h: Math.min(3.2, b.wallTop - 0.2), leaf: false }) } run = -1 } if (end) break } }
        const kind = facade(b, e.len, AREA.style === 'modern'), cell = bay(kind, e.len), H = b.wallTop - Math.max(b.min, 0), gate = b.use === 'works' && e.len > 6
        const w = Math.min(gate ? 2.8 : 1.3, e.len - 0.3), h = Math.min(gate ? 3.1 : 2.35, H - 0.2, firstFloor(kind, H) - 0.3); if (w < 0.85) continue
        const n = cell ? Math.round(e.len / cell) : Math.max(1, Math.floor(e.len / 3))
        for (let i = 0; i < n; i++) {
          const u = ((i + 0.5) * e.len) / n, x = e.a[0] + e.dx * u, z = e.a[1] + e.dz * u, room = Math.min(clearance(x + e.nx * 0.6, z + e.nz * 0.6), clearance(x - e.nx * 0.6, z - e.nz * 0.6))
          const next = this.buildingAt(x + e.nx * 0.6, z + e.nz * 0.6); if (next?.group === id) continue
          const where = next ? -1 : space(x + e.nx * 1.3, z + e.nz * 1.3), m = this.ground(x + e.nx * 2.5, z + e.nz * 2.5), limX = this.d.size[0] / 2 - 14, limZ = this.d.size[1] / 2 - 14
          spots.push({ x, z, nx: e.nx, nz: e.nz, w, h, where, score: Math.max(m[0], m[1]) * 2 + Math.min(e.len, 8) * 0.06 + r() * 0.6 - (room < 0.42 ? 6 : 0) - (Math.abs(x) > limX || Math.abs(z) > limZ ? 9 : 0) })
        }
      }
      spots.sort((p, q) => q.score - p.score)
      const chosen: Spot[] = [], seen = new Set<number>()
      for (const s of spots) if (s.where > 0 && s.score > -3 && !seen.has(s.where)) { seen.add(s.where); chosen.push(s) }
      for (const s of spots) if (chosen.length < Math.min(9, seen.size + Math.floor(round / 55)) && s.where > 0 && s.score > -3 && chosen.every((c) => Math.hypot(c.x - s.x, c.z - s.z) > 13)) chosen.push(s)
      if (!chosen.length && spots.length) chosen.push(spots.filter((s) => s.where < 0 && s.score > -3)[0] ?? spots[0]) // walled in on all sides: a door through to a neighbour
      for (const s of chosen) this.addOpening({ x: s.x, z: s.z, nx: s.nx, nz: s.nz, w: s.w, h: s.h, leaf: s.w < 1.6 && s.where > 0 })
    }

    // Collision walls again, now with the gaps.
    this.segs = new Map()
    for (const b of ground) for (const e of edges(b)) { let u = 0; for (const g of [...gapsOn(e.a, e.q, this.openingsNear(e.a, e.q)), { from: e.len, to: e.len }]) { if (g.from - u > 0.02) this.addSegment([e.a[0] + e.dx * u, e.a[1] + e.dz * u], [e.a[0] + e.dx * g.from, e.a[1] + e.dz * g.from]); u = g.to } }
  }

  /** The rooms of a building. Made on first use, then kept. */
  plan(b: Building) {
    let p = this.plans.get(b); if (p) return p
    const shared = this.d.buildings.some((o) => o !== b && o.group === b.group && o.min < 2.5), near = new Set<Opening>()
    for (const ringPts of [b.p, ...b.holes]) ringPts.forEach((a, i) => this.openingsNear(a, ringPts[(i + 1) % ringPts.length]).forEach((o) => near.add(o)))
    p = planRooms(b, [...near], shared, AREA.style === 'old'); this.plans.set(b, p)
    for (const w of p.walls) { const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), at = (t: number): P2 => [w.a[0] + ((w.b[0] - w.a[0]) * t) / len, w.a[1] + ((w.b[1] - w.a[1]) * t) / len]; let u = 0; for (const g of [...w.gaps, { from: len, to: len }]) { if (g.from - u > 0.02) this.addSegment(at(u), at(g.from)); u = g.to } }
    for (const [x, z] of p.columns) this.circles.push({ x, z, r: 0.28, min: 0 })
    return p
  }

  /** The furniture of one room, solid from the moment it is first asked for. */
  private itemCells = new Map<number, Found[]>()
  /** Furniture whose edge is within reach, closest first. */
  itemsNear(x: number, z: number, reach: number) {
    const out: { f: Found; d: number }[] = []
    for (const ox of [-6, 0, 6]) for (const oz of [-6, 0, 6]) for (const f of this.itemCells.get(this.cell(x + ox, z + oz)) ?? []) {
      const { c, d, w, l } = f.it, px = x - c[0], pz = z - c[1], e = Math.hypot(Math.max(0, Math.abs(px * d[0] + pz * d[1]) - w / 2), Math.max(0, Math.abs(pz * d[0] - px * d[1]) - l / 2)); if (e < reach) out.push({ f, d: e })
    }
    return out.sort((a, b) => a.d - b.d).map((o) => o.f)
  }
  gone: ReadonlySet<string> = new Set() // furniture somebody has broken up
  find(key: string) { const [x, z] = key.split(',').map((v) => Number(v) / 100); return this.itemsNear(x, z, 0.5).find((f) => keyOf(f.it.c[0], f.it.c[1]) === key) }
  removeItem(f: Found) {
    f.it.gone = true; const drop = new Set(f.segs)
    for (const [k, l] of this.segs) if (l.some((s) => drop.has(s))) this.segs.set(k, l.filter((s) => !drop.has(s)))
    const k = this.cell(f.it.c[0], f.it.c[1]); this.itemCells.set(k, this.itemCells.get(k)!.filter((o) => o !== f))
  }

  walls = 0 // how many wall pieces exist, so others can tell when some were added
  private furnished = new Map<object, Item[]>()
  furniture(b: Building, room: Plan['rooms'][number]) {
    let items = this.furnished.get(room); if (items) return items
    // Some buildings overlap on the map. There only the first one gets furniture, and it keeps clear of the other's walls.
    const standing = (x: number, z: number) => (this.byCell.get(Math.floor(x / 16) * 100003 + Math.floor(z / 16)) ?? []).filter((b) => inside(x, z, b.p) && !b.holes.some((h) => inside(x, z, h)))
    items = room.furnish().filter((it) => {
      const others = new Set<Building>()
      for (const [s, t] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) { const l = standing(it.c[0] + (it.d[0] * s * it.w) / 2 - (it.d[1] * t * it.l) / 2, it.c[1] + (it.d[1] * s * it.w) / 2 + (it.d[0] * t * it.l) / 2); if (l.length && l[0] !== b) return false; for (const o of l) if (o !== b) others.add(o) }
      const gap = Math.hypot(it.w, it.l) / 2 + 0.75
      for (const o of others) if (this.plan(o).walls.some((w) => distance(it.c, w.a, w.b) < gap) || o.p.some((p, i) => distance(it.c, p, o.p[(i + 1) % o.p.length]) < gap)) return false
      return true
    })
    this.furnished.set(room, items)
    for (const it of items) { if (this.gone.has(keyOf(it.c[0], it.c[1]))) { it.gone = true; continue } if (FLAT_ITEMS.has(it.t)) continue; const found: Found = { it, b, room, segs: [] }, key = this.cell(it.c[0], it.c[1]); if (!this.itemCells.has(key)) this.itemCells.set(key, []); this.itemCells.get(key)!.push(found); const k = ([s, t]: P2): P2 => [it.c[0] + (it.d[0] * s * it.w) / 2 - (it.d[1] * t * it.l) / 2, it.c[1] + (it.d[1] * s * it.w) / 2 + (it.d[0] * t * it.l) / 2], q = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]).map(k); q.forEach((a, i) => found.segs.push(this.addSegment(a, q[(i + 1) % 4], true))) }
    return items
  }

  // For the ground shader: R floor type (0 = outdoors), G building seed, B whether the sky shows through roof holes.
  private buildRoomMask() {
    const s = this.maskScale, w = this.maskW, h = Math.ceil(this.hz * 2 * s), c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.setTransform(s, 0, 0, s, this.hx * s, this.hz * s)
    const roofs = new Float32Array(this.solid.length)
    for (const b of this.d.buildings) {
      if (b.min >= 2.5) continue
      g.fillStyle = `rgb(${{ home: 110, office: 180, shop: 180, works: 255, hall: 255 }[b.use]},${Math.round(b.seed * 255)},${b.wallTop > 6.5 ? 0 : b.use === 'works' || AREA.style === 'modern' ? 128 : 255})`
      g.beginPath(); for (const p of [b.p, ...b.holes]) { p.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath() } g.fill('evenodd')
      this.raster(b.p, (k) => { roofs[k] = Math.max(roofs[k], b.base + b.wallTop) }, b.holes)
    }
    const t = new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), w, h, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uRoom.value = t
    const rt = new THREE.DataTexture(roofs, this.rw, this.solid.length / this.rw, THREE.RedFormat, THREE.FloatType); rt.needsUpdate = true; U.uRoofs.value = rt
  }
  private raster(p: P2[], fn: (k: number) => void, holes: P2[][] = []) {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1])
    for (let z = Math.max(-this.hz, Math.floor(Math.min(...zs))); z <= Math.min(this.hz - 1, Math.max(...zs)); z++)
      for (let x = Math.max(-this.hx, Math.floor(Math.min(...xs))); x <= Math.min(this.hx - 1, Math.max(...xs)); x++) {
        const i = Math.floor(x + this.hx), j = Math.floor(z + this.hz), cx = i + 0.5 - this.hx, cz = j + 0.5 - this.hz
        if (inside(cx, cz, p) && !holes.some((h) => inside(cx, cz, h))) fn(j * this.rw + i)
      }
  }
  private cell(x: number, z: number) { return Math.floor(x / 6) * 100003 + Math.floor(z / 6) }
  private addSegment(a: P2, b: P2, low = false) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) + 1, keys = new Set<number>()
    for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n; for (const ox of [-1, 1]) for (const oz of [-1, 1]) keys.add(this.cell(x + ox, z + oz)) }
    const seg: Seg = [a, b, low]; if (!low) this.walls++
    for (const k of keys) { if (!this.segs.has(k)) this.segs.set(k, []); this.segs.get(k)!.push(seg) }
    return seg
  }
  private at(grid: Float32Array, x: number, z: number) { const i = Math.floor(x + this.hx), j = Math.floor(z + this.hz); return i < 0 || j < 0 || i >= this.rw || j * this.rw + i >= grid.length ? 0 : grid[j * this.rw + i] }
  isBuilding(x: number, z: number) { return this.at(this.solid, x, z) > 0 }
  nearBuilding(x: number, z: number, r: number) { for (let a = 0; a < 8; a++) if (this.isBuilding(x + Math.cos((a * Math.PI) / 4) * r, z + Math.sin((a * Math.PI) / 4) * r)) return true; return this.isBuilding(x, z) }
  addCover(x: number, z: number, r: number, h: number) { const n: P2[] = [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]]; this.raster(n, (k) => { this.cover[k] = Math.max(this.cover[k], h) }) }

  /** Is anything tall standing between this point and the camera? */
  hidden(x: number, y: number, z: number, toCam: THREE.Vector3, slope: number) {
    for (let t = 0.8; t < 60; t += 0.8) if (this.at(this.cover, x + toCam.x * t, z + toCam.z * t) > y + 1 + t * slope) return true
    return false
  }

  // Trees, lamps and wrecks sorted into cells, rebuilt when some were added.
  private circleCells = new Map<number, City['circles']>(); private indexed = 0
  private circlesAt(x: number, z: number) {
    if (this.indexed !== this.circles.length) {
      this.circleCells.clear(); this.indexed = this.circles.length
      for (const c of this.circles) { const keys = new Set<number>(), e = c.r + 1; for (const ox of [-e, 0, e]) for (const oz of [-e, 0, e]) keys.add(this.cell(c.x + ox, c.z + oz)); for (const k of keys) { const l = this.circleCells.get(k); if (l) l.push(c); else this.circleCells.set(k, [c]) } }
    }
    return this.circleCells.get(this.cell(x, z)) ?? []
  }

  /** Visit every wall within reach once. */
  wallsNear(x: number, z: number, reach: number, visit: (a: P2, b: P2) => void) {
    const done = new Set<Seg>()
    for (let i = Math.floor((x - reach) / 6); i <= Math.floor((x + reach) / 6); i++) for (let j = Math.floor((z - reach) / 6); j <= Math.floor((z + reach) / 6); j++) for (const s of this.segs.get(i * 100003 + j) ?? []) if (!s[2] && !done.has(s)) { done.add(s); visit(s[0], s[1]) }
  }

  /** Move a circle out of walls, trees and wrecks. */
  collide(x: number, z: number, r: number, overgrowth: number): P2 {
    for (let pass = 0; pass < 3; pass++) {
      for (const [a, b] of this.segs.get(this.cell(x, z)) || []) {
        const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
        const ox = x - a[0] - dx * t, oz = z - a[1] - dz * t, d = Math.hypot(ox, oz)
        if (d < r && d > 1e-6) { x += (ox / d) * (r - d); z += (oz / d) * (r - d) }
      }
      for (const c of this.circlesAt(x, z)) {
        if (c.min > overgrowth) continue
        const ox = x - c.x, oz = z - c.z, d = Math.hypot(ox, oz)
        if (d < r + c.r && d > 1e-6) { x += (ox / d) * (r + c.r - d); z += (oz / d) * (r + c.r - d) }
      }
    }
    return [x, z]
  }

  // Ground types painted from the map. R asphalt, G cobbles, B green, A shade next to buildings.
  private buildMask() {
    const s = this.maskScale, w = (this.maskW = Math.ceil(this.hx * 2 * s)), h = Math.ceil(this.hz * 2 * s)
    const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.setTransform(s, 0, 0, s, this.hx * s, this.hz * s); g.lineCap = g.lineJoin = 'round'; return g }
    const trace = (g: CanvasRenderingContext2D, p: P2[], close = false) => { g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (close) g.closePath() }
    const g = make(); g.fillStyle = AREA.style === 'modern' ? '#000058' : '#000'; g.fillRect(-this.hx, -this.hz, this.hx * 2, this.hz * 2)
    g.fillStyle = '#f00'; for (const p of this.d.parking ?? []) { trace(g, p, true); g.fill() }
    g.fillStyle = '#00f'; for (const p of this.d.greens) { trace(g, p, true); g.fill() }
    for (const pass of ['cobble', 'asphalt'] as const) for (const r of this.d.roads) {
      if (r.s !== pass) continue
      g.strokeStyle = g.fillStyle = pass === 'asphalt' ? '#f00' : '#0f0'
      trace(g, r.p, r.area); if (r.area) g.fill(); else { g.lineWidth = r.w; g.stroke() }
    }
    g.strokeStyle = '#f00'; g.lineWidth = 3.4; for (const r of this.d.railways ?? []) { trace(g, r); g.stroke() }
    const a = make(); a.fillStyle = '#000'; a.fillRect(-this.hx, -this.hz, this.hx * 2, this.hz * 2); a.fillStyle = '#fff'
    a.filter = `blur(${1.1 * s}px)`
    a.beginPath(); for (const b of this.d.buildings) if (b.min < 2.5) { b.p.forEach(([x, z], i) => (i ? a.lineTo(x, z) : a.moveTo(x, z))); a.closePath() } a.fill()
    const px = g.getImageData(0, 0, w, h).data, ao = a.getImageData(0, 0, w, h).data
    this.mask = new Uint8Array(px.length)
    for (let i = 0; i < px.length; i += 4) { this.mask[i] = px[i]; this.mask[i + 1] = px[i + 1]; this.mask[i + 2] = px[i + 2]; this.mask[i + 3] = ao[i] }
    const t = new THREE.DataTexture(this.mask, w, h, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true
    U.uMask.value = t
  }
  /** What a foot lands on. */
  surface(x: number, z: number, water: number, ice: boolean, snow: number): Surface {
    if (this.height(x, z) < water - 0.03) return ice ? 'ice' : 'water'
    const b = this.buildingAt(x, z); if (b) return b.use === 'home' ? 'wood' : b.use === 'office' || b.use === 'shop' ? 'tile' : 'stone'
    if (snow > 0.35) return 'snow'
    const [asphalt, cobble, green] = this.ground(x, z); return cobble > 0.5 ? 'stone' : asphalt > 0.5 && green < 0.5 ? 'asphalt' : 'grass'
  }

  /** Ground type at a point as [asphalt, cobble, green, nearWall], each 0-1. */
  ground(x: number, z: number): [number, number, number, number] { const m = this.mask, i = (Math.floor((z + this.hz) * this.maskScale) * this.maskW + Math.floor((x + this.hx) * this.maskScale)) * 4; return [(m[i] || 0) / 255, (m[i + 1] || 0) / 255, (m[i + 2] || 0) / 255, (m[i + 3] || 0) / 255] }

  /** The nearest open spot to a point. */
  free(x: number, z: number, r = 1.5): P2 { for (let d = 0; d < 60; d += 1) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a * 0.3927) * d, pz = z + Math.sin(a * 0.3927) * d; if (!this.nearBuilding(px, pz, r)) return [px, pz] } return [x, z] }
}

export async function loadCity() {
  const r = await fetch(import.meta.env.BASE_URL + `maps/${areaId}.json`)
  if (!r.ok) throw new Error(`Could not load the map of ${areaId} (${r.status}). Run "npm run map:build".`)
  return new City(await r.json())
}
