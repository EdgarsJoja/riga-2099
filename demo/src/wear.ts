// Ground that remembers: grass pressed down by walking, and trails trodden into snow.
// One texture covers 64 x 64 m around the player and wraps around, so it never has to be moved.
import * as THREE from 'three'
import { settings } from './settings'
import { U } from './glsl'

const N = 256, CELL = 0.25, wrap = (i: number) => ((i % N) + N) % N, key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768

export function createWear() {
  const data = new Uint8Array(N * N * 4), tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat), bend = new Float32Array(N * N), live = new Set<number>(), snow = new Map<number, number>()
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; for (let k = 0; k < N * N; k++) data.set([128, 128, 0, 0], k * 4); tex.needsUpdate = true; U.uWear.value = tex
  let ci = 1e9, cj = 1e9, wait = 0, melt = 0, dirty = false
  const last = new Map<number, [number, number]>()
  /** Clear or fill the cells that came into range when the player moved. */
  const shift = (ni: number, nj: number) => {
    for (let j = nj - N / 2; j < nj + N / 2; j++) for (let i = ni - N / 2; i < ni + N / 2; i++) {
      if (Math.abs(i - ci + 0.5) < N / 2 && Math.abs(j - cj + 0.5) < N / 2) continue
      const k = wrap(j) * N + wrap(i); bend[k] = 0; live.delete(k); data[k * 4 + 2] = 0; data[k * 4 + 3] = (snow.get(key(i, j)) ?? 0) * 255
    }
    ci = ni; cj = nj; dirty = true
  }
  /** Somebody (id) stands here. */
  const tread = (id: number, x: number, z: number, indoors: boolean) => {
    const l = last.get(id); if (l && Math.hypot(x - l[0], z - l[1]) < 0.12) return
    last.set(id, [x, z]); if (indoors || !l || Math.hypot(x - l[0], z - l[1]) > 3) return
    const dx = x - l[0], dz = z - l[1], d = Math.hypot(dx, dz), deep = settings.snow > 0.2
    for (let j = Math.floor((z - 0.75) / CELL); j <= (z + 0.75) / CELL; j++) for (let i = Math.floor((x - 0.75) / CELL); i <= (x + 0.75) / CELL; i++) {
      const ox = (i + 0.5) * CELL - x, oz = (j + 0.5) * CELL - z, r = Math.hypot(ox, oz), near = Math.min(1, (0.8 - r) * 2.2); if (near <= 0) continue
      const k = wrap(j) * N + wrap(i), out = r + 0.05
      if (near > bend[k]) { bend[k] = near; data[k * 4] = 128 + 110 * Math.max(-1, Math.min(1, (dx / d) * 0.6 + (ox / out) * 0.7)); data[k * 4 + 1] = 128 + 110 * Math.max(-1, Math.min(1, (dz / d) * 0.6 + (oz / out) * 0.7)); data[k * 4 + 2] = near * 255; live.add(k) }
      if (deep && r < 0.4) { const v = Math.min(1, (snow.get(key(i, j)) ?? 0) + 0.5); snow.set(key(i, j), v); data[k * 4 + 3] = v * 255 }
    }
    dirty = true
  }
  const update = (x: number, z: number, dt: number, snowfall: number) => {
    const ni = Math.floor(x / CELL), nj = Math.floor(z / CELL); if (Math.max(Math.abs(ni - ci), Math.abs(nj - cj)) > 8) shift(ni, nj)
    if ((wait += dt) >= 0.1) {
      for (const k of live) { const b = bend[k]; bend[k] = b - wait * (b > 0.4 ? 0.2 : 0.012); if (bend[k] <= 0) { bend[k] = 0; live.delete(k) } data[k * 4 + 2] = bend[k] * 255 } // springs back quickly at first, then slowly
      if (live.size) dirty = true; wait = 0
    }
    if ((melt += dt) >= 2) { // new snow fills the trails, thaw removes them
      const fill = settings.snow < 0.15 ? 1 : melt * snowfall * 0.006
      if (snow.size && fill > 0) { for (const [k, v] of snow) { const n = v - fill, j = (k % 65536) - 32768, i = Math.floor(k / 65536) - 32768; if (n <= 0) snow.delete(k); else snow.set(k, n); if (Math.abs(i - ci + 0.5) < N / 2 && Math.abs(j - cj + 0.5) < N / 2) data[(wrap(j) * N + wrap(i)) * 4 + 3] = Math.max(0, n) * 255 } dirty = true }
      melt = 0
    }
    if (dirty) { tex.needsUpdate = true; dirty = false }
  }
  /** Rings on water where something moved. */
  let ring = 0
  const ripple = (x: number, z: number, strength: number) => { U.uRings.value[ring].set(x, z, U.uTime.value, strength); ring = (ring + 1) % 8 }
  return { tread, update, ripple, snow }
}
