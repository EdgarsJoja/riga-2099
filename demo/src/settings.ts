// Every look-and-feel value lives here, so the exported JSON can be reused in another engine.
import GUI from 'lil-gui'
import { PALETTES } from './palettes'
import { AREAS, areaId, goTo } from './area'
import { FADED, pickWeather, SEASON_NAMES, SEASONS, seasonOf, snowShare, type Season } from './seasons'

export const DEFAULTS = {
  hour: 21.6, day: 200, timeSpeed: 0.02,
  season: 'Summer' as Season, weather: 'Thundery rain', changing: false,
  style: 'Drawn', pixelSize: 3, viewHeight: 32, pitch: 42, palette: 'Dusk', dither: 0.35, outline: 0.45, exposure: 1.15, nightDark: 1, nightGlow: 0.5,
  temperature: 17, rain: 0.35, cloud: 0.6, storm: 0.3, fog: 0.3, wind: 0.5, snow: 0, flash: 0.8,
  overgrowth: 0.65, decay: 0.5, waterLevel: 0.9,
  cutaway: 9, hideRooms: true, volume: 0.5,
}
export type Settings = typeof DEFAULTS
const KEY = 'riga2099.look'

function load(): Settings {
  const s: Record<string, number | string | boolean> = { ...DEFAULTS }
  try { Object.assign(s, JSON.parse(localStorage.getItem(KEY) || '{}')) } catch { /* damaged save: use defaults */ }
  // Values can also be given in the address, for example ?season=Winter&weather=Blizzard&hour=12
  const q = new URLSearchParams(location.search), season = q.get('season'), day = Number(q.get('day'))
  if (q.has('day')) s.season = seasonOf(day)
  if (season && season in SEASONS) { s.season = season; s.day = SEASONS[season as Season].day }
  const list = SEASONS[s.season as Season]?.weather ?? SEASONS.Summer.weather, name = q.get('weather')
  if (season || name || q.has('day')) { s.weather = name && name in list ? name : Object.keys(list)[0]; for (const k of FADED) s[k] = list[s.weather][k] }
  for (const [k, v] of q) if (k in DEFAULTS && k !== 'season' && k !== 'weather') s[k] = typeof s[k] === 'number' ? Number(v) : typeof s[k] === 'boolean' ? v === 'true' || v === '1' : v
  if (s.style !== 'Speckled') s.style = 'Drawn'
  if (!(String(s.palette) in PALETTES)) s.palette = DEFAULTS.palette
  if (!(String(s.season) in SEASONS)) s.season = DEFAULTS.season
  if (!(String(s.weather) in SEASONS[s.season as Season].weather)) s.weather = Object.keys(SEASONS[s.season as Season].weather)[0]
  return s as Settings
}
export const settings = load()
/** While a survival run is on, nothing is saved, so the run does not change the look settings. */
export const run = { on: false }
const save = () => { if (run.on) return; try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* storage blocked: settings last for this visit */ } }

// Weather changes fade in. Moving a slider by hand takes that value out of the fade.
const fade = new Map<string, number>()
let fadeRate = 1, nextChange = 90, refreshWeather = () => {}

export function setWeather(name: string, seconds: number, keepSnow = false) {
  const target = SEASONS[settings.season].weather[name]; if (!target) return
  settings.weather = name; fade.clear(); fadeRate = 4 / seconds
  for (const k of FADED) if (!(k === 'snow' && keepSnow)) fade.set(k, target[k])
  refreshWeather()
}
export function setSeason(season: Season) { settings.season = season; settings.day = SEASONS[season].day; setWeather(Object.keys(SEASONS[season].weather)[0], 3) }

export function updateWeather(dt: number) {
  if (fade.size) {
    for (const [k, v] of fade) { const now = settings[k as (typeof FADED)[number]], n = now + (v - now) * (1 - Math.exp(-dt * fadeRate)); const done = Math.abs(v - n) < 0.004; settings[k as (typeof FADED)[number]] = done ? v : n; if (done) fade.delete(k) }
    if (!fade.size) save()
  }
  const season = seasonOf(settings.day)
  if (season !== settings.season) { settings.season = season; if (settings.changing) setWeather(pickWeather(season, ''), 25, true); else { settings.weather = Object.keys(SEASONS[season].weather)[0]; refreshWeather() } }
  if (!settings.changing) return
  nextChange -= dt
  if (nextChange <= 0) { nextChange = 70 + Math.random() * 110; setWeather(pickWeather(settings.season, settings.weather), 25, true) }
  // Snow builds up while it falls and melts above freezing.
  settings.snow = Math.max(0, Math.min(1, settings.snow + dt * (settings.rain * snowShare(settings.temperature) * 0.014 - Math.max(0, settings.temperature - 0.5) * 0.0025)))
}

export function createPanel(onStrike: () => void) {
  const gui = new GUI({ title: 'Look' })
  gui.add({ area: areaId }, 'area', Object.fromEntries(Object.entries(AREAS).map(([id, a]) => [a.name, id]))).onChange(goTo)
  const s = gui.addFolder('Season and weather')
  s.add(settings, 'season', SEASON_NAMES).listen().onChange(setSeason)
  let pick = s.add(settings, 'weather', Object.keys(SEASONS[settings.season].weather)).onChange((n: string) => setWeather(n, 5))
  let shownSeason = settings.season
  refreshWeather = () => { if (shownSeason !== settings.season) { shownSeason = settings.season; pick = pick.options(Object.keys(SEASONS[settings.season].weather)).onChange((n: string) => setWeather(n, 5)) } pick.updateDisplay() }
  s.add(settings, 'changing').name('weather changes').onChange((on: boolean) => { nextChange = on ? 5 : nextChange })
  const t = gui.addFolder('Time')
  t.add(settings, 'hour', 0, 24, 0.05).listen()
  t.add(settings, 'day', 1, 365, 1).name('day of year').listen()
  t.add(settings, 'timeSpeed', 0, 2, 0.01).name('hours per second')
  const w = gui.addFolder('Weather details')
  const add = (key: (typeof FADED)[number], a: number, b: number, step: number, name: string) => w.add(settings, key, a, b, step).name(name).decimals(2).listen().onChange(() => fade.delete(key))
  add('temperature', -20, 30, 0.5, 'temperature (°C)'); add('rain', 0, 1, 0.01, 'rain / snowfall'); add('snow', 0, 1, 0.01, 'snow on the ground'); add('cloud', 0, 1, 0.01, 'cloud'); add('fog', 0, 1, 0.01, 'fog'); add('wind', 0, 1, 0.01, 'wind'); add('storm', 0, 1, 0.01, 'lightning rate')
  w.add(settings, 'flash', 0, 1, 0.01).name('flash brightness')
  w.add(settings, 'volume', 0, 1, 0.01)
  const p = gui.addFolder('Picture')
  p.add(settings, 'style', ['Drawn', 'Speckled']).name('art style (P)').listen()
  p.add(settings, 'pixelSize', 1, 8, 1).name('pixel size')
  p.add(settings, 'viewHeight', 12, 70, 1).name('view height (m)').listen()
  p.add(settings, 'pitch', 25, 65, 1).name('camera angle')
  p.add(settings, 'palette', Object.keys(PALETTES))
  p.add(settings, 'dither', 0, 1, 0.01)
  p.add(settings, 'outline', 0, 1, 0.01)
  p.add(settings, 'exposure', 0.3, 3, 0.01)
  p.add(settings, 'nightDark', 0, 1, 0.01).name('night darkness')
  p.add(settings, 'nightGlow', 0, 1, 0.01).name('glow around player')
  p.add(settings, 'cutaway', 0, 20, 0.5).name('cutaway radius')
  const o = gui.addFolder('World')
  o.add(settings, 'overgrowth', 0, 1, 0.01)
  o.add(settings, 'decay', 0, 1, 0.01)
  o.add(settings, 'hideRooms').name('hide unseen rooms')
  o.add(settings, 'waterLevel', -2, 4, 0.05).name('Daugava level (m)')
  const actions = {
    strike: onStrike,
    copy: () => navigator.clipboard.writeText(JSON.stringify(settings, null, 2)),
    reset: () => { fade.clear(); Object.assign(settings, DEFAULTS); refreshWeather(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); save() },
  }
  gui.add(actions, 'strike').name('Lightning now')
  gui.add(actions, 'copy').name('Copy settings as JSON')
  gui.add(actions, 'reset').name('Reset')
  gui.onFinishChange(save)
  return gui
}
