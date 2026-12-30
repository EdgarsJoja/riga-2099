// The survival rules: needs, items, loot, fire. Plain numbers only, no drawing and no imports,
// so they can be simulated quickly (npm run simulate) and moved to another engine.
// Time is in game hours. Needs run from 0 (bad) to 100 (good).

export type ItemId = 'tin' | 'jar' | 'wood' | 'tinder' | 'match' | 'battery' | 'coat' | 'blanket'
export const ITEMS: Record<ItemId, { name: string; kg: number; use?: string }> = {
  tin: { name: 'Tinned food', kg: 0.5, use: 'Eat' }, jar: { name: 'Old preserves', kg: 0.6, use: 'Eat' },
  wood: { name: 'Firewood', kg: 1.2 }, tinder: { name: 'Paper and rags', kg: 0.1 }, match: { name: 'Match', kg: 0 },
  battery: { name: 'Battery', kg: 0.1, use: 'Load' }, coat: { name: 'Warm coat', kg: 2, use: 'Wear' }, blanket: { name: 'Blanket', kg: 1.2, use: 'Wrap up' },
}
export const CARRY = 18, FIRE_COST = { wood: 2, tinder: 1, match: 1 } as const, WOOD_HOURS = 0.8, FIRE_MAX = 9

export type State = {
  health: number; warmth: number; food: number; rest: number; wet: number; torch: number
  hours: number; coat: boolean; blanket: boolean; bag: Partial<Record<ItemId, number>>; cause: '' | 'cold' | 'hunger' | 'exhaustion'
}
export const newState = (): State => ({ health: 100, warmth: 80, food: 65, rest: 75, wet: 0, torch: 60, hours: 0, coat: false, blanket: false, bag: { match: 3, tinder: 1 }, cause: '' })

/** What surrounds the player. fire: 0 to 1, how much of a fire's heat reaches them. */
export type Around = { temperature: number; hour: number; wind: number; falling: number; asSnow: number; indoors: boolean; depth: number; fire: number; effort: number; asleep: boolean; bed: boolean; torchOn: boolean }

const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v))
/** Air temperature through the day: coldest before dawn, warmest mid-afternoon. */
export const airAt = (temperature: number, hour: number) => temperature + 3.5 * Math.cos(((hour - 15) * Math.PI) / 12) - 1.5

/** How warm it feels, in degrees. Around 12 the body holds its warmth. */
export function feels(s: State, a: Around) {
  let t = airAt(a.temperature, a.hour) - s.wet * 9 + a.effort * 6 + a.fire * 32
  t += a.indoors ? 3 : -a.wind * 7
  if (s.coat) t += 5
  if (s.blanket) t += a.asleep ? 5 : 2
  if (a.asleep) t -= a.bed ? 1 : 4
  return t
}

export function live(s: State, a: Around, h: number) {
  if (s.cause) return
  s.hours += h
  const dry = 0.1 + a.fire * 1.6
  const soak = a.depth > 0.35 ? 8 : a.indoors ? 0 : a.falling * (1 - 0.7 * a.asSnow) * 1.4
  s.wet = clamp(s.wet + (soak > dry ? soak : -dry) * h, 0, 1)
  s.warmth = clamp(s.warmth + clamp((feels(s, a) - 12) * 1.6, -60, 45) * h)
  s.food = clamp(s.food - (a.asleep ? 1.4 : 2.4 + a.effort * 2 + (s.warmth < 30 ? 1 : 0)) * h)
  s.rest = clamp(s.rest + (a.asleep ? (a.bed ? 12 : 9) : -(3.2 + a.effort * 2.5)) * h)
  if (a.torchOn) s.torch = clamp(s.torch - 16 * h)
  const cold = s.warmth <= 0 ? 28 : 0, hunger = s.food <= 0 ? 3 : 0, tired = s.rest <= 0 ? 4 : 0, loss = cold + hunger + tired
  s.health = clamp(s.health + (loss ? -loss : s.food > 25 && s.warmth > 35 ? 3 : 0) * h)
  if (s.health <= 0) s.cause = cold ? 'cold' : hunger ? 'hunger' : 'exhaustion'
}
/** Weakness slows the player down. */
export const pace = (s: State) => (s.warmth < 20 ? 0.75 : 1) * (s.food < 15 ? 0.8 : 1) * (s.rest < 12 ? 0.75 : 1) * (weight(s) > CARRY * 0.8 ? 0.85 : 1)

export const count = (s: State, i: ItemId) => s.bag[i] ?? 0
export const weight = (s: State) => (Object.keys(s.bag) as ItemId[]).reduce((n, i) => n + count(s, i) * ITEMS[i].kg, 0)
/** Take as many as can be carried. Returns how many were taken. */
export function take(s: State, i: ItemId, n: number) { const room = ITEMS[i].kg ? Math.floor((CARRY - weight(s)) / ITEMS[i].kg + 1e-6) : n, k = Math.max(0, Math.min(n, room)); if (k) s.bag[i] = count(s, i) + k; return k }
export function drop(s: State, i: ItemId, n = 1) { const k = count(s, i) - n; if (k > 0) s.bag[i] = k; else delete s.bag[i] }

export function use(s: State, i: ItemId): string {
  if (!count(s, i)) return ''
  if (i === 'tin') { s.food = clamp(s.food + 24); drop(s, i); return 'You eat cold food from the tin.' }
  if (i === 'jar') { s.food = clamp(s.food + 14); drop(s, i); return 'Sour, but you keep it down.' }
  if (i === 'battery') { if (s.torch > 80) return 'The flashlight does not need it yet.'; s.torch = clamp(s.torch + 60); drop(s, i); return 'The flashlight is brighter again.' }
  if (i === 'coat') { if (s.coat) return 'You already wear one.'; s.coat = true; drop(s, i); return 'You put on the coat.' }
  if (i === 'blanket') { if (s.blanket) return 'You already have one around you.'; s.blanket = true; drop(s, i); return 'You wrap the blanket around you.' }
  return ''
}

export const canLight = (s: State) => (Object.keys(FIRE_COST) as (keyof typeof FIRE_COST)[]).every((i) => count(s, i) >= FIRE_COST[i])
/** Try to light a fire. Rain and wind can put the match out. Only then is the match lost alone. */
export function light(s: State, a: Around, luck: number) {
  drop(s, 'match')
  if (!a.indoors && luck < Math.min(0.85, a.falling * 1.1 + a.wind * 0.3)) return false
  drop(s, 'wood', FIRE_COST.wood); drop(s, 'tinder'); return true
}
export const burn = (fuel: number, h: number, falling: number, stove: boolean) => Math.max(0, fuel - h * (stove ? 0.55 : 1 + falling))

/** Chance of each thing, and how many at most. Keys are furniture kinds. */
type Loot = [ItemId, number, number?][]
export const LOOT: Record<string, Loot> = {
  wardrobe: [['coat', 0.16], ['blanket', 0.16], ['tinder', 0.5, 2]], nightstand: [['match', 0.22, 3], ['battery', 0.14], ['tinder', 0.25]], bed: [['blanket', 0.2]], sofa: [['tinder', 0.3], ['match', 0.05, 2]],
  shelf: [['tinder', 0.6, 3], ['match', 0.06, 3], ['jar', 0.03]], cabinet: [['tinder', 0.4, 2], ['battery', 0.1], ['match', 0.08, 3]], desk: [['tinder', 0.5, 2], ['battery', 0.1]],
  counter: [['tin', 0.26, 2], ['jar', 0.18], ['match', 0.14, 4]], cooker: [['match', 0.2, 4]], fridge: [['jar', 0.12]],
  gondola: [['tin', 0.06], ['battery', 0.04], ['tinder', 0.15]], till: [['jar', 0.1], ['tin', 0.08], ['match', 0.15, 4], ['battery', 0.08]], rack: [['tin', 0.05, 2], ['blanket', 0.05], ['wood', 0.25, 2], ['tinder', 0.2]],
  bench: [['battery', 0.1], ['match', 0.08, 3], ['wood', 0.2, 2]], crate: [['tin', 0.08, 2], ['tinder', 0.3], ['blanket', 0.04]], altar: [['match', 0.5, 5]],
}
export function lootOf(kind: string, r: () => number) { const out: [ItemId, number][] = []; for (const [i, p, most = 1] of Object.hasOwn(LOOT, kind) ? LOOT[kind] : []) if (r() < p) out.push([i, 1 + Math.floor(r() * most)]); return out }
/** Firewood from breaking up wooden furniture. */
export const WOODEN: Record<string, number> = { table: 3, wardrobe: 4, shelf: 3, desk: 3, nightstand: 1, crate: 2, pew: 4, bench: 3, seat: 2, meeting: 5, cafe: 2, planter: 3 }
