import * as THREE from 'three'
import { City, type P2 } from './map'
import { beat } from './art'
import { U } from './glsl'

const part = (w: number, h: number, d: number, hex: number, pivotTop = false) => { const g = new THREE.BoxGeometry(w, h, d); if (pivotTop) g.translate(0, -h / 2, 0); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.07 })); (m.material as THREE.Material).defines = { FIGURE: '' }; m.castShadow = m.receiveShadow = true; return m }

/** A walking figure. animate() returns true when a foot lands. */
export function createFigure(packColour: number) {
  const body = new THREE.Group(), inner = new THREE.Group(), coat = 0x5d4a33, dark = 0x23262b
  const torso = part(0.3, 0.68, 0.48, coat); torso.position.y = 1.14
  const skirt = part(0.34, 0.3, 0.5, 0x4d3d2b); skirt.position.y = 0.78
  const head = part(0.27, 0.27, 0.25, 0xb08a68); head.position.y = 1.64
  const hood = part(0.27, 0.32, 0.32, 0x3c4a3a); hood.position.set(-0.05, 1.68, 0)
  const pack = part(0.24, 0.5, 0.4, packColour); pack.position.set(-0.27, 1.2, 0)
  const legs = [-0.12, 0.12].map((z) => { const m = part(0.19, 0.78, 0.18, dark, true); m.position.set(0, 0.8, z); return m })
  const arms = [-0.31, 0.31].map((z) => { const m = part(0.16, 0.62, 0.15, coat, true); m.position.set(0, 1.44, z); return m })
  // Everybody wears one bright colour that nothing else in the city has.
  const scarf = part(0.36, 0.16, 0.36, packColour), tail = part(0.07, 0.42, 0.14, packColour, true); scarf.position.y = 1.5; tail.position.set(0.19, 1.5, 0.1)
  inner.add(torso, skirt, head, hood, pack, scarf, tail, ...legs, ...arms); body.add(inner)
  let step = 0, clock = 0, drawn = -1
  const animate = (speed: number, dt: number, torch: boolean) => {
    const foot = Math.floor(step / Math.PI), art = U.uArt.value > 0.5; step += speed * dt * 2.6; clock += dt
    // Drawn style: slightly larger, turning in 16 directions, ten poses per second.
    const a = body.rotation.y, sixteenth = Math.PI / 8; inner.rotation.y = art ? Math.round(a / sixteenth) * sixteenth - a : 0; inner.scale.setScalar(art ? 1.16 : 1); scarf.visible = tail.visible = art
    const now = beat(clock); if (art && now === drawn) return Math.floor(step / Math.PI) !== foot
    drawn = now; const s = Math.sin(step) * Math.min(0.75, speed * 0.25)
    legs[0].rotation.z = s; legs[1].rotation.z = -s; arms[0].rotation.z = -s * 0.8; arms[1].rotation.z = torch ? 1.35 : s * 0.8
    return Math.floor(step / Math.PI) !== foot
  }
  return { body, animate, bob: () => Math.abs(Math.cos(step)) }
}

export class Player {
  pos = new THREE.Vector3(); aim = 0; speed = 0; keys = new Set<string>(); torchOn = true; pace = 1; still = false; onStep = () => {}
  private figure = createFigure(0x3fd0bb); body = this.figure.body; torch = new THREE.SpotLight(0xfff0d0, 0, 38, 0.5, 0.6, 1.3)
  private vel = new THREE.Vector2()

  constructor(private city: City, start: P2) {
    this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.camera.near = 0.2; this.torch.shadow.bias = -0.002; this.torch.shadow.normalBias = 0.03
    this.moveTo(start)
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; this.keys.add(e.code); if (e.code === 'KeyF' && !e.repeat && !this.still) this.torchOn = !this.torchOn })
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear())
  }
  moveTo([px, pz]: P2) { const [x, z] = this.city.collide(px, pz, 0.6, 1); this.pos.set(x, this.city.height(x, z), z) }

  lying = false
  update(dt: number, right: THREE.Vector3, forward: THREE.Vector3, overgrowth: number, water: number, ice: boolean) {
    // A frozen flood can be walked on.
    const surface = (x: number, z: number) => { const h = this.city.height(x, z); return ice && h < water ? water : h }
    const k = this.keys, on = (...c: string[]) => (c.some((x) => k.has(x)) ? 1 : 0)
    const r = this.still ? 0 : on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), f = this.still ? 0 : on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')
    const want = new THREE.Vector2(right.x * r + forward.x * f, right.z * r + forward.z * f)
    const depth = Math.max(0, water - this.pos.y)
    if (want.lengthSq() > 0) want.normalize().multiplyScalar((on('ShiftLeft', 'ShiftRight') ? 5.2 : 2.3) * this.pace * (1 - Math.min(0.65, depth * 0.6)))
    this.vel.lerp(want, 1 - Math.exp(-dt * 12))
    const limX = this.city.d.size[0] / 2 - 12, limZ = this.city.d.size[1] / 2 - 12
    const [nx, nz] = this.city.collide(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.y * dt, 0.32, overgrowth)
    const ok = (x: number, z: number) => Math.abs(x) < limX && Math.abs(z) < limZ && (water - surface(x, z) < 1.25 || this.city.height(x, z) > this.city.height(this.pos.x, this.pos.z)) // too deep to wade
    const before = this.pos.clone()
    if (ok(nx, nz)) this.pos.set(nx, 0, nz); else if (ok(nx, before.z)) this.pos.x = nx; else if (ok(before.x, nz)) this.pos.z = nz
    this.pos.y = surface(this.pos.x, this.pos.z)
    this.speed = Math.hypot(this.pos.x - before.x, this.pos.z - before.z) / Math.max(dt, 1e-4)

    if (this.figure.animate(this.speed, dt, this.torchOn)) this.onStep()
    this.body.position.copy(this.pos); this.body.position.y += this.figure.bob() * 0.04 * Math.min(1, this.speed)
    this.body.rotation.z = this.lying ? Math.PI / 2 : 0; if (this.lying) this.body.position.y += 0.25
    const turn = this.still ? 0 : Math.atan2(Math.sin(this.aim - this.body.rotation.y), Math.cos(this.aim - this.body.rotation.y)); this.body.rotation.y += turn * (1 - Math.exp(-dt * 14))
    const a = this.body.rotation.y, dx = Math.cos(a), dz = -Math.sin(a)
    this.torch.position.set(this.pos.x + dx * 0.75 + dz * -0.3, this.pos.y + 1.4, this.pos.z + dz * 0.75 + dx * 0.3)
    this.torch.target.position.set(this.pos.x + dx * 7, this.pos.y + 0.1, this.pos.z + dz * 7); this.torch.target.updateMatrixWorld()
    this.torch.intensity = this.torchOn ? 150 : 0; this.torch.shadow.autoUpdate = this.torchOn
  }
}
