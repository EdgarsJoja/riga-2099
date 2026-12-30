// Sun, moon, sky light, street lamps, fire and lightning.
import * as THREE from 'three'
import { settings } from './settings'
import { U } from './glsl'
import { beat } from './art'
import type { Lamp } from './props'
import type { Fire } from './fires'
import type { Sound } from './sound'

const LAT = (56.95 * Math.PI) / 180, POOL = 4
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t))
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Direction to the sun over Riga, in local solar time. x east, y up, z south. */
export function sunDirection(day: number, hour: number) {
  const d = 0.40911 * Math.sin((2 * Math.PI * (284 + day)) / 365), H = ((hour - 12) * Math.PI) / 12
  return new THREE.Vector3(-Math.cos(d) * Math.sin(H), Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H), -(Math.sin(d) * Math.cos(LAT) - Math.cos(d) * Math.sin(LAT) * Math.cos(H)))
}

export class Sky {
  key = new THREE.DirectionalLight(0xffffff, 0); bolt = new THREE.DirectionalLight(0xc8d8ff, 0); hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1)
  lamps = Array.from({ length: POOL }, () => new THREE.SpotLight(0xffb163, 0, 17, 1.12, 0.6, 1.4)); fire = new THREE.PointLight(0xff7a2a, 0, 22, 1.5)
  aura = new THREE.PointLight(0xa9b4c8, 0, 5, 1.2) // eyes used to the dark: the player and the ground close by
  streak = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: new THREE.Color(5, 6, 8) })); topAt = (_x: number, _z: number) => 0; onStrike = () => {}; sunUp = 0 // the bolt itself, now and then in view
  fogColour = new THREE.Color(); night = 0; flash = 0
  glows = U.uGlow.value; glowColours = U.uGlowCol.value
  private pulses: { at: number; power: number; fade: number }[] = []; private next = 4; private assigned: (Lamp | null)[] = Array(POOL).fill(null); private frame = 0

  constructor(scene: THREE.Scene, private working: Lamp[], private fires: Fire[], private sound: Sound) {
    for (const [l, size] of [[this.key, 2048], [this.bolt, 1024]] as const) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 1; l.shadow.camera.far = 420; l.shadow.bias = -0.0008; l.shadow.normalBias = 0.06; scene.add(l, l.target) }
    this.bolt.shadow.autoUpdate = false
    for (const l of this.lamps) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.camera.near = 0.3; l.shadow.bias = -0.003; l.shadow.normalBias = 0.05; l.shadow.autoUpdate = false; scene.add(l, l.target) }
    scene.add(this.aura)
    this.fire.castShadow = true; this.fire.shadow.mapSize.set(256, 256); this.fire.shadow.camera.near = 0.3; this.fire.shadow.bias = -0.01; this.fire.shadow.autoUpdate = false
    scene.add(this.hemi, this.fire, this.streak); this.streak.visible = false; this.streak.frustumCulled = false
  }

  /** A strike is several quick return strokes. Thunder follows at the speed of sound. */
  strike(t: number, focus: THREE.Vector3, close = Math.random() < 0.2) {
    this.streak.visible = false; if (close) this.draw(focus); this.onStrike()
    const dist = close ? 90 : 250 + Math.random() ** 1.5 * 3500, a = Math.random() * 6.28, power = Math.min(1, 700 / dist) * 0.8 + 0.2
    this.aim(this.bolt, new THREE.Vector3(Math.cos(a), 0.55 + Math.random() * 0.8, Math.sin(a)).normalize(), focus); this.bolt.shadow.needsUpdate = true
    let at = t
    for (let i = 0, n = 2 + ((Math.random() * 3) | 0); i < n; i++) { this.pulses.push({ at, power: power * (i ? 0.35 + Math.random() * 0.5 : 1), fade: i === n - 1 ? 0.16 : 0.045 }); at += 0.05 + Math.random() * 0.09 }
    this.sound.thunder(dist / 343, dist)
  }

  /** A jagged line from the clouds to the ground on the far side of the view, with a few branches. */
  private draw(focus: THREE.Vector3) {
    const c = U.uCamH.value, away = 5 + Math.random() * settings.viewHeight * 0.32, side = (Math.random() - 0.5) * settings.viewHeight * 1.1, x = focus.x - c.x * away - c.z * side, z = focus.z - c.z * away + c.x * side, end = new THREE.Vector3(x, this.topAt(x, z), z), p: number[] = []
    const run = (a: THREE.Vector3, b: THREE.Vector3, rough: number, thick: boolean, forks: number) => {
      let last = a.clone(); const n = Math.max(4, Math.round(a.distanceTo(b) / 2.2))
      for (let i = 1; i <= n; i++) {
        const q = a.clone().lerp(b, i / n); if (i < n) q.add(new THREE.Vector3((Math.random() - 0.5) * rough, (Math.random() - 0.5) * rough * 0.4, (Math.random() - 0.5) * rough))
        for (const o of thick ? [-0.05, 0.05] : [0]) p.push(last.x + c.z * o, last.y, last.z - c.x * o, q.x + c.z * o, q.y, q.z - c.x * o)
        if (forks > 0 && Math.random() < 0.16) { forks--; run(q, q.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, -6 - Math.random() * 10, (Math.random() - 0.5) * 18)), rough * 0.7, false, 0) }
        last = q
      }
    }
    run(end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 24, 80, (Math.random() - 0.5) * 24)), end, 2.8, true, 5)
    this.streak.geometry.dispose(); this.streak.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); this.streak.visible = true
  }

  // Move the shadow area with the view in whole texels, so shadow edges do not crawl.
  private aim(l: THREE.DirectionalLight, dir: THREE.Vector3, focus: THREE.Vector3) {
    const half = settings.viewHeight * 1.35 + 8, c = l.shadow.camera
    if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix() }
    const m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), inv = m.clone().invert(), p = focus.clone().applyMatrix4(inv), px = (half * 2) / l.shadow.mapSize.x
    p.x = Math.round(p.x / px) * px; p.y = Math.round(p.y / px) * px; p.applyMatrix4(m)
    l.target.position.copy(p); l.position.copy(p).addScaledVector(dir, 200); l.target.updateMatrixWorld(); l.updateMatrixWorld()
  }

  update(t: number, dt: number, focus: THREE.Vector3) {
    const sun = sunDirection(settings.day, settings.hour), up = sun.y, cloud = Math.max(settings.cloud, settings.rain * 0.85), day = smooth(-0.12, 0.25, up), dusk = Math.exp(-(((up - 0.02) / 0.13) ** 2))
    this.night = 1 - smooth(-0.1, 0.06, up)
    // Without lamps, a night is nearly black. Full darkness comes by midnight even in midsummer.
    const dark = (1 - smooth(-0.16, -0.03, up)) * settings.nightDark, faint = 1 - 0.88 * dark
    const me = U.uPlayer.value; this.aura.position.set(me.x + U.uCamH.value.x * 0.45, me.y + 2.5, me.z + U.uCamH.value.z * 0.45); this.aura.intensity = dark * settings.nightGlow * 5
    if (up > -0.03) { // sun, reddening near the horizon
      this.key.color.setRGB(1, mix(0.42, 0.93, up / 0.4), mix(0.16, 0.8, up / 0.5)); this.key.intensity = 3.0 * smooth(-0.03, 0.16, up) * (1 - 0.88 * cloud); this.aim(this.key, new THREE.Vector3(sun.x, Math.max(0.05, up), sun.z).normalize(), focus)
    } else { // a full moon stands opposite the sun
      this.key.color.setRGB(0.5, 0.66, 1); this.key.intensity = 1.1 * smooth(0.03, 0.2, -up) * (1 - 0.9 * cloud) * (1 - 0.66 * dark); this.aim(this.key, new THREE.Vector3(-sun.x, Math.max(0.05, -up), -sun.z).normalize(), focus)
    }
    const s = new THREE.Color(mix(0.075, 0.4, day) + dusk * 0.2 * (1 - cloud * 0.7), mix(0.11, 0.43, day) + dusk * 0.05, mix(0.17, 0.44, day) + dusk * 0.08); s.lerp(new THREE.Color(1, 1, 1).multiplyScalar((s.r + s.g + s.b) / 3), cloud * 0.45 * day).multiplyScalar((1 - 0.25 * cloud) * faint)
    U.uIndoor.value = faint * faint

    if (settings.storm > 0 && t > this.next) { this.strike(t, focus); this.next = t + (3 + Math.random() * 14) / settings.storm }
    this.flash = 0
    this.pulses = this.pulses.filter((p) => { const age = t - p.at; if (age >= 0) this.flash += p.power * Math.exp(-age / p.fade); return age < p.fade * 6 })
    this.flash = Math.min(1.2, this.flash) * settings.flash
    this.bolt.intensity = this.flash * 5.5; if (!this.pulses.length) this.streak.visible = false
    this.streak.layers.set(this.flash > 0.12 ? 0 : 1); this.sunUp = up
    // For light shafts and cloud shadows: colour and strength of the sun or moon.
    U.uSunCol.value.set(this.key.color.r, this.key.color.g, this.key.color.b).multiplyScalar(this.key.intensity * 0.045); U.uSunny.value = up > 0.02 ? Math.min(1, this.key.intensity / 2) * smooth(0.02, 0.2, settings.cloud) : 0
    s.add(new THREE.Color(0.35, 0.42, 0.6).multiplyScalar(this.flash * 0.8))
    this.hemi.color.copy(s); this.hemi.groundColor.copy(s).multiply(new THREE.Color(0.42, 0.4, 0.34).lerp(new THREE.Color(0.85, 0.88, 0.95), settings.snow)); this.hemi.intensity = 2.1 // snow throws light back up
    U.uSky.value.copy(s); this.fogColour.copy(s).multiplyScalar(0.62)

    // The few closest working lamps get real lights with shadows.
    const near = this.working.map((l) => ({ l, d: Math.hypot(l.x - focus.x, l.z - focus.z) })).sort((a, b) => a.d - b.d).slice(0, POOL).filter((n) => n.d < 60).map((n) => n.l)
    this.assigned = this.assigned.map((l) => (l && near.includes(l) ? l : null))
    for (const l of near) if (!this.assigned.includes(l)) { const i = this.assigned.indexOf(null); if (i >= 0) this.assigned[i] = l }
    this.frame++
    this.lamps.forEach((light, i) => {
      const l = this.assigned[i]; let p = 0
      if (l) { light.position.set(l.x, l.y, l.z); light.target.position.set(l.x, l.y - 4, l.z); light.target.updateMatrixWorld(); p = this.night; if (l.flicker) { const n = Math.sin(t * 7 + l.flicker) + Math.sin(t * 17.3 + l.flicker * 3) + Math.sin(t * 2.1 + l.flicker); p *= n > 1.1 ? 0.1 : n > 0.8 ? 0.55 : 1 } }
      light.intensity = p * 38; if (p > 0) light.shadow.needsUpdate = this.frame % 2 === i % 2
      this.glows[i].set(light.position.x, light.position.y - 0.6, light.position.z, 2.6); this.glowColours[i].set(1, 0.6, 0.28).multiplyScalar(p * 0.4)
    })
    const f = this.fires.filter((p) => p.fuel > 0).map((p) => ({ p, d: Math.hypot(p.x - focus.x, p.z - focus.z) })).sort((a, b) => a.d - b.d)[0], g = POOL
    t = beat(t)
    if (f && f.d < 60) {
      const flick = Math.min(1, 0.35 + f.p.fuel) * (f.p.stove ? 0.45 : 1) * (0.82 + Math.sin(t * 11) * 0.08 + Math.sin(t * 27.7) * 0.06 + Math.sin(t * 5.3) * 0.07)
      this.fire.position.set(f.p.x + Math.sin(t * 9) * 0.05, f.p.y + (f.p.stove ? 0.6 : 0.85), f.p.z + Math.cos(t * 8) * 0.05); this.fire.intensity = 48 * flick; this.fire.shadow.needsUpdate = this.frame % 2 === 0
      this.glows[g].set(this.fire.position.x, this.fire.position.y, this.fire.position.z, 2.4); this.glowColours[g].set(1, 0.4, 0.12).multiplyScalar(0.22 * flick)
    } else { this.fire.intensity = 0; this.glowColours[g].set(0, 0, 0) }
    void dt
  }
}
