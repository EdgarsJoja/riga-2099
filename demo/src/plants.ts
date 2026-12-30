// Trees, bushes and grass. Each plant has a threshold, so the overgrowth slider works live.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { City, rng } from './map'
import { patch, U, NOISE, UNIFORMS } from './glsl'

const CHUNK = 72
const VERT = /* glsl */ `
float grown=smoothstep(aMin-.02,aMin+.1,uOver+.001); transformed*=aMin<=0.?1.:grown;
{ vec2 ip=instanceMatrix[3].xz; float tm=floor(uTime*10.)/10., s=sin(tm*(1.1+uWind*2.)+ip.x*.35+ip.y*.27+position.y*.6)*.6+sin(tm*3.1+ip.x+position.x*3.)*.25; transformed.xz+=s*aSway*(.02+.14*uWind);
  // Gusts run through the grass, and people push it aside. Directions are turned into the plant's own space.
  float gust=smoothstep(.52,.74,vnoise(ip*.055-uDrift*.055))*smoothstep(.2,.7,uWind); vec2 o=abs(ip-uPlayer.xz); vec4 wr=max(o.x,o.y)>31.?vec4(.5,.5,0.,0.):texture2D(uWear,ip/64.); float low=smoothstep(2.2,1.,position.y)*min(1.,aSway*1.6);
  vec2 push=vec2(.92,.39)*gust*min(aSway,1.5)*.26+(wr.xy*2.-1.)*wr.z*low*(.25+position.y)*.8; mat4 im=instanceMatrix; transformed.xz+=vec2(dot(im[0].xz,push),dot(im[2].xz,push))/dot(im[0].xyz,im[0].xyz); transformed.y*=1.-.72*wr.z*low; }
`
// Grass only stands where the ground itself has turned green.
const GRASS = 'transformed*=smoothstep(.47,.62,greenAt(instanceMatrix[3].xz)); transformed.y*=(.6+.4*uGrass)*(1.-.55*uSnow); { vec2 gp=instanceMatrix[3].xz; transformed*=vec3(1.9,1.25,1.9)*step(.5+.45*smoothstep(.62,.4,vnoise(gp*.55)),hash21(floor(gp*50.))); } // fewer, bolder tufts, in groups\n'
const ATTR = 'attribute float aMin; attribute float aSway;\n'
// aLeaf: leaf centre, and w = when it drops (0-1), -1 for wood, -2 for evergreen needles.
const LEAF_ATTR = ATTR + 'attribute vec4 aLeaf;\n'
const LEAF = /* glsl */ `if(aLeaf.w>=0.){ float on=smoothstep(aLeaf.w-.04,aLeaf.w+.04,uLeaves*1.08-.04); transformed=mix(aLeaf.xyz,transformed,on*mix(1.,.75,uFresh)); }
`
const LEAF_COLOUR = /* glsl */ `
if(vLeaf.x>=0.){ float t=vLeaf.y; vec3 a=t<.4?vec3(.27,.17,.025):t<.75?vec3(.24,.085,.018):vec3(.17,.035,.018); a*=.6+.7*vLeaf.x; diffuseColor.rgb=mix(diffuseColor.rgb,a,smoothstep(vLeaf.x*.6,vLeaf.x*.6+.4,uAutumn)); diffuseColor.rgb*=mix(vec3(1.),vec3(1.5,1.6,1.),uFresh); }
diffuseColor.rgb*=1.-.2*uWet;
float up=(vec4(normalize(vNormal),0.)*viewMatrix).y; if(uSnow>.02&&up>(vLeaf.x<-1.5?.15:.3)&&hash21(floor(vWPos.xz*7.)+floor(vWPos.y*7.))<uSnow*1.1) diffuseColor.rgb=snowColour(vWPos.xz);
`

function paint(g: THREE.BufferGeometry, c: THREE.Color, sway: (y: number) => number, vary = 0, r = Math.random) {
  const p = g.attributes.position, col = new Float32Array(p.count * 3), sw = new Float32Array(p.count); let k = 1
  for (let i = 0; i < p.count; i++) { if (i % 4 === 0) k = 1 + (r() - 0.5) * vary; col.set([c.r * k, c.g * k, c.b * k], i * 3); sw[i] = sway(p.getY(i)) }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1)); g.deleteAttribute('uv')
  if (!g.attributes.aLeaf) { const w = new Float32Array(p.count * 4).fill(-1); g.setAttribute('aLeaf', new THREE.BufferAttribute(w, 4)) }
  return g
}

// Leaves are plain squares: at this resolution each one becomes a few pixels.
function foliage(r: () => number, clumps: { x: number; y: number; z: number; r: number }[], perClump: number, leaf: number, colour: THREE.Color, evergreen = false) {
  const out: THREE.BufferGeometry[] = [], cy = clumps.reduce((s, c) => s + c.y, 0) / clumps.length
  for (const c of clumps) for (let i = 0; i < perClump; i++) {
    const d = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), p = d.clone().multiplyScalar(c.r * (0.65 + 0.4 * r())).add(new THREE.Vector3(c.x, c.y, c.z))
    const g = new THREE.PlaneGeometry(leaf * (0.7 + r() * 0.7), leaf * (0.7 + r() * 0.7)); g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6))); g.translate(p.x, p.y, p.z)
    const n = p.clone().sub(new THREE.Vector3(0, cy - c.r * 0.6, 0)).normalize().lerp(d, 0.45).normalize()
    for (let k = 0; k < 4; k++) g.attributes.normal.setXYZ(k, n.x, n.y, n.z)
    const drop = evergreen ? -2 : r(), at = new Float32Array(16); for (let k = 0; k < 4; k++) at.set([p.x, p.y, p.z, drop], k * 4)
    g.setAttribute('aLeaf', new THREE.BufferAttribute(at, 4))
    out.push(g)
  }
  return paint(mergeGeometries(out), colour, () => 1, 0.7, r)
}
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 4, 1, true).toNonIndexed()
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
}
/** Branches to every leaf clump, with twigs, so the plant still reads as a tree when bare. */
function branches(r: () => number, clumps: { x: number; y: number; z: number; r: number }[], from: (y: number) => number, thick: number) {
  return mergeGeometries(clumps.flatMap((c) => {
    const end = new THREE.Vector3(c.x, c.y, c.z)
    return [limb(new THREE.Vector3(0, from(c.y), 0), end, thick, thick * 0.55), ...Array.from({ length: 7 }, () => limb(end, end.clone().add(new THREE.Vector3(r() - 0.5, r() * 0.9 - 0.2, r() - 0.5).normalize().multiplyScalar(c.r * (0.8 + r() * 0.4))), thick * 0.5, thick * 0.3))]
  }))
}
function spruce(seed: number) {
  const r = rng(seed), clumps = Array.from({ length: 9 }, (_, i) => ({ x: 0, z: 0, y: 1.3 + i * 0.85, r: 1.75 * (1 - i / 9.5) }))
  const trunk = paint(new THREE.CylinderGeometry(0.04, 0.18, 8.6, 5).translate(0, 4.1, 0).toNonIndexed(), new THREE.Color(0x2c211a), (y) => Math.max(0, y / 9) * 0.3)
  return mergeGeometries([trunk, foliage(r, clumps, 44, 0.42, new THREE.Color(0x24391f), true).toNonIndexed()])
}
function tree(seed: number, birch: boolean) {
  const r = rng(seed), h = birch ? 8 : 7, clumps = []
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + r(), d = i === 6 ? 0 : (birch ? 0.9 : 1.6) * (0.5 + r() * 0.7); clumps.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, y: h * (0.5 + 0.07 * i) + r() * 0.5, r: (birch ? 0.95 : 1.35) * (0.8 + r() * 0.4) }) }
  const trunk = paint(new THREE.CylinderGeometry(0.07, birch ? 0.16 : 0.24, h * 0.8, 6).translate(0, h * 0.4 - 0.2, 0).toNonIndexed(), new THREE.Color(birch ? 0x8d8a80 : 0x33271e), (y) => Math.max(0, y / h) * 0.4)
  const wood = paint(branches(r, clumps, (y) => Math.max(1.5, y * 0.62), birch ? 0.06 : 0.09), new THREE.Color(birch ? 0x4a4038 : 0x33271e), (y) => Math.max(0, y / h) * 0.6)
  return mergeGeometries([trunk, wood, foliage(r, clumps, 46, 0.42, new THREE.Color(birch ? 0x53692a : 0x374f20)).toNonIndexed()])
}
function bush(seed: number) {
  const r = rng(seed), clumps = [0, 1, 2].map(() => ({ x: (r() - 0.5) * 1.1, y: 0.35 + r() * 0.4, z: (r() - 0.5) * 1.1, r: 0.55 }))
  return mergeGeometries([paint(branches(r, clumps, () => 0, 0.045), new THREE.Color(0x3a2c22), (y) => y * 0.5), foliage(r, clumps, 30, 0.26, new THREE.Color(0x40571f)).toNonIndexed()])
}
function tuft() {
  const r = rng(5), pos: number[] = [], nor: number[] = []
  for (let i = 0; i < 7; i++) { const a = r() * 6.28, x = (r() - 0.5) * 0.5, z = (r() - 0.5) * 0.5, w = 0.05, h = 0.45 + r() * 0.6, l = 0.25; pos.push(x - Math.cos(a) * w, 0, z - Math.sin(a) * w, x + Math.cos(a) * w, 0, z + Math.sin(a) * w, x + Math.sin(a) * l, h, z - Math.cos(a) * l); for (let k = 0; k < 3; k++) nor.push(0, 1, 0) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(42).fill(0), 2))
  return paint(g, new THREE.Color(0x5a6430), (y) => y * 1.5, 0)
}

type Plant = { x: number; z: number; s: number; min: number; tint: number }
export function createPlants(city: City, keepClear: { x: number; z: number; r: number }[]) {
  const group = new THREE.Group(), r = rng(2099), X = city.d.size[0] / 2 + 25, Z = city.d.size[1] / 2 + 25, spread = (city.d.size[0] * city.d.size[1]) / 437971 // keeps density the same in every area
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { attributes: LEAF_ATTR, varyings: 'varying vec2 vLeaf;', vertex: LEAF + VERT, assign: 'vLeaf=vec2(aLeaf.w,hash21(floor(instanceMatrix[3].xz*3.)));', normal: 'normal=normalize(vNormal);', colour: LEAF_COLOUR })
  const grassMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { attributes: ATTR, vertex: VERT + GRASS, normal: 'normal=normalize(vNormal);', colour: 'diffuseColor.rgb=mix(vec3(.15,.115,.06)*(.6+.8*hash21(floor(vWPos.xz*2.))),diffuseColor.rgb*mix(vec3(1.),vec3(1.1,1.35,.9),uFresh),uGrass)*(1.-.2*uWet); diffuseColor.rgb*=1.12+.5*step(.5,gustAt(vWPos.xz)); if(uSnow>.1&&hash21(floor(vWPos.xz*7.))<uSnow*.55) diffuseColor.rgb=snowColour(vWPos.xz);' })
  const shadow = (m: THREE.Material) => { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = UNIFORMS + NOISE + LEAF_ATTR + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + LEAF + VERT) }; return m }
  const depth = shadow(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })), dist = shadow(new THREE.MeshDistanceMaterial({ side: THREE.DoubleSide }))

  const place = (geo: THREE.BufferGeometry, plants: Plant[], casts: boolean, material: THREE.Material = mat) => {
    const cells = new Map<string, Plant[]>()
    for (const p of plants) { const k = `${Math.floor(p.x / CHUNK)},${Math.floor(p.z / CHUNK)}`; (cells.get(k) || cells.set(k, []).get(k)!).push(p) }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), at = new THREE.Vector3(), size = new THREE.Vector3()
    for (const list of cells.values()) {
      const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a)
      g.setAttribute('aMin', new THREE.InstancedBufferAttribute(new Float32Array(list.map((p) => p.min)), 1))
      const mesh = new THREE.InstancedMesh(g, material, list.length)
      list.forEach((p, i) => { q.setFromAxisAngle(up, r() * 6.28); mesh.setMatrixAt(i, m4.compose(at.set(p.x, city.height(p.x, p.z) - 0.03, p.z), q, size.setScalar(p.s))); mesh.setColorAt(i, c.setRGB(0.55 + p.tint * 1.1, 0.6 + p.tint * 0.75, 0.6 + p.tint * 0.6)) })
      mesh.receiveShadow = true; mesh.castShadow = casts; mesh.customDepthMaterial = depth; mesh.customDistanceMaterial = dist
      group.add(mesh)
    }
  }
  const open = (x: number, z: number, gap: number) => city.height(x, z) > -0.2 && !city.nearBuilding(x, z, gap) && !keepClear.some((k) => Math.hypot(k.x - x, k.z - z) < k.r)

  const trees: Plant[] = city.d.trees.filter(([x, z]) => open(x, z, 0.6)).map(([x, z]) => ({ x, z, s: 0.85 + r() * 0.6, min: 0, tint: r() }))
  for (let i = 0; i < 17000 * spread; i++) {
    const x = (r() * 2 - 1) * X, z = (r() * 2 - 1) * Z, g = city.ground(x, z), want = 0.07 + g[2] * 0.3 - g[0] * 0.03
    if (r() < want && open(x, z, 2.2)) trees.push({ x, z, s: 0.45 + r() * 0.75, min: 0.25 + r() * 0.75, tint: r() })
  }
  const kinds = [tree(1, false), tree(2, false), tree(3, true), spruce(4)], sets: Plant[][] = [[], [], [], []]
  for (const t of trees) { sets[t.min > 0 && r() < 0.2 ? 3 : (r() * 3) | 0].push(t); city.circles.push({ x: t.x, z: t.z, r: 0.25 * t.s, min: t.min, tree: true }); city.addCover(t.x, t.z, 1.6 * t.s, city.height(t.x, t.z) + 7 * t.s) }
  kinds.forEach((k, i) => place(k, sets[i], true))

  const bushes: Plant[] = [], grass: Plant[] = []
  for (let i = 0; i < 60000 * spread; i++) { const x = (r() * 2 - 1) * X, z = (r() * 2 - 1) * Z, g = city.ground(x, z); if (r() < 0.05 + g[2] * 0.22 + g[3] * 0.35 && open(x, z, 0.35)) bushes.push({ x, z, s: 0.5 + r() * 0.9, min: 0.15 + r() * 0.85, tint: r() }) }
  for (let i = 0; i < 620000 * Math.min(spread, 1.05); i++) { const x = (r() * 2 - 1) * X, z = (r() * 2 - 1) * Z, g = city.ground(x, z), want = 0.5 + g[2] * 0.5; if (r() < want && open(x, z, 0.12)) grass.push({ x, z, s: 0.6 + r() * 0.9, min: 0.02, tint: r() }) }
  place(bush(9), bushes, true); place(tuft(), grass, false, grassMat)
  console.info(`plants: ${trees.length} trees, ${bushes.length} bushes, ${grass.length} grass`)
  return group
}
