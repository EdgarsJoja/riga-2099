// Draws rooms and furniture close to the player in tiles, and removes them again further away.
import * as THREE from 'three'
import { Chunk, meshOf } from './buildings'
import { drawItem } from './furniture'
import { CEILING, DOOR_TOP, PARTITION, PLAIN, rng } from './interiors'
import type { Building, City } from './map'

const TILE = 20, SHOW = 36, DROP = 60
type Tile = { x: number; z: number; draw: ((c: Chunk) => void)[]; group: number; rooms: Set<object>; mesh?: THREE.Mesh }

/** Sort everything in a building into tiles. Nothing is drawn yet. */
function tilesOf(city: City, b: Building) {
  const plan = city.plan(b), tiles = new Map<string, Tile>(), white = new THREE.Color(1, 1, 1), wall = [0, 0, b.seed, PARTITION], plain = [0, 0, b.seed, PLAIN]
  const add = (x: number, z: number, draw: (c: Chunk) => void) => { const i = Math.floor(x / TILE), j = Math.floor(z / TILE), k = i + ',' + j; let t = tiles.get(k); if (!t) tiles.set(k, (t = { x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, draw: [], group: b.group, rooms: new Set() })); t.draw.push(draw); return t }
  for (const w of plan.walls) {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), dx = (w.b[0] - w.a[0]) / len, dz = (w.b[1] - w.a[1]) / len
    const piece = (f: number, t: number, lo: number, hi: number) => { for (let s = f; s < t - 0.02; s += 12) { const e = Math.min(t, s + 12), m = (s + e) / 2, x = w.a[0] + dx * m, z = w.a[1] + dz * m; add(x, z, (c) => { const y = city.height(x, z); c.block(x, z, dx, dz, (e - s) / 2, 0.08, y + lo, y + hi, white, wall, s, lo) }) } }
    let u = 0
    for (const g of [...w.gaps, { from: len, to: len }]) { piece(u, g.from, -0.4, CEILING); if (g.to - g.from < 3) piece(g.from, g.to, DOOR_TOP, CEILING); u = g.to }
  }
  for (const [x, z] of plan.columns) add(x, z, (c) => { const y = city.height(x, z); c.block(x, z, 1, 0, 0.24, 0.24, y - 0.3, y + CEILING, new THREE.Color(0x6a655c), plain) })
  plan.rooms.forEach((room, n) => void add(room.c[0], room.c[1], (c) => city.furniture(b, room).forEach((it, i) => it.gone || drawItem(c, it, it.c[0], it.c[1], it.d[0], it.d[1], city.height(it.c[0], it.c[1]), b.seed, rng(b.id + n * 977 + i * 101)))).rooms.add(room.c))
  return [...tiles.values()]
}

export function createRooms(city: City) {
  const group = new THREE.Group(), tiles: Tile[] = []
  const waiting = city.d.buildings.filter((b) => b.min < 2.5).map((b) => { const x = b.p.map((p) => p[0]), z = b.p.map((p) => p[1]); return { b, x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) } })
  const show = (t: Tile) => { const c = new Chunk(); c.group = t.group; for (const d of t.draw) d(c); t.mesh = meshOf(c); group.add(t.mesh) }
  /** Plans are made as the player approaches. Things right next to the player come at once, the rest one per frame. */
  const update = (p: THREE.Vector3) => {
    let next = -1, best = 48
    for (let i = waiting.length - 1; i >= 0; i--) {
      const l = waiting[i], d = Math.hypot(Math.max(l.x0 - p.x, 0, p.x - l.x1), Math.max(l.z0 - p.z, 0, p.z - l.z1))
      if (d < 4) { tiles.push(...tilesOf(city, l.b)); waiting.splice(i, 1); if (next > i) next-- } else if (d < best) { best = d; next = i }
    }
    if (next >= 0) { tiles.push(...tilesOf(city, waiting[next].b)); waiting.splice(next, 1) }
    let later: Tile | undefined, near = SHOW
    for (const t of tiles) {
      const d = Math.hypot(Math.max(0, Math.abs(t.x - p.x) - TILE / 2), Math.max(0, Math.abs(t.z - p.z) - TILE / 2))
      if (!t.mesh && d < 5) show(t); else if (!t.mesh && d < near) { near = d; later = t } else if (t.mesh && d > DROP) { group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = undefined }
    }
    if (later) show(later)
  }
  /** Draw one room again after something in it changed. */
  const redraw = (at: object) => { for (const t of tiles) if (t.mesh && t.rooms.has(at)) { group.remove(t.mesh); t.mesh.geometry.dispose(); show(t) } }
  return { group, update, redraw }
}
