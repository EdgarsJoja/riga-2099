// The "Drawn" art style: small pixel tiles, light in steps, and marks for the outlines around people.
// A tile is 32 x 32 pixels and covers 4 x 4 m. Red is the shade (0.5 = unchanged). Green says how rarely a
// brick, stone or tuft shows, so surfaces stay calm and the detail gathers in patches.
import * as THREE from 'three'
import { rng } from './map'
import { U } from './glsl'

const S = 32
export const TILE = { brick: 0, plaster: 1, roof: 2, planks: 3, cobble: 4, asphalt: 5, grass: 6, soil: 7, tar: 8, concrete: 9, boards: 10, slabs: 11, leaves: 12, stone: 13, chequer: 14 }

class Tile {
  px = new Uint8Array(S * S * 4)
  constructor(seed: number) { this.r = rng(seed); for (let i = 0; i < S * S; i++) this.px.set([128, 0, 0, 255], i * 4) }
  r: () => number
  put(x: number, y: number, shade: number, rare: number) { const i = ((((y % S) + S) % S) * S + (((x % S) + S) % S)) * 4; this.px[i] = Math.round(shade * 128); this.px[i + 1] = Math.round(rare * 255) }
  rect(x: number, y: number, w: number, h: number, shade: number, rare: number) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, shade, rare) }
  /** Small drawings. The first line is the top. "." is empty; the other signs are shades. */
  stamp(x: number, y: number, rows: string[], rare: number) { rows.forEach((row, j) => [...row].forEach((c, i) => { const s = SHADE[c]; if (s) this.put(x + i, y + rows.length - 1 - j, s, rare) })) }
  /** Rows of blocks with a joint below and to the right, a lit top edge and a few odd ones. */
  course(w: number, h: number, shift: number, joint: number, odd: number) {
    for (let row = 0; row < S / h; row++) for (let x = 0; x < S; x += w) {
      const k = this.r(), shade = k < odd ? 0.8 : k > 1 - odd ? 1.18 : 1, x0 = x + (row % 2) * shift, rare = 0.08 + this.r() * 0.9
      this.rect(x0, row * h, w, h, joint, rare); this.rect(x0, row * h + 1, w - 1, h - 1, shade, rare); this.rect(x0, row * h + h - 1, w - 1, 1, shade * 1.12, rare)
    }
  }
}
const SHADE: Record<string, number> = { a: 0.55, b: 0.72, c: 0.86, d: 1, e: 1.16, f: 1.36, g: 1.6 }
const TUFTS = [['f...e', '.e.e.', '.dcd.', '..b..'], ['.f..', '.e.f', 'ed.e', '.cb.'], ['f.f', 'e.e', 'dcd']], STONES = [['.ef.', 'edde', 'cbbc'], ['fe', 'cb'], ['.e.', 'edc', '.b.']]
const LEAVES = [['.ff..', 'feee.', 'eeddc', '.dccb', '..bb.'], ['..f..', '.fee.', 'feddc', '.dcb.'], ['ff.', 'eed', 'dcb', '.b.']], CRACK = [['b....', '.b...', '.bb..', '...b.', '...bb', '....b'], ['...b', '..b.', '.bb.', 'b...', 'b...'], ['bb...', '..b..', '..bbb']]

function draw(): Uint8Array<ArrayBuffer> {
  const make = (id: number, f: (t: Tile) => void) => { const t = new Tile(id * 71 + 5); f(t); return t.px }
  const scatter = (t: Tile, set: string[][], n: number, from = 0.05) => { for (let i = 0; i < n; i++) t.stamp((t.r() * S) | 0, (t.r() * S) | 0, set[(t.r() * set.length) | 0], from + t.r() * (0.95 - from)) }
  const tiles = [
    make(0, (t) => t.course(8, 4, 4, 0.66, 0.16)),
    make(1, (t) => { scatter(t, CRACK, 4, 0.4); scatter(t, [['ee', 'bc'], ['eee', 'cbb'], ['e', 'b']], 7, 0.3) }),
    make(2, (t) => { for (let row = 0; row < 8; row++) for (let i = 0; i < 8; i++) { const x = i * 4 + (row % 2) * 2, y = row * 4, k = t.r(), s = k < 0.14 ? 0.82 : k > 0.88 ? 1.16 : 1, rare = 0.05 + t.r() * 0.8; t.rect(x, y, 4, 4, s, rare); t.rect(x, y, 4, 1, 0.66, rare); t.rect(x, y + 1, 1, 2, 0.8, rare); t.rect(x + 1, y + 1, 3, 1, s * 1.12, rare) } }),
    make(3, (t) => { for (let y = 0; y < S; y += 4) { const s = 0.94 + t.r() * 0.12; t.rect(0, y, S, 4, s, 0); t.rect(0, y, S, 1, 0.7, 0.02); t.rect(0, y + 3, S, 1, 1.12, 0.3 + t.r() * 0.5); const j = (t.r() * S) | 0; t.rect(j, y, 1, 4, 0.7, 0.3); t.rect(j + 2, y + 1, 5 + ((t.r() * 6) | 0), 2, 0.86, 0.4 + t.r() * 0.5) } }),
    make(4, (t) => { for (let row = 0; row < 8; row++) for (let i = 0; i < 6; i++) { const w = i < 2 ? 6 : 5, x = (i < 2 ? i * 6 : 12 + (i - 2) * 5) + (row % 2) * 3, y = row * 4, k = t.r(), s = k < 0.2 ? 0.86 : k > 0.86 ? 1.07 : 1, rare = 0.05 + t.r() * 0.92; t.rect(x, y, w, 4, 0.68, rare); t.rect(x, y + 1, w - 1, 3, s, rare); t.put(x, y + 3, 0.72, rare); t.put(x + w - 2, y + 1, 0.76, rare); t.rect(x + 1, y + 3, w - 3, 1, s * 1.07, rare) } }),
    make(5, (t) => { scatter(t, CRACK, 7, 0.2); scatter(t, STONES, 3, 0.6) }),
    make(6, (t) => scatter(t, TUFTS, 26)),
    make(7, (t) => { scatter(t, STONES, 9); scatter(t, [['c....', '.ccc.', '....c'], ['..c', 'cc.']], 5) }),
    make(8, (t) => { for (let x = 0; x < S; x += 8) { t.rect(x, 0, 1, S, 0.74, 0.02); t.rect(x + 1, 0, 1, S, 1.12, 0.35) } scatter(t, [['ddddd', 'cdddd', 'ccccc'], ['eeee', 'dddd', 'cccc']], 5, 0.3) }),
    make(9, (t) => { t.rect(0, 0, S, 1, 0.72, 0.02); t.rect(0, 0, 1, S, 0.72, 0.02); t.rect(0, 1, S, 1, 1.1, 0.3); scatter(t, CRACK, 2, 0.4); scatter(t, [['c.', 'c.', 'cc', '.c', '.c']], 4, 0.4) }),
    make(10, (t) => { for (let x = 0; x < S; x += 4) { const s = [0.86, 1, 1, 1.12][(t.r() * 4) | 0]; t.rect(x, 0, 4, S, s, 0.02); t.rect(x, 0, 1, S, 0.66, 0.01); const j = (t.r() * S) | 0; t.rect(x, j, 4, 1, 0.66, 0.1); t.rect(x + 2, j + 5, 1, 7, s * 0.86, 0.4) } }),
    make(11, (t) => t.course(8, 8, 4, 0.7, 0.2)),
    make(12, (t) => { for (let i = 0; i < 90; i++) t.stamp((t.r() * S) | 0, (t.r() * S) | 0, LEAVES[(t.r() * 3) | 0], 0.05 + t.r() * 0.9) }),
    make(13, (t) => t.course(16, 8, 8, 0.7, 0.2)),
    make(14, (t) => { for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const s = (i + j) % 2 ? 1.25 : 0.66; t.rect(i * 4, j * 4, 4, 4, s, 0); if (t.r() < 0.12) t.stamp(i * 4, j * 4, ['c..', '.b.', '..b'], 0) } }),
  ]
  const all = new Uint8Array(S * S * 4 * tiles.length); tiles.forEach((t, i) => all.set(t, i * S * S * 4)); return all
}

/** Call before any material is made: light is stepped in the last shader part, which all built-in materials share. */
export function setupArt() {
  const data = draw(), t = new THREE.DataArrayTexture(data, S, S, data.length / (S * S * 4))
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.generateMipmaps = true; t.needsUpdate = true
  U.uTiles.value = t
  THREE.ShaderChunk.common += '\n#ifndef ART_U\n#define ART_U\nuniform float uArt; uniform vec2 uSnap;\n#endif\n'
  THREE.ShaderChunk.opaque_fragment = /* glsl */ `
if(uArt>.5){ // how much light falls here, in steps; dots only mark the borders between steps
  const vec3 LW=vec3(.3,.55,.15); ivec2 bi=ivec2(mod(gl_FragCoord.xy+uSnap,4.)); int bm[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float bd=(float(bm[bi.y*4+bi.x])+.5)/16.-.5;
  float li=dot(outgoingLight,LW)/max(dot(diffuseColor.rgb,LW),.012), ex=log2(li+.015)*1.7, lt=max(exp2(floor(ex+.5+bd*clamp(fwidth(ex)*7.-.02,0.,.4))/1.7)-.015,0.);
  outgoingLight*=mix(1.,lt/max(li,1e-4),.92); outgoingLight*=mix(vec3(.93,.985,1.09),vec3(1.07,1.,.9),smoothstep(-2.6,1.6,ex)); }
` + THREE.ShaderChunk.opaque_fragment + '\n#ifdef FIGURE\nif(uArt>.5) gl_FragColor.a=.25;\n#endif\n'
  THREE.Material.prototype.onBeforeCompile = function (s) { s.uniforms.uArt = U.uArt; s.uniforms.uSnap = U.uSnap }
}
/** See-through things must not disturb the marks that figures leave in the alpha channel. */
export function overlay<T extends THREE.Material>(m: T): T { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m }
/** Ten drawings per second for figures, flames and plants. The camera stays smooth. */
export const beat = (t: number) => (U.uArt.value > 0.5 ? Math.floor(t * 10) / 10 : t)
