// Campfires and lit stoves: the logs, stones and flames. The light itself is in sky.ts.
import * as THREE from 'three'
import type { City } from './map'

/** fuel in game hours; Infinity never burns out. stove: burns inside a tiled stove. */
export type Fire = { x: number; z: number; y: number; fuel: number; stove: boolean; id?: number }

export function createFires(city: City) {
  const list: Fire[] = [], group = new THREE.Group(), flames: { f: Fire; m: THREE.Mesh; s: number }[] = []
  const wood = new THREE.MeshLambertMaterial({ color: 0x2a1a10 }), stone = new THREE.MeshLambertMaterial({ color: 0x4a4844 }), cone = new THREE.ConeGeometry(0.26, 0.85, 5)
  const hot = [0xff5a14, 0xffc050].map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2) }))
  const add = (x: number, z: number, fuel: number, stove = false) => {
    const f: Fire = { x, z, y: city.height(x, z), fuel, stove }; list.push(f)
    const put = (w: number, h: number, d: number, ox: number, oy: number, oz: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x + ox, f.y + oy, z + oz); b.receiveShadow = true; group.add(b) }
    if (!stove) { put(0.9, 0.12, 0.14, 0, 0.08, 0, wood); put(0.14, 0.12, 0.9, 0, 0.14, 0, wood); for (let i = 0; i < 8; i++) put(0.2, 0.16, 0.2, Math.cos(i * 0.785) * 0.6, 0.06, Math.sin(i * 0.785) * 0.6, stone); city.circles.push({ x, z, r: 0.6, min: 0 }) }
    hot.forEach((mat, i) => { const s = (i ? 0.62 : 1) * (stove ? 0.5 : 1), m = new THREE.Mesh(cone, mat); m.position.set(x, f.y + (stove ? 0.4 : 0.15) + 0.42 * s, z); flames.push({ f, m, s }); group.add(m) })
    return f
  }
  const animate = (t: number) => flames.forEach(({ f, m, s }, i) => { m.visible = f.fuel > 0; const k = s * Math.min(1, 0.45 + f.fuel); m.scale.set(k * (1 + Math.sin(t * 13 + i) * 0.12), k * (1 + Math.sin(t * 9 + i * 2) * 0.2 + Math.sin(t * 23) * 0.1), k); m.rotation.y = t * 3 + i })
  const nearest = (x: number, z: number, reach: number, lit?: boolean) => { let best: Fire | undefined, d = reach; for (const f of list) { const e = Math.hypot(f.x - x, f.z - z); if (e < d && (lit === undefined || f.fuel > 0 === lit)) { d = e; best = f } } return best }
  return { list, group, add, animate, nearest }
}
export type Fires = ReturnType<typeof createFires>
