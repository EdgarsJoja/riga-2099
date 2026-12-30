// The other players: their figure, name, flashlight and sounds, plus dropped bundles on the ground.
import * as THREE from 'three'
import { createFigure } from './player'
import type { City } from './map'
import type { Friend } from './link'
import type { World } from './world'

const PACKS = [0xe6c21f, 0xc9356f, 0x8468e0, 0xe08a3a]
type Seen = { f: Friend; x: number; z: number; a: number; fig: ReturnType<typeof createFigure>; tag: HTMLElement; light?: THREE.SpotLight; reach: number; look: number }

export function createFriends(city: City, onStep: (x: number, z: number, fast: boolean) => void) {
  const group = new THREE.Group(), all = new Map<number, Seen>(), v = new THREE.Vector3()
  // All lights are made at once when joining, because each new one rebuilds every material. Playing alone needs none.
  const lights: THREE.SpotLight[] = [], ready = () => { while (lights.length < 3) { const l = new THREE.SpotLight(0xfff0d0, 0, 30, 0.5, 0.6, 1.3); group.add(l, l.target); lights.push(l) } }
  const set = (list: Friend[]) => {
    for (const [id, o] of all) if (!list.some((f) => f.id === id)) { group.remove(o.fig.body); o.tag.remove(); if (o.light) { o.light.intensity = 0; lights.push(o.light) } all.delete(id) }
    for (const f of list) {
      const o = all.get(f.id); if (o) { o.f = f; continue }
      const fig = createFigure(PACKS[(f.id - 1) % 4]), tag = document.createElement('div'); tag.className = 'hud tag'; tag.textContent = f.name; document.body.append(tag); group.add(fig.body)
      all.set(f.id, { f, x: f.x, z: f.z, a: f.a, fig, tag, light: lights.pop(), reach: 30, look: 0 })
    }
  }
  /** Distance to the first wall, so a friend's flashlight does not shine through it. */
  const wall = (x: number, z: number, dx: number, dz: number) => { let d = 30; city.wallsNear(x, z, 30, (a, b) => { const ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) return; const ax = a[0] - x, az = a[1] - z, t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den; if (t > 0 && u >= 0 && u <= 1 && t < d) d = t }); return d }
  const update = (dt: number, camera: THREE.Camera, clear: (x: number, z: number) => boolean) => {
    for (const o of all.values()) {
      const { f, fig } = o, k = 1 - Math.exp(-dt * 12), jump = Math.hypot(f.x - o.x, f.z - o.z) > 6; o.x += (f.x - o.x) * (jump ? 1 : k); o.z += (f.z - o.z) * (jump ? 1 : k); o.a += Math.atan2(Math.sin(f.a - o.a), Math.cos(f.a - o.a)) * k
      const y = city.height(o.x, o.z), lying = f.m !== 'play', dark = !!city.buildingAt(o.x, o.z) && !clear(o.x, o.z), dx = Math.cos(o.a), dz = -Math.sin(o.a)
      fig.body.visible = !dark; fig.body.position.set(o.x, y + (lying ? 0.25 : 0), o.z); fig.body.rotation.set(0, o.a, lying ? Math.PI / 2 : 0)
      if (fig.animate(lying ? 0 : f.s, dt, f.l && !lying)) onStep(o.x, o.z, f.s > 3.4)
      if (o.light) { if ((o.look -= dt) < 0) { o.look = 0.12; o.reach = wall(o.x, o.z, dx, dz) } o.light.position.set(o.x + dx * 0.4, y + 1.4, o.z + dz * 0.4); o.light.target.position.set(o.x + dx * 7, y + 0.1, o.z + dz * 7); o.light.target.updateMatrixWorld(); o.light.distance = o.reach + 1; o.light.intensity = f.l && !lying ? 150 * Math.min(1, o.reach / 6) : 0 }
      v.set(o.x, y + (lying ? 0.9 : 2.2), o.z).project(camera); const on = !dark && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; o.tag.style.display = on ? '' : 'none'; if (on) { o.tag.style.left = `${(v.x + 1) * 50}%`; o.tag.style.top = `${(1 - v.y) * 50}%`; o.tag.textContent = f.name + (f.m === 'sleep' ? ' (asleep)' : f.m === 'down' ? ' (needs help)' : f.m === 'dead' ? ' (dead)' : ''); o.tag.classList.toggle('need-help', f.m === 'down') }
    }
  }
  const torches = () => [...all.values()].filter((o) => o.light && o.light.intensity > 0).map((o) => ({ p: o.light!.position, t: o.light!.target.position, reach: o.reach }))
  const at = (id: number) => all.get(id)
  const closest = (x: number, z: number, reach: number, mode: Friend['m']) => { let best: Seen | undefined, d = reach; for (const o of all.values()) { const e = Math.hypot(o.x - x, o.z - z); if (o.f.m === mode && e < d) { d = e; best = o } } return best }
  return { group, ready, set, update, torches, at, closest, get list() { return [...all.values()] } }
}
export type Friends = ReturnType<typeof createFriends>

/** Bundles somebody dropped. */
export function createPiles(city: City) {
  const group = new THREE.Group(), meshes = new Map<number, THREE.Mesh>(), sack = new THREE.BoxGeometry(0.5, 0.32, 0.4), cloth = new THREE.MeshLambertMaterial({ color: 0x8a7a56, emissive: 0x8a7a56, emissiveIntensity: 0.05 }); cloth.defines = { FIGURE: '' }
  const update = (w: World) => {
    for (const [id, m] of meshes) if (!w.piles.has(id)) { group.remove(m); meshes.delete(id) }
    for (const p of w.piles.values()) if (!meshes.has(p.id)) { const m = new THREE.Mesh(sack, cloth); m.position.set(p.x, city.height(p.x, p.z) + 0.15, p.z); m.rotation.y = p.id; m.castShadow = m.receiveShadow = true; meshes.set(p.id, m); group.add(m) }
  }
  return { group, update }
}
