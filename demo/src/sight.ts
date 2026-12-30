// What the player can see indoors. Walls block the view, open doors do not.
// Two small textures go to the shaders: the distance to the nearest wall in every direction,
// and which spots have been seen before.
import * as THREE from 'three'
import { settings } from './settings'
import { U } from './glsl'
import type { City } from './map'

const RAYS = 1024, RANGE = 34, CELL = 0.5, VIEW = 192

export function createSight(city: City) {
  const far = new Float32Array(RAYS), rays = new THREE.DataTexture(far, RAYS, 1, THREE.RedFormat, THREE.FloatType)
  const W = Math.ceil((city.hx * 2) / CELL), H = Math.ceil((city.hz * 2) / CELL), seen = new Uint8Array(W * H), part = new Uint8Array(VIEW * VIEW), known = new THREE.DataTexture(part, VIEW, VIEW, THREE.RedFormat)
  known.magFilter = known.minFilter = THREE.LinearFilter; known.unpackAlignment = 1
  U.uRays.value = rays; U.uKnown.value = known
  let wait = 0, lx = NaN, lz = NaN, walls = -1, dirty = false
  const trace = (px: number, pz: number) => {
    far.fill(RANGE)
    city.wallsNear(px, pz, RANGE, (a, b) => {
      const ax = a[0] - px, az = a[1] - pz, bx = b[0] - px, bz = b[1] - pz, ex = bx - ax, ez = bz - az, cross = ax * ez - az * ex
      if (Math.abs(cross) < 1e-6) return
      const t0 = Math.atan2(az, ax); let span = Math.atan2(bz, bx) - t0; if (span > Math.PI) span -= 2 * Math.PI; if (span < -Math.PI) span += 2 * Math.PI
      const lo = Math.min(t0, t0 + span), hi = Math.max(t0, t0 + span), k = RAYS / (2 * Math.PI)
      for (let i = Math.ceil(lo * k - 0.5); i <= Math.floor(hi * k + 0.5); i++) {
        const an = Math.max(lo, Math.min(hi, i / k)), den = Math.cos(an) * ez - Math.sin(an) * ex; if (Math.abs(den) < 1e-9) continue
        const d = cross / den, j = ((i % RAYS) + RAYS) % RAYS; if (d > 0 && d < far[j]) far[j] = d
      }
    })
    rays.needsUpdate = true
  }
  const update = (px: number, pz: number, dt: number) => {
    U.uHide.value = settings.hideRooms ? 1 : 0
    if (!settings.hideRooms) return
    if (!(Math.hypot(px - lx, pz - lz) < 0.01 && walls === city.walls)) { trace(px, pz); lx = px; lz = pz; walls = city.walls; dirty = true }
    if ((wait -= dt) > 0 || !dirty) return
    dirty = false
    wait = 0.1
    const ci = Math.floor((px + city.hx) / CELL), cj = Math.floor((pz + city.hz) / CELL), n = Math.ceil(RANGE / CELL)
    for (let j = Math.max(0, cj - n); j < Math.min(H, cj + n); j++) for (let i = Math.max(0, ci - n); i < Math.min(W, ci + n); i++) {
      if (seen[j * W + i]) continue
      const x = (i + 0.5) * CELL - city.hx - px, z = (j + 0.5) * CELL - city.hz - pz, d = Math.hypot(x, z), a = Math.round((Math.atan2(z, x) * RAYS) / (2 * Math.PI))
      if (d < far[((a % RAYS) + RAYS) % RAYS] - 0.05) seen[j * W + i] = 255
    }
    const oi = ci - VIEW / 2, oj = cj - VIEW / 2
    for (let j = 0; j < VIEW; j++) for (let i = 0; i < VIEW; i++) { const a = i + oi, b = j + oj; part[j * VIEW + i] = a < 0 || b < 0 || a >= W || b >= H ? 0 : seen[b * W + a] }
    U.uKnownAt.value.set(oi * CELL - city.hx, oj * CELL - city.hz, 1 / (VIEW * CELL)); known.needsUpdate = true
  }
  /** Is there a straight line from the player to a point, without walls? */
  const clear = (x: number, z: number) => { if (!settings.hideRooms) return true; const dx = x - lx, dz = z - lz, i = Math.round((Math.atan2(dz, dx) * RAYS) / (2 * Math.PI)); return Math.hypot(dx, dz) < far[(i + RAYS) % RAYS] + 0.15 }
  /** Metres to the first wall in the direction of a figure's turn. */
  const ahead = (turn: number) => settings.hideRooms ? far[((Math.round((-turn * RAYS) / (2 * Math.PI)) % RAYS) + RAYS) % RAYS] : RANGE
  return { update, far, clear, ahead }
}
