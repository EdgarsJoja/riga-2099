// The shared state of a run: what has been searched, broken, lit and dropped, plus time and weather.
// Solo play runs it in the browser. In co-op the server runs it and every player keeps a copy.
// Plain data, no drawing, no network.
import { burn, FIRE_COST, FIRE_MAX, ITEMS, lootOf, WOOD_HOURS, WOODEN, type ItemId } from './survive.ts'
import { FADED, pickWeather, SEASONS, seasonOf, snowShare, type Season } from './seasons.ts'

export type Stack = [ItemId, number][]
export type Blaze = { id: number; x: number; z: number; fuel: number; stove: boolean; inside: boolean; first?: boolean } // first: a campfire from areas.json, placed by number
export type Pile = { id: number; x: number; z: number; items: Stack }
/** Furniture and trees are named by their position in centimetres, which is the same on every computer. */
export type Req =
  | { do: 'open'; key: string; kind: string } | { do: 'put'; key: string; left: Stack } | { do: 'smash'; key: string; kind: string } | { do: 'tree'; key: string }
  | { do: 'light'; x: number; z: number; stove: boolean; inside: boolean } | { do: 'relight'; id: number } | { do: 'feed'; id: number } | { do: 'drop'; x: number; z: number; items: Stack } | { do: 'grab'; id: number }
export type Ev = { ev: 'stock'; key: string; left: Stack } | { ev: 'gone'; key: string } | { ev: 'picked'; key: string } | { ev: 'fire'; fire: Blaze } | { ev: 'pile'; pile: Pile }
export type Reply = { ok: boolean; items?: Stack }
export type Snapshot = { seed: number; stock: [string, Stack][]; gone: string[]; picked: string[]; fires: Blaze[]; piles: Pile[] }

export const keyOf = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`
const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const KEY = /^-?\d{1,6},-?\d{1,6}$/, near = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) < 5000
const tidy = (l: unknown): Stack => (Array.isArray(l) ? l.slice(0, 12) : []).filter((e) => Array.isArray(e) && Object.hasOwn(ITEMS, e[0]) && Number.isInteger(e[1]) && e[1] > 0 && e[1] < 1000).map((e) => [e[0], e[1]])
export const merge = (a: Stack, b: Stack): Stack => { const m = new Map<ItemId, number>(a); for (const [i, n] of b) m.set(i, (m.get(i) ?? 0) + n); return [...m] }

export class World {
  stock = new Map<string, Stack>(); gone = new Set<string>(); picked = new Set<string>(); fires = new Map<number, Blaze>(); piles = new Map<number, Pile>()
  private next = 100
  seed: number
  constructor(seed: number, campfires: number) { this.seed = seed; for (let i = 0; i < campfires; i++) this.fires.set(i, { id: i, x: 0, z: 0, fuel: i ? 0 : 1.5, stove: false, inside: false, first: true }) }

  /** What is in a piece of furniture, whether or not somebody opened it. */
  peek(key: string, kind: string): Stack { const [x, z] = key.split(',').map(Number); return this.stock.get(key) ?? lootOf(kind, random(this.seed + x * 7919 + z)) }

  /** Carry out one request. Requests come one at a time, so two players can never take the same thing. */
  act(q: Req): { reply: Reply; events: Ev[] } {
    const no = { reply: { ok: false }, events: [] as Ev[] }, done = (events: Ev[], items?: Stack) => { events.forEach((e) => this.absorb(e)); return { reply: { ok: true, items }, events } }
    if (['open', 'put', 'smash', 'tree'].includes(q.do) && !(typeof (q as { key?: unknown }).key === 'string' && KEY.test((q as { key: string }).key))) return no
    switch (q.do) {
      case 'open': { if (this.gone.has(q.key)) return no; const items = this.peek(q.key, q.kind); return done([{ ev: 'stock', key: q.key, left: [] }], items) }
      case 'put': return this.gone.has(q.key) ? no : done([{ ev: 'stock', key: q.key, left: merge(this.stock.get(q.key) ?? [], tidy(q.left)) }])
      case 'smash': { if (this.gone.has(q.key) || !Object.hasOwn(WOODEN, q.kind)) return no; const items = merge(this.peek(q.key, q.kind), [['wood', WOODEN[q.kind]]]); return done([{ ev: 'stock', key: q.key, left: [] }, { ev: 'gone', key: q.key }], items) }
      case 'tree': return this.picked.has(q.key) ? no : done([{ ev: 'picked', key: q.key }], [['wood', Math.random() < 0.5 ? 2 : 1]])
      case 'light': {
        if (!near(q.x) || !near(q.z)) return no
        const same = [...this.fires.values()].find((f) => !f.first && Math.hypot(f.x - q.x, f.z - q.z) < 0.9)
        return same ? this.act({ do: 'relight', id: same.id }) : done([{ ev: 'fire', fire: { id: this.next++, x: q.x, z: q.z, fuel: FIRE_COST.wood * WOOD_HOURS, stove: !!q.stove, inside: !!q.inside } }])
      }
      case 'relight': { const f = this.fires.get(q.id); return f ? done([{ ev: 'fire', fire: { ...f, fuel: Math.min(FIRE_MAX, f.fuel + FIRE_COST.wood * WOOD_HOURS) } }]) : no }
      case 'feed': { const f = this.fires.get(q.id); return f && f.fuel > 0 && f.fuel < FIRE_MAX ? done([{ ev: 'fire', fire: { ...f, fuel: f.fuel + WOOD_HOURS } }]) : no }
      case 'drop': {
        const items = tidy(q.items); if (!items.length || !near(q.x) || !near(q.z)) return no
        const p = [...this.piles.values()].find((o) => Math.hypot(o.x - q.x, o.z - q.z) < 1.2); return done([{ ev: 'pile', pile: p ? { ...p, items: merge(p.items, items) } : { id: this.next++, x: q.x, z: q.z, items } }])
      }
      case 'grab': { const p = this.piles.get(q.id); return p ? done([{ ev: 'pile', pile: { ...p, items: [] } }], p.items) : no }
    }
    return no
  }
  absorb(e: Ev) {
    if (e.ev === 'stock') this.stock.set(e.key, e.left); else if (e.ev === 'gone') this.gone.add(e.key); else if (e.ev === 'picked') this.picked.add(e.key)
    else if (e.ev === 'fire') this.fires.set(e.fire.id, { ...e.fire }); else if (e.pile.items.length) this.piles.set(e.pile.id, e.pile); else this.piles.delete(e.pile.id)
  }
  tick(hours: number, falling: number) { for (const f of this.fires.values()) if (f.fuel > 0) f.fuel = burn(f.fuel, hours, f.inside ? 0 : falling, f.stove) }
  snapshot(): Snapshot { return { seed: this.seed, stock: [...this.stock], gone: [...this.gone], picked: [...this.picked], fires: [...this.fires.values()], piles: [...this.piles.values()] } }
  restore(s: Snapshot) { this.seed = s.seed; this.stock = new Map(s.stock); this.gone = new Set(s.gone); this.picked = new Set(s.picked); this.fires = new Map(s.fires.map((f) => [f.id, f])); this.piles = new Map(s.piles.map((p) => [p.id, p])) }
}

export type Sky = { hour: number; day: number; season: Season; weather: string } & Record<(typeof FADED)[number], number>
/** Time and weather on the server. */
export class Climate {
  now: Sky; private left = 90
  constructor() { this.now = { hour: 15, day: SEASONS.Spring.day, season: 'Spring', weather: 'Showers', ...pick(SEASONS.Spring.weather.Showers) } }
  tick(dt: number, hours: number) {
    const n = this.now; n.hour += hours; if (n.hour >= 24) { n.hour -= 24; n.day = (n.day % 365) + 1 }
    const season = seasonOf(n.day); if (season !== n.season) { n.season = season; n.weather = pickWeather(season, '') }
    if ((this.left -= dt) <= 0) { this.left = 70 + Math.random() * 110; n.weather = pickWeather(n.season, n.weather) }
    const goal = SEASONS[n.season].weather[n.weather], k = 1 - Math.exp(-dt * 0.16); for (const f of FADED) if (f !== 'snow') n[f] += (goal[f] - n[f]) * k
    n.snow = Math.max(0, Math.min(1, n.snow + dt * (n.rain * snowShare(n.temperature) * 0.014 - Math.max(0, n.temperature - 0.5) * 0.0025)))
  }
}
const pick = (w: Record<string, number>) => Object.fromEntries(FADED.map((k) => [k, w[k]])) as Record<(typeof FADED)[number], number>
