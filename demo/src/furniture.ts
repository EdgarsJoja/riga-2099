// Draws furniture from a few boxes each. At this resolution that is all a piece needs.
import * as THREE from 'three'
import type { Chunk } from './buildings'
import type { Item } from './furnish'

const C = (h: number) => new THREE.Color(h)
const WOOD = [0x6b4a2e, 0x553720, 0x7d5a38, 0x48311f].map(C), CLOTH = [0x5b6b52, 0x7a4038, 0x46586e, 0x8a7a56, 0x5d4a63].map(C), BOOKS = [0x7a3a30, 0x3d5a4a, 0x35486a, 0x9a8350, 0x5a3f2c, 0x8b8a7c].map(C), PAINT = [0x4d6650, 0x5a6670, 0x7a6a3c, 0x46606b].map(C)
const DARK = C(0x17181a), STEEL = C(0x7c8286), WHITE = C(0xc3c0b2), GREY = C(0x55585a), SHEET = C(0xb4ab95), LEAF = C(0x44602a), SOIL = C(0x33261b), GREEN = C(0x55786a), CARD = C(0x8a6b45), BRICK = C(0x6a4030), SCREEN = C(0x0c1013)

export function drawItem(ch: Chunk, it: Item, x: number, z: number, dx: number, dz: number, y: number, seed: number, r: () => number) {
  const data = [0, 0, seed, 8], pick = <T>(l: T[]) => l[(r() * l.length) | 0], W = it.w / 2, L = it.l / 2
  /** Box in the piece's own space: a along its width, b towards the room, half sizes, bottom, top. */
  const box = (a: number, b: number, ha: number, hb: number, y0: number, y1: number, c: THREE.Color, turn = 0) => {
    const px = x + dx * a - dz * b, pz = z + dz * a + dx * b, cs = Math.cos(turn), sn = Math.sin(turn)
    ch.block(px, pz, dx * cs - dz * sn, dz * cs + dx * sn, ha, hb, y + y0, y + y1, c, data)
  }
  const legs = (h: number, c: THREE.Color, a = W - 0.06, b = L - 0.06) => { for (const s of [-1, 1]) for (const t of [-1, 1]) box(s * a, t * b, 0.035, 0.035, -0.1, h, c) }
  const chair = (a: number, b: number, turn: number, c: THREE.Color) => { const k = turn + (r() - 0.5) * 0.9, bx = a + Math.sin(k) * 0.19, by = b - Math.cos(k) * 0.19; box(a, b, 0.2, 0.2, 0.38, 0.45, c, k); box(a, b, 0.05, 0.05, -0.1, 0.38, DARK, k); box(bx, by, 0.2, 0.03, 0.45, 0.9, c, k) }
  const wood = pick(WOOD), cloth = pick(CLOTH)
  switch (it.t) {
    case 'bed': box(0, 0, W, L, -0.1, 0.3, wood); box(0, -L + 0.04, W, 0.04, 0.3, 0.85, wood); box(0, 0.05, W - 0.05, L - 0.1, 0.3, 0.47, SHEET); box(0, 0.35, W - 0.03, L - 0.42, 0.45, 0.53, cloth); for (const s of [-1, 1]) box(s * W * 0.48, -L + 0.32, 0.27, 0.17, 0.47, 0.58, WHITE); break
    case 'wardrobe': box(0, 0, W, L, -0.1, 1.95, wood); box(0, L, 0.012, 0.012, 0.1, 1.85, DARK); if (r() < 0.45) box(W * 0.95, L + 0.33, 0.02, 0.33, 0.05, 1.85, wood); break
    case 'nightstand': box(0, 0, W, L, -0.1, 0.5, wood); box(0, 0, 0.06, 0.06, 0.5, 0.75, WHITE); break
    case 'shelf': { box(0, -L + 0.02, W, 0.02, -0.1, 1.9, wood); for (const s of [-1, 1]) box(s * (W - 0.02), 0, 0.025, L, -0.1, 1.9, wood); for (let i = 0; i < 5; i++) { const h = 0.12 + i * 0.44; box(0, 0, W, L, h, h + 0.035, wood); for (let a = -W + 0.08; a < W - 0.1; ) { const k = 0.05 + r() * 0.09; if (r() < 0.62) box(a + k / 2, -0.02, k / 2, L * 0.7, h + 0.03, h + 0.2 + r() * 0.12, pick(BOOKS)); a += k + 0.01 } } break }
    case 'sofa': box(0, 0.05, W, L - 0.05, 0.05, 0.42, cloth); box(0, -L + 0.12, W, 0.12, 0.42, 0.85, cloth); for (const s of [-1, 1]) box(s * (W - 0.1), 0.05, 0.1, L - 0.05, 0.42, 0.62, cloth); break
    case 'armchair': box(0, 0, W, L, 0.05, 0.42, cloth); box(0, -L + 0.1, W, 0.1, 0.42, 0.9, cloth); for (const s of [-1, 1]) box(s * (W - 0.08), 0.05, 0.08, L - 0.05, 0.42, 0.62, cloth); break
    case 'tv': box(0, 0, W, L, -0.1, 0.45, wood); box(0, -0.05, 0.48, 0.05, 0.5, 1.08, SCREEN, (r() - 0.5) * 0.3); break
    case 'table': box(0, 0, 0.6, 0.4, 0.7, 0.76, wood); for (const s of [-1, 1]) for (const t of [-1, 1]) box(s * 0.52, t * 0.32, 0.035, 0.035, -0.1, 0.7, wood); for (const [a, b, k] of [[0, 0.72, Math.PI], [0, -0.72, 0], [0.8, 0, Math.PI / 2], [-0.8, 0, -Math.PI / 2]]) if (r() < 0.75) chair(a, b, k, wood); if (r() < 0.6) box(r() * 0.4 - 0.2, 0, 0.06, 0.06, 0.76, 0.9, WHITE); break
    case 'rug': box(0, 0, W, L, -0.05, 0.03, cloth); box(0, 0, W - 0.18, L - 0.18, -0.05, 0.04, pick(CLOTH)); break
    case 'tilestove': { const c = r() < 0.5 ? GREEN : WHITE; box(0, 0, W, L, -0.1, 0.25, GREY); box(0, 0, W - 0.04, L - 0.04, 0.25, 2.1, c); box(0, 0, W + 0.03, L + 0.03, 2.1, 2.22, c); box(0, 0, W, L, 1.25, 1.31, c); box(0, L - 0.02, 0.16, 0.02, 0.4, 0.72, DARK); break }
    case 'counter': box(0, 0, W, L, -0.1, 0.84, WHITE); box(0, 0.01, W, L + 0.01, 0.84, 0.9, wood); box(W * 0.4, 0, 0.26, 0.19, 0.89, 0.91, STEEL); for (let a = -W + 0.55; a < W; a += 0.55) box(a, L, 0.01, 0.012, 0.05, 0.8, GREY); if (r() < 0.6) box(-W * 0.4, 0, 0.12, 0.1, 0.9, 1.1, pick(BOOKS)); break
    case 'fridge': box(0, 0, W, L, -0.1, 1.75, WHITE); box(0, L, W, 0.012, 1.15, 1.18, GREY); if (r() < 0.5) box(W * 0.95, L + 0.28, 0.03, 0.28, 0, 1.12, WHITE); break
    case 'cooker': box(0, 0, W, L, -0.1, 0.88, WHITE); box(0, 0, W - 0.04, L - 0.04, 0.88, 0.9, DARK); box(0, L, W * 0.75, 0.012, 0.25, 0.65, DARK); break
    case 'toilet': box(0, -L + 0.09, W, 0.09, 0.3, 0.8, WHITE); box(0, 0.08, W * 0.85, L * 0.7, -0.1, 0.4, WHITE); box(0, 0.12, W * 0.5, L * 0.42, 0.4, 0.41, GREY); break
    case 'bath': box(0, 0, W, L, -0.1, 0.52, WHITE); box(0, 0, W - 0.09, L - 0.09, 0.52, 0.53, GREY); break
    case 'sink': box(0, 0, 0.08, 0.08, -0.1, 0.7, WHITE); box(0, 0, W, L, 0.7, 0.86, WHITE); box(0, -L + 0.02, W * 0.8, 0.015, 1.2, 1.8, STEEL); break
    case 'desk': box(0, -0.3, W, 0.36, 0.7, 0.75, wood); for (const s of [-1, 1]) box(s * (W - 0.03), -0.3, 0.025, 0.34, -0.1, 0.7, wood); if (r() < 0.75) { box(0.1, -0.45, 0.25, 0.02, 0.86, 1.2, SCREEN, (r() - 0.5) * 0.5); box(0.1, -0.45, 0.04, 0.04, 0.75, 0.9, DARK) } if (r() < 0.6) box(-0.4, -0.25, 0.13, 0.1, 0.75, 0.79, WHITE, r()); if (r() < 0.8) chair(r() * 0.4 - 0.2, 0.36, Math.PI, DARK); break
    case 'cabinet': { const c = r() < 0.6 ? STEEL : wood; box(0, 0, W, L, -0.1, 1.45, c); for (const h of [0.35, 0.72, 1.09]) box(0, L, W - 0.03, 0.01, h, h + 0.02, DARK); break }
    case 'meeting': box(0, 0, W - 0.55, 0.55, 0.7, 0.76, wood); for (const s of [-1, 1]) box(s * (W - 1.1), 0, 0.06, 0.35, -0.1, 0.7, DARK); for (let a = -W + 1; a <= W - 0.9; a += 0.72) for (const t of [-1, 1]) if (r() < 0.8) chair(a, t * 0.86, t > 0 ? Math.PI : 0, DARK); break
    case 'server': box(0, 0, W - 0.02, L, -0.1, 2.0, DARK); for (let i = 0; i < 9; i++) box(0, L, W - 0.08, 0.015, 0.15 + i * 0.2, 0.28 + i * 0.2, r() < 0.7 ? GREY : STEEL); break
    case 'gondola': box(0, 0, W, 0.03, -0.1, 1.5, STEEL); for (const h of [0.12, 0.55, 0.98]) { box(0, 0, W, L, h, h + 0.04, STEEL); for (const t of [-1, 1]) for (let a = -W + 0.15; a < W - 0.1; a += 0.24) if (r() < 0.3) box(a, t * 0.25, 0.08, 0.1, h + 0.04, h + 0.16 + r() * 0.16, pick(BOOKS)) } break
    case 'till': box(0, 0, W, L, -0.1, 0.95, wood); box(0, 0, W + 0.03, L + 0.03, 0.95, 1.0, pick(WOOD)); box(W * 0.45, 0, 0.18, 0.18, 1.0, 1.24, DARK, 0.2); break
    case 'cafe': box(0, 0, 0.38, 0.38, 0.7, 0.75, wood); box(0, 0, 0.05, 0.05, -0.1, 0.7, DARK); box(0, 0, 0.22, 0.22, -0.1, 0.05, DARK); for (const [a, b, k] of [[0, 0.62, Math.PI], [0, -0.62, 0], [0.62, 0, Math.PI / 2], [-0.62, 0, -Math.PI / 2]]) if (r() < 0.6) chair(a, b, k, wood); break
    case 'rack': { const c = C(0x3f5a78), o = C(0xa85c28); for (const s of [-1, 1]) for (const t of [-1, 1]) box(s * (W - 0.05), t * (L - 0.05), 0.045, 0.045, -0.1, 2.5, c); for (const h of [0.12, 0.95, 1.78]) { box(0, 0, W, L, h, h + 0.07, o); for (let a = -W + 0.45; a < W - 0.2; a += 0.85) if (r() < 0.55) { const s = 0.26 + r() * 0.12; box(a, 0, s, s, h + 0.07, h + 0.3 + r() * 0.35, r() < 0.7 ? CARD : pick(PAINT), (r() - 0.5) * 0.4) } } break }
    case 'machine': { const c = pick(PAINT); box(0, 0, W, L * 0.75, -0.1, 0.7, c); box(-W * 0.55, 0, W * 0.4, L * 0.8, 0.7, 1.45, c); box(W * 0.25, 0, W * 0.6, 0.14, 0.7, 0.95, STEEL); box(W * 0.75, 0, 0.2, L * 0.55, 0.7, 1.2, c); box(-W * 0.55, L * 0.8, 0.2, 0.03, 0.95, 1.3, DARK); break }
    case 'bench': box(0, 0, W, L, 0.78, 0.87, wood); legs(0.78, STEEL); box(0, 0, W - 0.1, L - 0.08, 0.2, 0.24, wood); for (let i = 0; i < 4; i++) if (r() < 0.7) box((r() * 2 - 1) * (W - 0.2), (r() - 0.5) * 0.35, 0.06 + r() * 0.12, 0.06, 0.87, 0.95 + r() * 0.12, pick([STEEL, DARK, ...PAINT]), r() * 3); break
    case 'conveyor': box(0, 0, W, L * 0.7, 0.72, 0.8, DARK); for (const t of [-1, 1]) box(0, t * L * 0.75, W, 0.05, 0.66, 0.86, STEEL); for (let a = -W + 0.3; a < W; a += 1.1) box(a, 0, 0.05, L * 0.6, -0.1, 0.72, STEEL); for (let a = -W + 0.6; a < W - 0.3; a += 0.8) if (r() < 0.4) box(a, 0, 0.17, 0.17, 0.8, 1.05, CARD, r()); break
    case 'pew': box(0, 0.02, W, 0.2, 0.4, 0.46, wood); box(0, -0.2, W, 0.03, 0.1, 0.95, wood); for (const s of [-1, 1]) box(s * (W - 0.03), 0, 0.04, 0.26, -0.1, 0.9, wood); break
    case 'altar': box(0, 0, W + 0.2, L + 0.1, -0.1, 0.18, GREY); box(0, 0, W, L * 0.7, 0.18, 1.0, SHEET); box(0, -L * 0.6, 0.05, 0.04, 1, 2.3, wood); box(0, -L * 0.6, 0.35, 0.04, 1.8, 1.9, wood); for (const s of [-1, 1]) box(s * W * 0.7, 0, 0.04, 0.04, 1, 1.35, WHITE); break
    case 'planter': box(0, 0, W, L, 0.6, 0.78, wood); legs(0.6, wood); box(0, 0, W - 0.06, L - 0.06, 0.78, 0.8, SOIL); for (let i = 0; i < 22; i++) box((r() * 2 - 1) * (W - 0.15), (r() * 2 - 1) * (L - 0.12), 0.05 + r() * 0.1, 0.05 + r() * 0.08, 0.8, 0.95 + r() * 0.5, LEAF, r() * 3); break
    case 'barrel': { const c = pick([...PAINT, C(0x7a3a26)]); box(0, 0, 0.27, 0.18, -0.1, 0.88, c); box(0, 0, 0.18, 0.27, -0.1, 0.88, c); box(0, 0, 0.22, 0.22, -0.1, 0.9, c); break }
    case 'crate': { const t = r() * 3, c = r() < 0.6 ? pick(WOOD) : pick(PAINT); box(0, 0, 0.3, 0.3, -0.1, 0.56, c, t); if (r() < 0.3) box(0.05, 0, 0.22, 0.22, 0.56, 0.95, CARD, t + 0.4); break }
    case 'rubble': for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r() * 0.75, s = 0.07 + r() * 0.13; box(Math.cos(a) * d, Math.sin(a) * d, s * (1 + r()), s, -0.1, s * (1.6 - d), r() < 0.5 ? BRICK : GREY, a * 3) } break
    case 'seat': box(0, 0, W, L, 0.38, 0.45, wood); legs(0.38, DARK); break
  }
}
