// Ground-floor layouts: where the doors are and how a building is divided into rooms.
// Works on plain numbers and always gives the same result for the same building,
// so it can be moved to another engine. Drawing is in rooms.ts.
import type { Building, P2 } from './map'
import { furnishRoom, nameRooms, type Item, type Room } from './furnish'

export type Use = 'hall' | 'works' | 'shop' | 'office' | 'home'
export type Opening = { x: number; z: number; nx: number; nz: number; w: number; h: number; leaf: boolean }
export type Wall = { a: P2; b: P2; gaps: { from: number; to: number }[] }
export type Plan = { walls: Wall[]; columns: P2[]; rooms: { c: P2; type: string; furnish: () => Item[] }[] }
export const DOOR_TOP = 2.1, CEILING = 2.9, THICK = 0.25

export function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
export const inside = (x: number, z: number, p: P2[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c } return c }
export const area = (p: P2[]) => { let a = 0; p.forEach((v, i) => { const q = p[(i + 1) % p.length]; a += v[0] * q[1] - q[0] * v[1] }); return a / 2 }

/** Narrowest rectangle around an outline. dir follows its long side. */
export function box(p: P2[]) {
  let best = { a: Infinity, dir: [1, 0] as P2, w: 0, l: 0, c: [0, 0] as P2 }
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.5) return
    const d: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], u = p.map((q) => q[0] * d[0] + q[1] * d[1]), v = p.map((q) => -q[0] * d[1] + q[1] * d[0])
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), L = u1 - u0, W = v1 - v0
    if (L * W < best.a) { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; best = { a: L * W, dir: L >= W ? d : [-d[1], d[0]], w: Math.min(L, W), l: Math.max(L, W), c: [cu * d[0] - cv * d[1], cu * d[1] + cv * d[0]] } }
  })
  return best
}

export function useOf(b: Building, modern: boolean): Use {
  const r = rng(b.id + 7)(), a = Math.abs(area(b.p)), k = b.kind
  if (/church|cathedral|chapel|shrine|greenhouse|hangar|shed|garage|kiosk|service|toilets/.test(k) || a < 38) return 'hall'
  if (/industrial|warehouse/.test(k) || (modern && k === 'yes' && a > 700 && r < 0.65)) return 'works'
  if (/retail|commercial|supermarket/.test(k)) return 'shop'
  if (/office|hotel|school|public|government|civic|university|museum/.test(k)) return 'office'
  return /apartments|residential|house|detached/.test(k) ? 'home' : r < 0.55 ? 'home' : r < 0.8 ? 'office' : 'shop'
}

/** Facade type of one wall, shared by the shader data and the door placement. */
export const WALL = 0, ROOF = 1, BLANK = 3, RIBBON = 4, FACTORY = 5, FLAT = 6, INNER = 10, PLAIN = 8, PARTITION = 9
export function facade(b: Building, len: number, modern: boolean) {
  if (b.kind === 'part' || b.kind === 'church' || len < 2.2 || b.wallTop - b.min < 2.4) return BLANK
  return b.use === 'works' || /garage|hangar/.test(b.kind) ? FACTORY : modern && /office|retail|commercial|hotel/.test(b.kind) ? RIBBON : WALL
}
/** Width of one window bay, and height of the first floor, as the shader draws them. */
export const bay = (kind: number, len: number) => (kind === WALL ? len / Math.max(1, Math.floor(len / 2.7)) : kind === FACTORY ? len / Math.max(1, Math.floor(len / 4.6)) : 0)
export const firstFloor = (kind: number, H: number) => (kind === WALL ? H / Math.max(1, Math.floor(H / 3.2)) : H / Math.max(1, Math.floor(H / 3.7)))

/** Split an outline into rooms. Every wall gets doors, so no room can be sealed off. */
export function planRooms(b: Building, openings: Opening[], shared: boolean, old: boolean): Plan {
  const plan: Plan = { walls: [], columns: [], rooms: [] }, r = rng(b.id + 31), bx = box(b.p), size = Math.abs(area(b.p)), [dx, dz] = bx.dir
  const to = ([x, z]: P2): P2 => [(x - bx.c[0]) * dx + (z - bx.c[1]) * dz, -(x - bx.c[0]) * dz + (z - bx.c[1]) * dx]
  const from = (u: number, v: number): P2 => [bx.c[0] + u * dx - v * dz, bx.c[1] + u * dz + v * dx]
  const rings = [b.p, ...b.holes].map((p) => p.map(to)), doors = openings.map((o) => ({ p: to([o.x, o.z]), w: o.w }))
  const target = { hall: Infinity, works: 420, shop: 70, office: 26, home: 18 }[b.use]
  type Rect = [number, number, number, number] // u0 v0 u1 v1
  type Cut = { axis: 0 | 1; c: number; s: number; e: number }
  const cuts: Cut[] = [], leaves: Room[] = []

  const chords = (axis: 0 | 1, c: number, lo: number, hi: number) => {
    const hits: number[] = []
    for (const ring of rings) ring.forEach((a, i) => { const q = ring[(i + 1) % ring.length]; if (a[axis] > c !== q[axis] > c) hits.push(a[1 - axis] + ((q[1 - axis] - a[1 - axis]) * (c - a[axis])) / (q[axis] - a[axis])) })
    hits.sort((x, y) => x - y)
    const out: [number, number][] = []
    for (let i = 0; i + 1 < hits.length; i += 2) { const s = Math.max(lo, hits[i]), e = Math.min(hi, hits[i + 1]); if (e - s > 0.05) out.push([s, e]) }
    return out
  }
  const clear = (axis: 0 | 1, c: number, [u0, v0, u1, v1]: Rect) => doors.every((d) => d.p[0] < u0 - 0.6 || d.p[0] > u1 + 0.6 || d.p[1] < v0 - 0.6 || d.p[1] > v1 + 0.6 || Math.abs(d.p[axis] - c) > d.w / 2 + 0.55)
  const cut = (axis: 0 | 1, c: number, q: Rect) => { for (const [s, e] of chords(axis, c, q[1 - axis], q[3 - axis])) cuts.push({ axis, c, s, e }) }
  const split = (q: Rect, depth: number) => {
    const w = q[2] - q[0], h = q[3] - q[1], axis: 0 | 1 = w >= h ? 0 : 1, long = Math.max(w, h)
    if (w * h > target * (0.9 + r() * 0.7) && long > 5.2 && depth < 14) for (let i = 0; i < 10; i++) {
      const c = q[axis] + long * (0.34 + r() * 0.32)
      if (!clear(axis, c, q)) continue
      cut(axis, c, q)
      const lo = [...q] as Rect, hi = [...q] as Rect; lo[axis + 2] = c; hi[axis] = c
      split(lo, depth + 1); split(hi, depth + 1); return
    }
    leaves.push({ r: q, hall: false, type: '' })
  }
  const L = bx.l / 2, W = bx.w / 2
  if (target < Infinity && !(shared && size < 120)) {
    // Deep buildings get a corridor along the middle.
    let done = false
    if ((b.use === 'home' || b.use === 'office') && bx.w > 9.5 && bx.l > 13) for (const o of [0, -1.2, 1.2]) {
      const all: Rect = [-L, -W, L, W]
      if (!clear(1, o - 0.95, all) || !clear(1, o + 0.95, all)) continue
      cut(1, o - 0.95, all); cut(1, o + 0.95, all); leaves.push({ r: [-L, o - 0.95, L, o + 0.95], hall: true, type: '' })
      split([-L, -W, L, o - 0.95], 0); split([-L, o + 0.95, L, W], 0); done = true; break
    }
    if (!done) split([-L, -W, L, W], 0)
  } else leaves.push({ r: [-L, -W, L, W], hall: false, type: '' })

  // Doors. Walls are divided where other walls meet them, and each piece may get its own door.
  const parent = leaves.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const leafAt = (u: number, v: number) => leaves.findIndex(({ r: q }) => u >= q[0] && u <= q[2] && v >= q[1] && v <= q[3])
  const simple = b.holes.length === 0 && size / bx.a > 0.93, inner: P2[] = []
  // Doors that connect the rooms go into the longest shared walls first, so none ends up in a narrow stub.
  type Piece = { s: number; e: number; i1: number; i2: number; joins: boolean }
  const pieces = cuts.map((w) => {
    const joints = cuts.filter((o) => o.axis !== w.axis && o.c > w.s + 0.05 && o.c < w.e - 0.05 && (Math.abs(o.s - w.c) < 0.05 || Math.abs(o.e - w.c) < 0.05)).map((o) => o.c), ends = [w.s, ...joints.sort((x, y) => x - y), w.e], out: Piece[] = []
    for (let i = 1; i < ends.length; i++) {
      const [s, e] = [ends[i - 1], ends[i]], mid = (s + e) / 2; if (e - s < 0.02) continue
      const [i1, i2] = w.axis === 0 ? [leafAt(w.c - 0.1, mid), leafAt(w.c + 0.1, mid)] : [leafAt(mid, w.c - 0.1), leafAt(mid, w.c + 0.1)]
      out.push({ s, e, i1, i2, joins: false })
    }
    return out
  })
  for (const p of pieces.flat().sort((x, y) => y.e - y.s - (x.e - x.s))) if (p.i1 >= 0 && p.i2 >= 0 && find(p.i1) !== find(p.i2)) { parent[find(p.i1)] = find(p.i2); p.joins = true }
  cuts.forEach((w, n) => {
    const at = (t: number) => (w.axis === 0 ? from(w.c, t) : from(t, w.c)), gaps: { from: number; to: number }[] = []
    for (const { s, e, i1, i2, joins } of pieces[n]) {
      const len = e - s
      if (!simple || joins || (i1 >= 0 && leaves[i1].hall) || (i2 >= 0 && leaves[i2].hall) || r() < 0.2) {
        const width = b.use === 'works' ? 2.6 : b.use === 'shop' ? 1.5 : 1.1
        if (len < width + 0.7) gaps.push({ from: s - w.s, to: e - w.s }) // too short for a door: leave it open
        else { const c = s + 0.35 + width / 2 + r() * (len - width - 0.7); gaps.push({ from: c - width / 2 - w.s, to: c + width / 2 - w.s }) }
      }
    }
    for (const g of gaps) { inner.push(at(w.s + (g.from + g.to) / 2)); doors.push({ p: w.axis === 0 ? [w.c, w.s + (g.from + g.to) / 2] : [w.s + (g.from + g.to) / 2, w.c], w: Math.min(3, g.to - g.from) }) }
    plan.walls.push({ a: at(w.s), b: at(w.e), gaps })
  })

  const segs = [...[b.p, ...b.holes].flatMap((p) => p.map((q, i) => [q, p[(i + 1) % p.length]] as [P2, P2])), ...plan.walls.map((w) => [w.a, w.b] as [P2, P2])]
  const free = (p: P2, gap: number, door: number) => inside(p[0], p[1], b.p) && !b.holes.some((h) => inside(p[0], p[1], h)) && segs.every(([s, e]) => distance(p, s, e) > gap) && inner.every((d) => Math.hypot(d[0] - p[0], d[1] - p[1]) > door) && openings.every((o) => Math.hypot(o.x - p[0], o.z - p[1]) > door + o.w / 2)
  if (b.use === 'works') for (let u = -L + 4; u < L - 2; u += 7.5) for (let v = -W + 4; v < W - 2; v += 7.5) { const p = from(u, v); if (free(p, 1.3, 2)) plan.columns.push(p) }
  // Furniture is worked out per room and only when asked for, because some buildings have a thousand rooms.
  nameRooms(leaves, b.use, b.kind, old, r)
  const posts = plan.columns.map(to)
  plan.rooms = leaves.map((l, i) => ({
    c: from((l.r[0] + l.r[2]) / 2, (l.r[1] + l.r[3]) / 2), type: l.type,
    furnish: () => furnishRoom(l, rings, cuts, doors, posts, old, rng(b.id + i * 7919)).map((it) => ({ ...it, c: from(it.c[0], it.c[1]), d: [it.d[0] * dx - it.d[1] * dz, it.d[0] * dz + it.d[1] * dx] as P2 })),
  }))
  return plan
}
export const distance = ([x, z]: P2, a: P2, b: P2) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }

/** The parts of an edge that are cut away by openings close to it. */
export function gapsOn(a: P2, b: P2, near: Opening[]) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, out: { from: number; to: number; o: Opening }[] = []
  for (const o of near) {
    if (Math.abs(dx * o.nx + dz * o.nz) > 0.3) continue
    const u = (o.x - a[0]) * dx + (o.z - a[1]) * dz, off = Math.abs(-(o.x - a[0]) * dz + (o.z - a[1]) * dx); if (off > 0.45) continue
    const f = Math.max(0, u - o.w / 2), t = Math.min(len, u + o.w / 2); if (t - f > 0.02) out.push({ from: f, to: t, o })
  }
  out.sort((x, y) => x.from - y.from)
  const merged: typeof out = []
  for (const g of out) { const l = merged[merged.length - 1]; if (l && g.from <= l.to + 0.05) l.to = Math.max(l.to, g.to); else merged.push(g) }
  return merged
}
