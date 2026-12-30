// Plays whole nights with the survival rules only, to check the balance. Run: npm run simulate
import { live, newState, feels, burn, WOOD_HOURS } from '../src/survive.ts'
const NIGHT = { showers: [9, 0.35, 0.5], clear: [14, 0, 0.3], 'first frost': [-2, 0, 0.1], 'gale': [6, 0.5, 1], 'hard winter': [-13, 0, 0.1] }
const PLANS = {
  'stay outdoors': { indoors: false }, 'walk around all night': { indoors: false, effort: 0.45, awake: true }, 'indoors, no fire': { indoors: true }, 'indoors, coat and blanket': { indoors: true, warm: true, bed: true },
  'indoors, fire with 4 wood': { indoors: true, wood: 4 }, 'indoors, fire with 8 wood': { indoors: true, wood: 8 }, 'stove with 6 wood, blanket': { indoors: true, wood: 6, stove: true, blanket: true, bed: true }, 'outdoor fire with 10 wood': { indoors: false, wood: 10 },
}
for (const [w, [temperature, falling, wind]] of Object.entries(NIGHT)) {
  console.log(`\n${w}: ${temperature} °C`)
  for (const [name, p] of Object.entries(PLANS)) {
    const s = newState(); s.wet = falling ? 0.5 : 0; s.rest = 50; s.coat = !!p.warm; s.blanket = !!(p.warm || p.blanket); let fuel = (p.wood ?? 0) * WOOD_HOURS, low = 100, hour = 20
    for (let t = 0; t < 11 && !s.cause; t += 0.02) { hour = (20 + t) % 24; fuel = burn(fuel, 0.02, p.indoors ? 0 : falling, !!p.stove); live(s, { temperature, hour, wind, falling, asSnow: temperature < 0 ? 1 : 0, indoors: p.indoors, depth: 0, fire: fuel > 0 ? 0.85 * Math.min(1, 0.4 + fuel) : 0, effort: p.effort ?? 0, asleep: !p.awake && t > 2, bed: !!p.bed, torchOn: false }, 0.02); low = Math.min(low, s.warmth) }
    console.log(`  ${name.padEnd(28)} ${s.cause ? `DEAD of ${s.cause} after ${s.hours.toFixed(1)} h` : `alive, health ${s.health.toFixed(0)}, lowest warmth ${low.toFixed(0)}, food ${s.food.toFixed(0)}`}`)
  }
}
