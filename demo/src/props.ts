// Street lamps, wrecked cars, a stranded tram and campfires.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { area, City, inside, rng, type P2 } from './map'
import { patch } from './glsl'
import { area as AREA } from './area'

const tinted = (g: THREE.BufferGeometry, hex: number) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const cube = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)
const rusty = () => patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { colour: `
  float ru=fbm(vWPos.xz*1.7+vWPos.y*2.); if(ru>.62-.2*uDecay) diffuseColor.rgb=mix(vec3(.1,.04,.018),vec3(.16,.07,.03),hash21(floor(vWPos.xz*9.)+floor(vWPos.y*9.)));
  if(fbm(vWPos.xz*1.1+30.)+(uOver-1.)*.5>.5&&hash21(floor(vWPos.xz*7.))>.25) diffuseColor.rgb=mix(vec3(.07,.055,.03),vec3(.035,.06,.02),uGrass);
  if((vec4(normalize(vNormal),0.)*viewMatrix).y>.6&&snowAt(vWPos.xz,1.1)>.5) diffuseColor.rgb=snowColour(vWPos.xz); if(uArt>.5){ // whole patches of rust, moss and snow instead of dots
    vec3 b=vColor.rgb; float up=(vec4(normalize(vNormal),0.)*viewMatrix).y; float k=fbm(vWPos.xz*.9+vWPos.y*1.1+5.);
    if(k>.58-.2*uDecay) b=vec3(.15,.062,.026)*(vnoise(vWPos.xz*3.+vWPos.y*3.)>.6?1.3:1.); if(k>.555-.2*uDecay&&k<=.58-.2*uDecay) b*=.55;
    if(up>.3&&fbm(vWPos.xz*.7+30.)+(uOver-1.)*.5>.38) b=mix(vec3(.1,.08,.045),vec3(.05,.085,.03),uGrass)*(vnoise(vWPos.xz*2.5)>.55?1.25:1.);
    if(up>.6&&uSnow>.12+.3*vnoise(vWPos.xz*1.3)) b=snowColour(vWPos.xz); diffuseColor.rgb=b; }
  diffuseColor.rgb*=1.-.25*uWet;` })

export type Lamp = { x: number; y: number; z: number; flicker: number }
export function createProps(city: City, fires: P2[], spawn: P2) {
  const group = new THREE.Group(), r = rng(77), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1)
  const X = city.d.size[0] / 2 + 20, Z = city.d.size[1] / 2 + 20, within = (x: number, z: number) => Math.abs(x) < X && Math.abs(z) < Z

  // OSM only has a few lamps here, so more are placed along the streets.
  const lamps: { x: number; z: number; a: number }[] = city.d.lamps.map(([x, z]) => ({ x, z, a: r() * 6.28 }))
  const cars: { x: number; z: number; a: number }[] = []
  for (const road of city.d.roads) {
    if (road.area || road.w < 4) continue
    let travelled = r() * 20
    for (let i = 1; i < road.p.length; i++) {
      const [a, b] = [road.p[i - 1], road.p[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len
      for (; travelled < len; travelled += 24) {
        const side = r() < 0.5 ? 1 : -1, o = road.w / 2 + 0.3, x = a[0] + dx * travelled - dz * o * side, z = a[1] + dz * travelled + dx * o * side
        if (within(x, z) && !city.nearBuilding(x, z, 0.4) && !lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 16)) lamps.push({ x, z, a: Math.atan2(-dz * -side, dx * -side) })
        if (road.s === 'asphalt' && r() < 0.35) { const co = (r() - 0.5) * (road.w - 2.5), cx = a[0] + dx * travelled - dz * co, cz = a[1] + dz * travelled + dx * co; if (within(cx, cz) && city.height(cx, cz) > 0 && !city.nearBuilding(cx, cz, 2.4) && Math.hypot(cx - spawn[0], cz - spawn[1]) > 5 && !cars.some((c) => Math.hypot(c.x - cx, c.z - cz) < 6)) cars.push({ x: cx, z: cz, a: Math.atan2(-dz, dx) + (r() - 0.5) * 0.9 }) }
      }
      travelled -= len
    }
  }
  // Cars left in rows on the mapped car parks.
  for (const p of city.d.parking ?? []) {
    if (Math.abs(area(p)) < 60) continue
    let k = 0, long = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > long) { long = l; k = i } })
    const [a, b] = [p[k], p[(k + 1) % p.length]], dx = (b[0] - a[0]) / long, dz = (b[1] - a[1]) / long, reach = 90
    for (let u = 1.5; u < Math.min(long, 2 * reach); u += 2.9) for (let v = 3; v < reach; v += 6.4) {
      if (r() > 0.24) continue
      const x = a[0] + dx * u - dz * v, z = a[1] + dz * u + dx * v
      if (inside(x, z, p) && within(x, z) && !city.nearBuilding(x, z, 2.6) && Math.hypot(x - spawn[0], z - spawn[1]) > 5 && !cars.some((c) => Math.hypot(c.x - x, c.z - z) < 2.6)) cars.push({ x, z, a: Math.atan2(-dx, -dz) + (r() - 0.5) * 0.25 })
    }
  }
  const post = mergeGeometries([cube(0.16, 0.5, 0.16, 0, 0.25, 0, 0x23272b), cube(0.09, 4.4, 0.09, 0, 2.2, 0, 0x2b3035), cube(0.9, 0.08, 0.08, 0.4, 4.4, 0, 0x2b3035), cube(0.34, 0.1, 0.26, 0.8, 4.38, 0, 0x1c1f22)])
  const posts = new THREE.InstancedMesh(post, rusty(), lamps.length), bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff }), working: Lamp[] = []
  lamps.forEach((l, i) => {
    const y = city.height(l.x, l.z); posts.setMatrixAt(i, m4.compose(new THREE.Vector3(l.x, y, l.z), q.setFromAxisAngle(up, l.a), one))
    city.circles.push({ x: l.x, z: l.z, r: 0.12, min: 0 })
    if (r() < 0.17 || Math.hypot(l.x - spawn[0], l.z - spawn[1]) < 14) working.push({ x: l.x + Math.cos(l.a) * 0.8, y: y + 4.28, z: l.z - Math.sin(l.a) * 0.8, flicker: r() < 0.4 ? r() * 100 + 1 : 0 })
  })
  posts.castShadow = posts.receiveShadow = true; group.add(posts)
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.06, 0.2), bulbMat, Math.max(1, working.length))
  working.forEach((l, i) => bulbs.setMatrixAt(i, m4.makeTranslation(l.x, l.y + 0.02, l.z))); group.add(bulbs)

  const carG = mergeGeometries([cube(4.2, 0.62, 1.74, 0, 0.62, 0, 0xffffff), cube(2.3, 0.55, 1.5, -0.2, 1.2, 0, 0x11161a), cube(2.0, 0.07, 1.45, -0.2, 1.5, 0, 0xffffff), ...[-1.3, 1.3].flatMap((x) => [-0.78, 0.78].map((z) => cube(0.62, 0.5, 0.2, x, 0.25, z, 0x0c0c0d)))])
  const wrecks = new THREE.InstancedMesh(carG, rusty(), Math.max(1, cars.length)), paint = [0x5b6a70, 0x6b3a30, 0x7a7568, 0x3d4a3f, 0x37455a, 0x8a8a84]
  cars.forEach((c, i) => {
    wrecks.setMatrixAt(i, m4.compose(new THREE.Vector3(c.x, city.height(c.x, c.z) - 0.08, c.z), q.setFromEuler(new THREE.Euler(0, c.a, (r() - 0.5) * 0.08)), one)); wrecks.setColorAt(i, new THREE.Color(paint[(r() * paint.length) | 0]))
    for (const o of [-1.4, 0, 1.4]) city.circles.push({ x: c.x + Math.cos(c.a) * o, z: c.z - Math.sin(c.a) * o, r: 0.95, min: 0 })
  })
  wrecks.castShadow = wrecks.receiveShadow = true; group.add(wrecks)

  // Vehicles stranded on the real tracks, at the spot closest to the one named in areas.json.
  const onTrack = (tracks: P2[][], near: P2, minLength: number) => {
    let best = 1e9, out: { x: number; z: number; ang: number } | undefined
    for (const t of tracks) for (let i = 1; i < t.length; i++) {
      const [a, b] = [t[i - 1], t[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < minLength) continue
      const k = Math.max(0.2, Math.min(0.8, ((near[0] - a[0]) * (b[0] - a[0]) + (near[1] - a[1]) * (b[1] - a[1])) / (len * len))), x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k, d = Math.hypot(x - near[0], z - near[1])
      if (d < best) { best = d; out = { x, z, ang: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) } }
    }
    return best < 120 ? out : undefined
  }
  const block = (x: number, z: number, ang: number, half: number, rad: number) => { for (let o = -half; o <= half; o += 1) city.circles.push({ x: x + Math.cos(ang) * o, z: z - Math.sin(ang) * o, r: rad, min: 0 }) }
  const spot = AREA.tram && onTrack(city.d.rails, AREA.tram, 12)
  if (spot) {
    const { x: tx, z: tz, ang } = spot
    const parts: THREE.BufferGeometry[] = []
    for (const s of [-7.4, 7.4]) { parts.push(cube(14, 1.3, 2.4, s, 1.1, 0, 0x1f3f66), cube(13.8, 1.1, 2.3, s, 2.3, 0, 0x0c1114), cube(14, 0.35, 2.4, s, 3, 0, 0xb0ab98)); for (let i = -3; i <= 3; i++) parts.push(cube(0.16, 1.1, 2.42, s + i * 2.25, 2.3, 0, 0xb0ab98)) }
    const tram = new THREE.Mesh(mergeGeometries(parts), rusty()); tram.position.set(tx, city.height(tx, tz), tz); tram.rotation.set(0.05, ang, 0); tram.castShadow = tram.receiveShadow = true; group.add(tram)
    block(tx, tz, ang, 14, 1.35)
  }
  const yard = AREA.wagons && city.d.railways
  if (yard) for (const [i, off] of [[0, 0], [1, -9], [2, 12], [3, 24], [4, -26]]) {
    const w = onTrack(yard, [AREA.wagons![0] + off, AREA.wagons![1] + (i % 2 ? 24 : -14) + off], 14); if (!w) continue
    const hue = [0x6b3324, 0x4a4f45, 0x70452c, 0x3f4a52, 0x6b3324][i], g = i % 2 ? [cube(12.6, 2.5, 2.7, 0, 2.35, 0, hue), cube(12.8, 0.22, 2.8, 0, 3.7, 0, 0x4b4843), cube(2, 2.1, 2.76, 0, 2.3, 0, 0x2c211b)] : [tinted(new THREE.CylinderGeometry(1.35, 1.35, 11.4, 10).rotateZ(Math.PI / 2).translate(0, 2.55, 0), hue), cube(0.9, 0.5, 0.9, 0, 4.0, 0, hue)]
    const m = new THREE.Mesh(mergeGeometries([...g, cube(12.6, 0.28, 2.2, 0, 1.02, 0, 0x1d1b19), ...[-4.6, -3, 3, 4.6].flatMap((x) => [-0.76, 0.76].map((z) => cube(0.9, 0.85, 0.16, x, 0.5, z, 0x171615)))]), rusty())
    if (city.circles.some((c) => c.r === 1.36 && Math.hypot(c.x - w.x, c.z - w.z) < 14)) continue // another wagon is already here
    m.position.set(w.x, city.height(w.x, w.z), w.z); m.rotation.y = w.ang; m.castShadow = m.receiveShadow = true; group.add(m); block(w.x, w.z, w.ang, 6, 1.36)
  }

  const animate = (night: number) => {
    bulbMat.color.setRGB(1, 0.72, 0.4).multiplyScalar(0.08 + night * 3)
  }
  return { group, working, animate }
}
