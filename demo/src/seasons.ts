// Seasons for Riga: what the weather can be, and what plants look like on a given day.
// Plain numbers only, so the tables can be reused in another engine.

export type Weather = { temperature: number; rain: number; cloud: number; storm: number; fog: number; wind: number; snow: number; chance: number }
export type Season = 'Winter' | 'Spring' | 'Summer' | 'Autumn'
const w = (temperature: number, rain: number, cloud: number, storm: number, fog: number, wind: number, snow: number, chance: number): Weather => ({ temperature, rain, cloud, storm, fog, wind, snow, chance })

/** "rain" is precipitation of any kind: temperature decides whether it falls as rain, sleet or snow. */
export const SEASONS: Record<Season, { day: number; weather: Record<string, Weather> }> = {
  Winter: { day: 20, weather: {
    //                    temp rain cloud storm fog  wind snow chance
    'Snowfall':         w(-4, 0.45, 0.9,  0,   0.25, 0.25, 0.85, 4),
    'Clear frost':      w(-13, 0,   0.05, 0,   0.1,  0.1,  0.9,  2),
    'Overcast':         w(-3, 0,    0.85, 0,   0.15, 0.3,  0.75, 3),
    'Blizzard':         w(-9, 1,    1,    0,   0.6,  1,    1,    1),
    'Freezing fog':     w(-7, 0,    0.7,  0,   0.9,  0.05, 0.8,  1),
    'Thaw and sleet':   w(1.2, 0.45, 0.95, 0,  0.35, 0.5,  0.4,  2),
  } },
  Spring: { day: 122, weather: {
    'Showers':          w(9, 0.35,  0.55, 0,   0.15, 0.5,  0,    4),
    'Clear':            w(14, 0,    0.1,  0,   0.08, 0.3,  0,    3),
    'Morning mist':     w(5, 0,     0.35, 0,   0.65, 0.1,  0,    2),
    'Late snow':        w(0.3, 0.4, 0.85, 0,   0.2,  0.4,  0.35, 1),
    'Thunder shower':   w(16, 0.65, 0.8,  0.4, 0.15, 0.6,  0,    1),
  } },
  Summer: { day: 200, weather: {
    'Thundery rain':    w(17, 0.35, 0.6,  0.3, 0.3,  0.5,  0,    3),
    'Clear':            w(24, 0,    0.05, 0,   0.05, 0.2,  0,    4),
    'Overcast':         w(18, 0,    0.8,  0,   0.1,  0.35, 0,    2),
    'Thunderstorm':     w(21, 0.95, 1,    1,   0.15, 0.85, 0,    1),
    'River mist':       w(14, 0,    0.2,  0,   0.6,  0.05, 0,    1),
  } },
  Autumn: { day: 286, weather: {
    'Drizzle':          w(8, 0.2,   0.9,  0,   0.35, 0.3,  0,    4),
    'Clear':            w(10, 0,    0.1,  0,   0.1,  0.3,  0,    2),
    'Heavy rain':       w(7, 0.85,  1,    0,   0.25, 0.6,  0,    2),
    'Gale':             w(6, 0.5,   0.9,  0.1, 0.1,  1,    0,    2),
    'Dense fog':        w(5, 0,     0.7,  0,   0.95, 0.05, 0,    2),
    'First frost':      w(-2, 0,    0.15, 0,   0.3,  0.1,  0.12, 1),
  } },
}
export const SEASON_NAMES = Object.keys(SEASONS) as Season[]
export const FADED = ['temperature', 'rain', 'cloud', 'storm', 'fog', 'wind', 'snow'] as const

export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
export const seasonOf = (day: number): Season => (day < 60 || day >= 335 ? 'Winter' : day < 152 ? 'Spring' : day < 244 ? 'Summer' : 'Autumn')

/** Approximate plant calendar: buds in late April, colour from mid September, bare by early November. */
export const plantsOn = (day: number) => ({
  leaves: smooth(106, 140, day) * (1 - smooth(280, 312, day)),
  fresh: smooth(104, 118, day) * (1 - smooth(135, 165, day)),
  autumn: smooth(250, 286, day),
  grass: smooth(84, 122, day) * (1 - smooth(272, 325, day)),
  litter: day > 200 ? smooth(272, 304, day) : 0.7 * (1 - smooth(70, 135, day)),
})
/** Share of precipitation that falls as snow. */
export const snowShare = (temperature: number) => 1 - smooth(-0.5, 2, temperature)
export const iceFor = (temperature: number) => 1 - smooth(-7, -1.5, temperature)

export function pickWeather(season: Season, not: string) {
  const list = Object.entries(SEASONS[season].weather).filter(([n]) => n !== not)
  let r = Math.random() * list.reduce((s, [, v]) => s + v.chance, 0)
  for (const [n, v] of list) if ((r -= v.chance) <= 0) return n
  return list[0][0]
}
