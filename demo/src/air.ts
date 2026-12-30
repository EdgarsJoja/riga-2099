// Smoke, embers and visible breath: a few hundred square dots, moved here and drawn at once.
import * as THREE from 'three'
import { overlay } from './art'
import { LIT, U } from './glsl'
import { settings } from './settings'
import type { City } from './map'
import type { Fire } from './fires'

const N = 1500, SMOKE = 0, EMBER = 1, BREATH = 2, DUST = 3, CHIP = 4, LEAF = 5, SPLASH = 6, MOTE = 7, LIFE = [7.5, 1.6, 1.7, 1.5, 0.9, 1.8, 0.55, 9], PULL = [0, 0, 0, 0, 9, 1.6, 9, 0]
type Breather = { x: number; y: number; z: number; a: number; speed: number }

export function createAir(city: City, chimneys: Map<number, THREE.Vector3>) {
  const pos = new Float32Array(N * 3), info = new Float32Array(N * 3).fill(-1), vel = new Float32Array(N * 3), g = new THREE.BufferGeometry(), due = new Map<object | string, number>(); let next = 0
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3)) // kind, age (0-1, below 0 = unused), seed
  const m = overlay(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `uniform vec4 uGlow[5],uTorch[4],uTorchDir[4]; uniform vec3 uGlowCol[5]; uniform mat4 uSunMat; uniform vec3 uSunCol; uniform highp sampler2DShadow uSunMap; ${LIT} attribute vec3 aInfo; varying vec3 vI,vL;
      void main(){ vI=aInfo; float k=aInfo.x, a=aInfo.y; vL=lit(position); gl_Position=a<0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(position,1.);
        gl_PointSize=k<.5?2.+floor(a*7.+aInfo.z*2.):k<1.5?1.:k<2.5?2.+floor(a*3.):k<3.5?2.+floor(a*4.):k<4.5?1.+floor(aInfo.z*2.):k<5.5?2.:k<6.5?1.+floor(aInfo.z*1.6):1.;
        if(k>6.5){ vec4 s=uSunMat*vec4(position,1.); float sun=texture(uSunMap,vec3(s.xy/s.w,s.z/s.w-.0015)); vL=vL*.55+uSunCol*sun*5.; if(dot(vL,vec3(1.))<.16) gl_Position=vec4(2.,2.,2.,1.); } }`,
    fragmentShader: /* glsl */ `uniform vec3 uSky; uniform vec2 uSnap; varying vec3 vI,vL;
      void main(){ ivec2 i=ivec2(mod(gl_FragCoord.xy+uSnap,4.)); int b[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float d=(float(b[i.y*4+i.x])+.5)/16., k=vI.x; vec3 light=uSky+vL*.7+.02;
        if(k>.5&&k<1.5){ gl_FragColor=vec4(mix(vec3(3.2,1.5,.4),vec3(1.4,.25,.04),vI.y),1.); return; }
        if(k>3.5){ gl_FragColor=vec4(k<4.5?light*mix(vec3(.4,.25,.13),vec3(.62,.44,.25),vI.z):k<5.5?light*mix(vec3(.75,.3,.08),vec3(.85,.55,.12),vI.z):k<6.5?light*1.5:vL,k>6.5?.75:1.); return; }
        if(length(gl_PointCoord-.5)>.54||d>1.7*(1.-vI.y)) discard; // round puffs that crumble at the end
        gl_FragColor=vec4(k<.5?uSky*(.5+.25*vI.z)+vL*.12+vec3(.3,.1,.02)*exp(-vI.y*22.):k<2.5?uSky*2.+.04+vL*.4:light*vec3(.5,.44,.36),k<.5?.42:k<2.5?.6:.38); }`,
  }))
  const points = new THREE.Points(g, m); points.frustumCulled = false
  const add = (kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) => { const i = next; next = (next + 1) % N; pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); info.set([kind, 0, Math.random()], i * 3) }
  /** Runs f "rate" times per second for each source. */
  const every = (key: object | string, rate: number, dt: number, f: () => void) => { let t = (due.get(key) ?? Math.random()) + rate * dt; while (t >= 1) { t--; f() } due.set(key, t) }
  const r = (s: number) => (Math.random() - 0.5) * s
  /** A handful of something thrown up at a spot. */
  const burst = (what: 'chips' | 'smash' | 'sparks' | 'splash' | 'leaves' | 'dust', x: number, z: number, n: number) => {
    const y = city.height(x, z), many = (kind: number, count: number, high: number, wide: number, up: number) => { for (let i = 0; i < count; i++) add(kind, x + r(0.5), y + Math.random() * high, z + r(0.5), r(wide), up * (0.4 + Math.random() * 0.8), r(wide)) }
    if (what === 'chips') { many(CHIP, n, 0.9, 3, 2.4); many(DUST, 2, 0.6, 0.8, 0.3) } else if (what === 'smash') { many(CHIP, n, 1.3, 4.5, 3.4); many(DUST, n / 2, 1, 1.8, 0.5) }
    else if (what === 'sparks') many(EMBER, n, 0.7, 2.6, 3); else if (what === 'splash') { const w = Math.max(y, settings.waterLevel); for (let i = 0; i < n; i++) add(SPLASH, x + r(0.4), w + 0.05, z + r(0.4), r(2.6), 1.4 + Math.random() * 1.6, r(2.6)) }
    else if (what === 'leaves') many(LEAF, n, 0.15, 2.4, 1.7); else many(DUST, n, 0.1, 0.7, 0.25)
  }

  const update = (dt: number, focus: THREE.Vector3, fires: Fire[], home: number | undefined, people: Breather[]) => {
    let hearths = 0; for (const h of U.uHearth.value) h.set(0, 0, -99, 0)
    for (const f of fires) {
      if (f.fuel <= 0 || Math.hypot(f.x - focus.x, f.z - focus.z) > 70) continue
      const b = city.buildingAt(f.x, f.z), power = Math.min(1, 0.4 + f.fuel), out = b && (chimneys.get(b.group) ?? new THREE.Vector3(f.x, b.base + b.top + 0.2, f.z))
      if (b && hearths < 4) U.uHearth.value[hearths++].set(f.x, f.z, b.group, power * (0.85 + 0.15 * Math.sin(U.uTime.value * 9 + f.x)))
      if (!b || b.group !== home) every(f, 3.2 * power, dt, () => out ? add(SMOKE, out.x + r(0.3), out.y, out.z + r(0.3), r(0.3), 1.1, r(0.3)) : add(SMOKE, f.x + r(0.4), f.y + 1.1, f.z + r(0.4), r(0.3), 1.3, r(0.3)))
      if (!f.stove) every('e' + f.x + f.z, 7 * power * (1 - settings.rain * 0.5), dt, () => add(EMBER, f.x + r(0.5), f.y + 0.5, f.z + r(0.5), r(1.2), 1.4 + Math.random() * 1.6, r(1.2)))
    }
    // Breath shows in cold air, and comes faster when running.
    if (settings.temperature < 7) people.forEach((p, i) => every('b' + i, 0.32 + p.speed * 0.07, dt, () => { for (let k = 0; k < 5; k++) add(BREATH, p.x + Math.cos(p.a) * 0.35 + r(0.12), p.y + 1.75 + r(0.1), p.z - Math.sin(p.a) * 0.35 + r(0.12), Math.cos(p.a) * 0.5 + r(0.2), 0.22 + r(0.1), -Math.sin(p.a) * 0.5 + r(0.2)) }))
    // Dust hangs in rooms. It only shows where sunlight or a flashlight falls on it.
    if (home !== undefined) every('mote', 26, dt, () => { const a = Math.random() * 6.28, d = Math.random() ** 0.5 * 9, x = focus.x + Math.cos(a) * d, z = focus.z + Math.sin(a) * d; if (city.buildingAt(x, z)?.group === home) add(MOTE, x, city.height(x, z) + 0.2 + Math.random() * 2.3, z, r(0.12), -0.03, r(0.12)) })
    // Gusts lift fallen leaves off the ground.
    if (settings.wind > 0.35 && U.uLitter.value > 0.2) every('gust', settings.wind * U.uLitter.value * 16, dt, () => { const x = focus.x + r(settings.viewHeight * 1.7), z = focus.z + r(settings.viewHeight * 1.5); if (!city.buildingAt(x, z) && city.height(x, z) > settings.waterLevel) add(LEAF, x, city.height(x, z) + 0.05, z, 2 + settings.wind * 4 + r(1), 1.1 + Math.random(), 1 + settings.wind * 1.7 + r(1)) })
    const w = settings.wind * 1.6
    for (let i = 0; i < N; i++) {
      if (info[i * 3 + 1] < 0) continue
      const k = info[i * 3], age = (info[i * 3 + 1] += dt / LIFE[k]); if (age >= 1) { info[i * 3 + 1] = -1; continue }
      if (PULL[k]) { vel[i * 3 + 1] -= PULL[k] * dt; const ground = Math.max(city.height(pos[i * 3], pos[i * 3 + 2]), k === SPLASH ? settings.waterLevel : -99) + 0.03; if (pos[i * 3 + 1] <= ground && vel[i * 3 + 1] < 0) { if (k === SPLASH) { info[i * 3 + 1] = -1; continue } pos[i * 3 + 1] = ground; vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0 } }
      const push = k === CHIP || k === SPLASH || k === MOTE || k === LEAF ? 0 : k === SMOKE ? Math.min(1, age * 3) : k === EMBER ? 0.6 : 0.25, wob = Math.sin(U.uTime.value * 2 + info[i * 3 + 2] * 40) * (k === EMBER ? 0.9 : k === CHIP || k === SPLASH ? 0 : k === LEAF ? (vel[i * 3 + 1] ? 0.7 : 0) : k === MOTE ? 0.06 : 0.25)
      pos[i * 3] += (vel[i * 3] + w * push + wob) * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * (PULL[k] ? 1 : 1 - age * 0.5) * dt; pos[i * 3 + 2] += (vel[i * 3 + 2] + w * 0.43 * push) * dt
    }
    g.attributes.position.needsUpdate = g.attributes.aInfo.needsUpdate = true
  }
  return { points, update, burst }
}
