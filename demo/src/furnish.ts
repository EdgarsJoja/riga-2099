// Decides what each room is and what stands in it. Plain numbers only, like interiors.ts.
// All coordinates here are in the building's own frame: u along its long side, v across.
import { distance, inside, THICK, type Use } from './interiors'
import type { P2 } from './map'

export type Kind = 'bed' | 'wardrobe' | 'nightstand' | 'shelf' | 'sofa' | 'armchair' | 'tv' | 'table' | 'rug' | 'tilestove' | 'counter' | 'fridge' | 'cooker' | 'toilet' | 'bath' | 'sink' | 'desk' | 'cabinet' | 'meeting' | 'server' | 'gondola' | 'till' | 'cafe' | 'rack' | 'machine' | 'bench' | 'conveyor' | 'pew' | 'altar' | 'planter' | 'barrel' | 'seat' | 'crate' | 'rubble'
/** c = centre, d = direction of the width. The back of the piece is on the side opposite to n. */
export type Item = { t: Kind; c: P2; d: P2; w: number; l: number; gone?: boolean }
export type Rect = [number, number, number, number]
export type Room = { r: Rect; hall: boolean; type: string }
type Cut = { axis: 0 | 1; c: number; s: number; e: number }

// width along the wall, depth, and whether it is too tall to stand in front of a window
const SIZE: Record<Kind, [number, number, boolean?]> = {
  bed: [1.5, 2.05], wardrobe: [1.5, 0.6, true], nightstand: [0.45, 0.4], shelf: [1.3, 0.35, true], sofa: [2, 0.85], armchair: [0.85, 0.85], tv: [1.3, 0.42], table: [1.9, 1.9], rug: [2.6, 1.8], tilestove: [0.9, 0.7, true],
  counter: [2.2, 0.6], fridge: [0.65, 0.65, true], cooker: [0.6, 0.6], toilet: [0.42, 0.65], bath: [1.65, 0.75], sink: [0.55, 0.42], desk: [1.4, 1.35], cabinet: [0.9, 0.45, true], meeting: [3.4, 2.4], server: [0.7, 0.95, true],
  gondola: [3.2, 0.9], till: [2.4, 0.75], cafe: [1.7, 1.7], rack: [2.7, 1, true], machine: [2.4, 1.3], bench: [2.1, 0.7], conveyor: [5, 0.9], pew: [3, 0.55], altar: [2.2, 0.9], planter: [3.2, 1], barrel: [0.6, 0.6], seat: [1.6, 0.45], crate: [0.75, 0.75], rubble: [1.4, 1.4],
}
type Step = [Kind, number, 'wall' | 'middle' | 'grid', number?, number?] // piece, how many (or chance), where, spacing
const LAYOUT: Record<string, (area: number, old: boolean) => Step[]> = {
  living: (a, old) => [['tilestove', old ? 0.75 : 0, 'wall'], ['sofa', 1, 'wall'], ['tv', 0.8, 'wall'], ['shelf', a > 16 ? 2 : 1, 'wall'], ['table', a > 14 ? 0.8 : 0, 'middle'], ['armchair', 0.7, 'wall'], ['rug', 0.6, 'middle']],
  bedroom: (a, old) => [['bed', a > 22 ? 2 : 1, 'wall'], ['wardrobe', 1, 'wall'], ['nightstand', 1, 'wall'], ['tilestove', old ? 0.3 : 0, 'wall'], ['desk', a > 13 ? 0.5 : 0, 'wall'], ['rug', 0.5, 'middle']],
  kitchen: (a) => [['counter', a > 9 ? 2 : 1, 'wall'], ['cooker', 1, 'wall'], ['fridge', 0.9, 'wall'], ['table', a > 9 ? 0.85 : 0, 'middle']],
  bathroom: () => [['bath', 0.85, 'wall'], ['toilet', 1, 'wall'], ['sink', 1, 'wall']],
  toilets: (a) => [['toilet', Math.min(4, a / 4), 'wall'], ['sink', 2, 'wall']],
  office: (a) => [['desk', Math.max(1, Math.min(4, a / 8)), 'wall'], ['cabinet', 1.5, 'wall'], ['shelf', 0.7, 'wall']],
  openplan: (a) => [['desk', a / 9, 'grid', 2.7, 2.6], ['cabinet', 3, 'wall']],
  meeting: () => [['meeting', 1, 'middle'], ['cabinet', 1, 'wall'], ['tv', 0.8, 'wall']],
  archive: () => [['shelf', 40, 'grid', 2.1, 1.35], ['cabinet', 2, 'wall']],
  servers: () => [['server', 40, 'grid', 0.75, 2.1], ['desk', 0.6, 'wall']],
  sales: (a) => [['till', a > 60 ? 2 : 1, 'wall'], ['shelf', a / 14, 'wall'], ['gondola', 90, 'grid', 4.3, 2.3]],
  cafe: (a) => [['till', 1, 'wall'], ['shelf', 1.5, 'wall'], ['seat', a / 25, 'wall'], ['cafe', 60, 'grid', 2.7, 2.7]],
  storage: (a) => [['rack', a / 14, 'wall'], ['barrel', a / 18, 'wall'], ['cabinet', 0.5, 'wall']],
  workshop: (a) => [['bench', a / 45, 'wall'], ['cabinet', a / 90, 'wall'], ['barrel', a / 60, 'wall'], ['machine', 60, 'grid', 5, 4]],
  racks: (a) => [['rack', 160, 'grid', 3.0, 3.4], ['barrel', a / 80, 'wall']],
  assembly: (a) => [['bench', a / 50, 'wall'], ['conveyor', 40, 'grid', 6.6, 4.2], ['cabinet', a / 90, 'wall']],
  nave: () => [['altar', 1, 'wall'], ['pew', 90, 'grid', 4.5, 1.45]],
  planting: () => [['planter', 90, 'grid', 4.2, 2]],
  garage: (a) => [['bench', 1, 'wall'], ['shelf', Math.min(3, a / 15), 'wall'], ['barrel', 2, 'wall']],
  kiosk: () => [['till', 1, 'wall'], ['shelf', 1, 'wall'], ['fridge', 0.6, 'wall']],
  corridor: (a) => [['cabinet', a / 45, 'wall'], ['seat', a / 60, 'wall']],
}

export function nameRooms(rooms: Room[], use: Use, kind: string, old: boolean, r: () => number) {
  const area = (q: Rect) => (q[2] - q[0]) * (q[3] - q[1]), biggest = Math.max(...rooms.map((x) => area(x.r))); let n = (r() * 6) | 0
  for (const x of rooms) {
    const a = area(x.r), p = r()
    if (x.hall) x.type = 'corridor'
    else if (use === 'home') { const t = ['living', 'bedroom', 'kitchen', 'bedroom', 'living', 'bathroom'][n++ % 6]; x.type = a < 7.5 ? (p < 0.6 ? 'bathroom' : 'kitchen') : t === 'bathroom' && a > 13 ? 'bedroom' : t }
    else if (use === 'office') x.type = a > 36 ? (p < 0.4 ? 'meeting' : 'openplan') : a < 9 ? (p < 0.5 ? 'toilets' : 'archive') : p < 0.7 ? 'office' : p < 0.78 ? 'kitchen' : p < 0.88 ? 'archive' : p < 0.95 || old ? 'meeting' : 'servers'
    else if (use === 'shop') x.type = a > biggest * 0.6 ? (old && p < 0.5 ? 'cafe' : 'sales') : p < 0.55 ? 'storage' : p < 0.8 ? 'sales' : 'office'
    else if (use === 'works') x.type = p < 0.42 ? 'workshop' : p < 0.72 ? 'racks' : 'assembly'
    else x.type = /church|cathedral|chapel|shrine/.test(kind) ? 'nave' : /greenhouse/.test(kind) ? 'planting' : a < 22 ? (r() < 0.5 ? 'kiosk' : 'garage') : 'garage'
  }
}

type Box = { c: P2; d: P2; hw: number; hl: number }
const reach = (b: Box, p: P2) => { const x = p[0] - b.c[0], y = p[1] - b.c[1], u = Math.abs(x * b.d[0] + y * b.d[1]) - b.hw, v = Math.abs(-x * b.d[1] + y * b.d[0]) - b.hl; return Math.hypot(Math.max(0, u), Math.max(0, v)) }
const overlap = (a: Box, b: Box, gap: number) => {
  for (const [p, q] of [[a, b], [b, a]]) for (const ax of [p.d, [-p.d[1], p.d[0]] as P2]) {
    const half = (o: Box) => Math.abs(ax[0] * o.d[0] + ax[1] * o.d[1]) * o.hw + Math.abs(-ax[0] * o.d[1] + ax[1] * o.d[0]) * o.hl
    if (Math.abs((a.c[0] - b.c[0]) * ax[0] + (a.c[1] - b.c[1]) * ax[1]) > half(a) + half(b) + gap) return false
  }
  return true
}

/** Pieces that lie flat, so the player can walk over them. */
export const FLAT_ITEMS = new Set<Kind>(['rug', 'rubble'])

/** Fill one room. Nothing may stand in a doorway or cut one door of a room off from another. */
export function furnishRoom(room: Room, rings: P2[][], cuts: Cut[], doors: { p: P2; w: number }[], columns: P2[], old: boolean, r: () => number): Item[] {
  const out: Item[] = [], STEP = 0.3
  {
    const q = room.r, w = q[2] - q[0], h = q[3] - q[1]; if (Math.min(w, h) < 1.2) return out
    const near = (p: P2, m: number) => p[0] > q[0] - m && p[0] < q[2] + m && p[1] > q[1] - m && p[1] < q[3] + m
    // The walls around this room, each with the direction into the room.
    const walls: { a: P2; d: P2; n: P2; len: number; off: number; outer: boolean }[] = [], outline: [P2, P2][] = []
    for (const k of cuts) for (const [side, s] of [[k.axis, 1], [k.axis + 2, -1]]) if (Math.abs(q[side] - k.c) < 0.02) {
      const lo = Math.max(k.s, q[1 - k.axis]), hi = Math.min(k.e, q[3 - k.axis]); if (hi - lo < 0.3) continue
      const n: P2 = k.axis === 0 ? [s, 0] : [0, s], d: P2 = [n[1], -n[0]], fwd = (k.axis === 0 ? d[1] : d[0]) > 0, at = fwd ? lo : hi
      walls.push({ a: k.axis === 0 ? [k.c, at] : [at, k.c], d, n, len: hi - lo, off: 0.1, outer: false })
    }
    rings.forEach((ring, ri) => ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]; if (Math.min(a[0], b[0]) > q[2] + 0.1 || Math.max(a[0], b[0]) < q[0] - 0.1 || Math.min(a[1], b[1]) > q[3] + 0.1 || Math.max(a[1], b[1]) < q[1] - 0.1) return
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 0.05) return
      let t0 = 0, t1 = 1
      for (const [p, dd, lo, hi] of [[a[0], dx, q[0], q[2]], [a[1], dy, q[1], q[3]]]) { if (Math.abs(dd) < 1e-9) { if (p < lo - 0.05 || p > hi + 0.05) return; continue } const x = (lo - 0.05 - p) / dd, y = (hi + 0.05 - p) / dd; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)) }
      if (t1 <= t0) return
      const s = ri ? -1 : 1, n: P2 = [(-dy / L) * s, (dx / L) * s], d: P2 = [n[1], -n[0]], fwd = d[0] * dx + d[1] * dy > 0, at = fwd ? t0 : t1, len = (t1 - t0) * L
      outline.push([a, b]); if (len > 0.3) walls.push({ a: [a[0] + dx * at, a[1] + dy * at], d, n, len, off: THICK + 0.05, outer: true })
    }))
    const contains = (p: P2) => inside(p[0], p[1], rings[0]) && !rings.slice(1).some((k) => inside(p[0], p[1], k))
    const own = doors.filter((d) => near(d.p, 0.7)), posts = columns.filter((p) => near(p, 0.5))

    // A small walking grid, to test that all doors stay connected.
    const nu = Math.max(1, Math.floor(w / STEP)), nv = Math.max(1, Math.floor(h / STEP)), at = (k: number): P2 => [q[0] + ((k % nu) + 0.5) * (w / nu), q[1] + (((k / nu) | 0) + 0.5) * (h / nv)]
    const open = new Uint8Array(nu * nv), cu = w / nu, cv = h / nv
    /** Visit the cells within a box, given in room coordinates. */
    const cells = (x0: number, y0: number, x1: number, y1: number, f: (k: number) => void) => { for (let j = Math.max(0, Math.floor((y0 - q[1]) / cv)); j <= Math.min(nv - 1, Math.ceil((y1 - q[1]) / cv)); j++) for (let i = Math.max(0, Math.floor((x0 - q[0]) / cu)); i <= Math.min(nu - 1, Math.ceil((x1 - q[0]) / cu)); i++) f(j * nu + i) }
    for (let j = 0; j < nv; j++) { // inside the outline: count crossings along each row
      const y = q[1] + (j + 0.5) * cv, xs: number[] = []
      for (const ring of rings) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) })
      xs.sort((a, b) => a - b)
      for (let i = 0, n = 0; i < nu; i++) { const x = q[0] + (i + 0.5) * cu; while (n < xs.length && xs[n] < x) n++; if (n & 1 && x - q[0] > 0.34 && q[2] - x > 0.34 && y - q[1] > 0.34 && q[3] - y > 0.34) open[j * nu + i] = 1 }
    }
    for (const [a, b] of outline) cells(Math.min(a[0], b[0]) - 0.4, Math.min(a[1], b[1]) - 0.4, Math.max(a[0], b[0]) + 0.4, Math.max(a[1], b[1]) + 0.4, (k) => { if (open[k] && distance(at(k), a, b) <= 0.36) open[k] = 0 })
    for (const c of posts) cells(c[0] - 0.7, c[1] - 0.7, c[0] + 0.7, c[1] + 0.7, (k) => { const p = at(k); if (Math.hypot(c[0] - p[0], c[1] - p[1]) <= 0.62) open[k] = 0 })
    const gates = own.map((d) => { let best = -1, m = 1.3 + d.w / 2; for (let k = 0; k < open.length; k++) if (open[k]) { const p = at(k), e = Math.hypot(p[0] - d.p[0], p[1] - d.p[1]); if (e < m) { m = e; best = k } } return best }).filter((k) => k >= 0)
    if (!gates.length) return out
    const mark = new Uint8Array(open.length), stack: number[] = []
    /** Every door, and all but a few corners of the floor, must be reachable. Closes the lost corners if so. */
    const connected = (spare: number) => {
      if (gates.some((g) => !open[g])) return false
      mark.fill(0); mark[gates[0]] = 1; stack.length = 0; stack.push(gates[0])
      while (stack.length) { const k = stack.pop()!, i = k % nu; for (const n of [i > 0 ? k - 1 : -1, i < nu - 1 ? k + 1 : -1, k - nu, k + nu]) if (n >= 0 && n < open.length && open[n] && !mark[n]) { mark[n] = 1; stack.push(n) } }
      if (gates.some((g) => !mark[g])) return false
      const lost: number[] = []; for (let k = 0; k < open.length; k++) if (open[k] && !mark[k]) lost.push(k)
      if (lost.length > spare) return false
      for (const k of lost) open[k] = 0
      return true
    }
    /** Quick test: if the floor around a new piece still hangs together, nothing was cut off. */
    const around = (x0: number, y0: number, x1: number, y1: number) => {
      if (gates.some((g) => !open[g])) return false
      const box = new Set<number>(); cells(x0, y0, x1, y1, (k) => { if (open[k]) box.add(k) })
      if (!box.size) return false
      const todo = [box.values().next().value as number]; box.delete(todo[0])
      while (todo.length) { const k = todo.pop()!, i = k % nu; for (const n of [i > 0 ? k - 1 : -1, i < nu - 1 ? k + 1 : -1, k - nu, k + nu]) if (box.delete(n)) todo.push(n) }
      return !box.size
    }
    if (!connected(8)) return out // already awkward without furniture

    const placed: Box[] = []
    const attempt = (t: Kind, c: P2, d: P2, gap: number, keep: number) => {
      const [iw, il] = SIZE[t], b: Box = { c, d, hw: iw / 2, hl: il / 2 }, flat = FLAT_ITEMS.has(t)
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) { const p: P2 = [c[0] + d[0] * x * b.hw - d[1] * y * b.hl, c[1] + d[1] * x * b.hw + d[0] * y * b.hl]; if (!near(p, -keep) || !contains(p) || outline.some(([a, e]) => distance(p, a, e) < Math.max(keep, 0.2))) return false }
      if (flat) { out.push({ t, c, d, w: iw, l: il }); return true }
      if (own.some((o) => reach(b, o.p) < o.w / 2 + 0.55) || posts.some((p) => reach(b, p) < 0.5) || placed.some((o) => overlap(b, o, gap))) return false
      const shut: number[] = []
      const ex = Math.abs(d[0]) * b.hw + Math.abs(d[1]) * b.hl + 0.4, ey = Math.abs(d[1]) * b.hw + Math.abs(d[0]) * b.hl + 0.4, i1 = Math.min(nu - 1, Math.ceil(((c[0] + ex - q[0]) * nu) / w)), j1 = Math.min(nv - 1, Math.ceil(((c[1] + ey - q[1]) * nv) / h))
      for (let j = Math.max(0, Math.floor(((c[1] - ey - q[1]) * nv) / h)); j <= j1; j++) for (let i = Math.max(0, Math.floor(((c[0] - ex - q[0]) * nu) / w)); i <= i1; i++) { const k = j * nu + i; if (open[k] && reach(b, at(k)) < 0.36) { open[k] = 0; shut.push(k) } }
      if (!around(c[0] - ex - 0.6, c[1] - ey - 0.6, c[0] + ex + 0.6, c[1] + ey + 0.6) && !connected(4)) { for (const k of shut) open[k] = 1; return false }
      placed.push(b); out.push({ t, c, d, w: iw, l: il }); return true
    }
    const wide: P2 = w >= h ? [1, 0] : [0, 1]
    const mess: Step[] = [['crate', (w * h) / 45, 'middle'], ['rubble', (w * h) / 26, 'middle']]
    for (const [t, amount, where, pu = 3, pv = 3] of [...LAYOUT[room.type](w * h, old), ...mess]) {
      if (where === 'grid') {
        const [iw, il] = SIZE[t], along = t === 'pew' || t === 'server' ? ([wide[1], wide[0]] as P2) : wide, L = along[0] ? w : h, W = along[0] ? h : w, cu = Math.floor((L - iw - 1.8) / pu), cv = Math.floor((W - il - 1.8) / pv)
        let n = 0
        for (let i = 0; i <= cu; i++) for (let j = 0; j <= cv; j++) {
          if (n >= amount || r() < 0.16) continue
          const x = (i - cu / 2) * pu, y = (j - cv / 2) * pv, m: P2 = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]
          if (attempt(t, [m[0] + along[0] * x - along[1] * y, m[1] + along[1] * x + along[0] * y], along, 0.02, 0.35)) n++
        }
        continue
      }
      for (let left = amount; left > 0; left--) {
        if (left < 1 && r() > left) break
        if (where === 'middle') { for (let i = 0; i < 6; i++) { const f = t === 'crate' || t === 'rubble' ? 0.84 : 0.24, o = (1 - f) / 2; if (attempt(t, [q[0] + w * (o + r() * f), q[1] + h * (o + r() * f)], wide, 0.5, t === 'table' || t === 'meeting' ? 0.7 : 0.3)) break } continue }
        const [iw, il, tall] = SIZE[t], fit = walls.filter((k) => k.len > iw + 0.1), pool = tall && fit.some((k) => !k.outer) ? fit.filter((k) => !k.outer) : fit; if (!pool.length) continue
        for (let i = 0; i < 14; i++) {
          const k = pool[(r() * pool.length) | 0], slack = k.len - iw, end = r() < 0.55 ? (r() < 0.5 ? 0.12 : slack - 0.12) : r() * slack, s = Math.max(0.02, Math.min(slack - 0.02, end)) + iw / 2, v = k.off + il / 2
          if (attempt(t, [k.a[0] + k.d[0] * s + k.n[0] * v, k.a[1] + k.d[1] * s + k.n[1] * v], k.d, 0.04, 0.05)) break
        }
      }
    }
  }
  return out
}
