// Connects the survival rules to the world: searching, fires, sleep, death, and the interface.
import { U } from './glsl'
import { run, setSeason, setWeather, settings } from './settings'
import { snowShare } from './seasons.ts'
import * as S from './survive.ts'
import { keyOf, merge, World, type Req, type Sky, type Stack } from './world'
import { alone, join, type Link, type Mode, type Saved } from './link'
import type { createPiles, Friends } from './friends'
import { areaId } from './area'
import type { City, Found } from './map'
import type { Fires } from './fires'
import type { Player } from './player'
import type { Sound } from './sound'

const $ = (id: string) => document.getElementById(id)!
const NAMES: Record<string, string> = { tv: 'TV stand', gondola: 'shop shelves', till: 'counter', rack: 'storage rack', bench: 'workbench', counter: 'kitchen counter', shelf: 'bookshelf', cafe: 'café table', meeting: 'meeting table', seat: 'bench', cabinet: 'cabinet', planter: 'planting table' }
const AGAIN = 'riga2099.again', NAME = 'riga2099.name', HELP_SECONDS = 90
type Parts = { friends: Friends; piles: ReturnType<typeof createPiles>; heard: (x: number, z: number, reach: number) => { loud: number; pan: number }; city: City; player: Player; fires: Fires; sound: Sound; rooms: { redraw: (at: [number, number]) => void }; clear: (x: number, z: number) => boolean; effect: (name: string, x: number, z: number, a: number) => void }
type Action = { key: string; code: string; text: string; time: number; does: () => void; noise?: [string, number] /* sound while holding the key, and seconds between */ }

export function createGame({ city, player, fires, rooms, clear, sound, friends, piles, heard, effect }: Parts) {
  const q = new URLSearchParams(location.search), s = S.newState(), seed = q.has('seed') ? Number(q.get('seed')) : (Math.random() * 1e9) | 0
  let mode: 'menu' | 'look' | Mode = 'menu', held = '', progress = 0, actions: Action[] = [], noiseIn = 0, messageLeft = 0, shown = 0, nights = 0, wasNight = false, slept = 0
  let link: Link = alone(new World(seed, fires.list.length)), rate = 0, offline = false, over = false, down = 0, tellIn = 0, saveIn = 2, busy = false, watching = ''
  const cue = (name: string) => { sound.cue(name); effect(name, player.pos.x, player.pos.z, player.body.rotation.y); link.tell({ t: 'sound', s: name }) } // others hear what the player does

  const say = (t: string, seconds = 4) => { $('message').textContent = t; $('message').style.opacity = '1'; messageLeft = seconds }
  /** Show what the shared world holds: used once at the start and after every change. */
  const show = () => {
    city.gone = link.world.gone
    for (const key of link.world.gone) { const f = city.find(key); if (f) { city.removeItem(f); rooms.redraw(f.room.c) } }
    for (const b of link.world.fires.values()) { const f = b.first ? fires.list[b.id] : fires.list.find((o) => o.id === b.id) ?? fires.add(b.x, b.z, b.fuel, b.stove); f.id = b.id; f.fuel = b.fuel }
    piles.update(link.world)
  }
  const enter = () => { mode = 'play'; run.on = true; $('screen').hidden = true; $('needs').hidden = false; player.torchOn = false; bag() }
  const HELP = 'WASD walk · Shift run · hold Space to search · I bag · F flashlight · Q/E turn camera · H hide interface'
  const begin = () => {
    enter()
    if (!q.has('season') && !q.has('day') && !q.has('weather')) { setSeason('Spring'); setWeather('Showers', 0.01); settings.changing = true }
    if (!q.has('hour')) settings.hour = 15
    if (!q.has('timeSpeed')) settings.timeSpeed = 0.01
    show(); $('help').textContent = HELP
    say('The fire is burning down. Find food, firewood and shelter before dark.', 9)
  }
  const clock = (c: Sky, r: number) => {
    rate = r; const { hour, ...rest } = c; Object.assign(settings, rest); let off = hour - settings.hour; if (off > 12) off -= 24; if (off < -12) off += 24; if (Math.abs(off) > 0.05) settings.hour = hour
  }
  /** Join the world on this server. A reload continues the same life. */
  const together = async () => {
    const name = ($('name') as HTMLInputElement).value.trim(); try { localStorage.setItem(NAME, name) } catch { /* storage blocked */ }
    $('text').textContent = 'Joining…'; run.on = true
    try {
      const { link: l, welcome } = await join(areaId, name || (q.get('name') ?? ''), {
        event: (e) => { if (e.ev === 'gone' || e.ev === 'fire' || e.ev === 'pile') show() }, friends: (list) => friends.set(list), clock, note: (t) => say(t, 5),
        heard: (id, name) => { const o = friends.at(id); if (!o) return; effect(name, o.x, o.z, o.a); const h = heard(o.x, o.z, name === 'whistle' ? 220 : 32); if (h.loud > 0.01) sound.cue(name, h.loud * (clear(o.x, o.z) ? 1 : 0.5), h.pan) },
        helped: () => { if (mode !== 'down') return; Object.assign(s, { health: 20, warmth: Math.max(s.warmth, 25), food: Math.max(s.food, 10), rest: Math.max(s.rest, 15), cause: '' }); mode = 'play'; $('sleep').style.opacity = '0'; save() },
        over: () => { over = true; if (mode === 'down') perish(); else if (mode === 'dead') ending() }, restart, lost: (gone) => { offline = gone; say(gone ? 'Connection lost. Trying again…' : 'Connected again.', gone ? 60 : 3); if (!gone) show() },
      })
      friends.ready(); link = l; const old = welcome.saved as Saved | null
      if (old) { Object.assign(s, old.state); nights = old.nights; player.moveTo([old.x, old.z]) } else player.moveTo([player.pos.x + (l.id % 2 ? 0.8 : -0.8) * Math.ceil(l.id / 2), player.pos.z])
      show(); enter(); if (old?.mode === 'dead') { mode = 'dead'; watch() } else if (old?.mode === 'down') collapse()
      $('help').textContent = HELP.replace(' · H hide', ' · T whistle · H hide')
      const url = welcome.links[0]; say(old ? 'You are back.' : url ? `Friends can join at ${url}?area=${areaId}` : 'You are in. The fire is burning down: find food, firewood and shelter.', 14); save()
    } catch (e) { run.on = false; menu(`${(e as Error).message} Start one with "npm run coop".`) }
  }
  const save = () => { const m = mode === 'menu' || mode === 'look' ? 'play' : mode; link.tell({ t: 'save', saved: { state: s, x: player.pos.x, z: player.pos.z, mode: m, nights } }) }
  const tell = () => link.tell({ t: 'me', x: +player.pos.x.toFixed(2), z: +player.pos.z.toFixed(2), a: +player.body.rotation.y.toFixed(2), s: +player.speed.toFixed(1), l: player.torchOn, m: mode })
  const collapse = () => { mode = 'down'; down = HELP_SECONDS; player.torchOn = false; player.keys.clear(); $('bag').hidden = true; $('sleep').style.opacity = '0.45'; tell(); save() }
  /** The end of this life in co-op: the bag stays for the others. */
  const perish = () => { if (mode === 'dead') return; mode = 'dead'; const items = Object.entries(s.bag) as Stack; if (s.coat) items.push(['coat', 1]); if (s.blanket) items.push(['blanket', 1]); if (items.length) void link.ask({ do: 'drop', x: player.pos.x, z: player.pos.z, items: merge([], items) }); s.bag = {}; s.coat = s.blanket = false; tell(); save(); if (over) ending(); else watch() }
  const watch = () => { $('sleep').style.opacity = '0'; $('needs').hidden = true; $('bag').hidden = true; player.torchOn = false; player.body.visible = false; $('actions').replaceChildren(); say('You are dead. You can watch the others.', 8) }
  const ending = () => { $('sleep').style.opacity = '0'; screen('Nobody is left.', `${nights ? `Your group lasted ${nights} ${nights === 1 ? 'night' : 'nights'}. ` : ''}The city does not notice.`, [['New world', () => link.tell({ t: 'restart' })]]) }
  const look = () => { mode = 'look'; $('screen').hidden = true; $('who').hidden = true }
  const screen = (title: string, text: string, buttons: [string, () => void][]) => {
    $('screen').hidden = false; $('who').hidden = true; $('title').textContent = title; $('text').textContent = text
    $('buttons').replaceChildren(...buttons.map(([t, f]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; return b })); ($('buttons').firstChild as HTMLElement).focus()
  }
  const restart = () => { try { sessionStorage.setItem(AGAIN, link.shared ? '2' : '1') } catch { /* storage blocked: the start screen shows instead */ } location.reload() }
  const die = () => {
    if (link.shared) return friends.list.some((o) => o.f.m === 'play' || o.f.m === 'sleep') ? collapse() : perish()
    mode = 'dead'; player.torchOn = false; $('bag').hidden = true; $('sleep').style.opacity = '0'
    const h = Math.floor(s.hours), how = { cold: 'You froze to death.', hunger: 'You starved.', exhaustion: 'You collapsed and did not get up.', '': '' }[s.cause]
    screen(how, `You lasted ${h} ${h === 1 ? 'hour' : 'hours'}${nights ? ` and ${nights} ${nights === 1 ? 'night' : 'nights'}` : ''}. The city does not notice.`, [['Start again', restart]])
  }

  const name = (f: Found) => NAMES[f.it.t] ?? f.it.t, key = (f: Found) => keyOf(f.it.c[0], f.it.c[1])
  /** Take what fits into the bag. Returns what is left. */
  const collect = (found: Stack, word = 'Found'): Stack => {
    const c = found.map((e): Stack[number] => [...e])
    const got: string[] = [], tins = c.some((e) => e[0] === 'tin' || e[0] === 'jar'); let left = false
    for (const e of c) { const n = S.take(s, e[0], e[1]); e[1] -= n; if (n) got.push(`${S.ITEMS[e[0]].name.toLowerCase()}${n > 1 ? ` ×${n}` : ''}`); if (e[1]) left = true }
    if (got.length) cue(tins ? 'clink' : 'found')
    say((got.length ? `${word}: ${got.join(', ')}.` : left ? '' : 'Nothing useful.') + (left ? ' You cannot carry more.' : '')); bag(); return c.filter((e) => e[1] > 0)
  }
  /** Ask the shared world. Somebody else may have been faster. */
  const ask = async (r: Req, then: (items: Stack) => void, late = 'Somebody was faster.') => { if (busy) return; busy = true; const a = await link.ask(r); busy = false; if (a.ok) { then(a.items ?? []); show(); save() } else say(late) }
  const leave = (items: Stack) => { if (items.length) void link.ask({ do: 'drop', x: player.pos.x, z: player.pos.z, items }).then(show) }
  const search = (f: Found) => ask({ do: 'open', key: key(f), kind: f.it.t }, (items) => { const left = collect(items); if (left.length) void link.ask({ do: 'put', key: key(f), left }) })
  const smash = (f: Found) => ask({ do: 'smash', key: key(f), kind: f.it.t }, (items) => { cue('smash'); leave(collect(items)) })

  let now: S.Around
  const light = (r: Req) => { if (!S.light(s, now, Math.random())) return cue('hiss'), say(S.count(s, 'match') ? 'The wind and rain put the match out.' : 'The match goes out. It was your last.'), bag(); void ask(r, () => { cue('catch'); say('The fire catches.') }); bag() }
  const asleep = (on: boolean) => { mode = on ? 'sleep' : 'play'; slept = 0; player.keys.clear(); $('sleep').style.opacity = on ? '0.86' : '0'; $('bag').hidden = true }

  /** What can be done here. Each action has its own key. */
  const options = () => {
    const { stock, picked, piles: bundles } = link.world, out: Action[] = [], { x, z } = player.pos, home = city.buildingAt(x, z), fire = fires.nearest(x, z, 2)
    const near = city.itemsNear(x, z, 1.15).filter((f) => clear(f.it.c[0], f.it.c[1]))
    const box = near.find((f) => f.it.t in S.LOOT && (!stock.has(key(f)) || stock.get(key(f))!.length)), wooden = near.find((f) => f.it.t in S.WOODEN)
    const tree = home ? undefined : city.circles.find((c) => c.tree && c.min <= settings.overgrowth && !picked.has(keyOf(c.x, c.z)) && Math.hypot(c.x - x, c.z - z) < c.r + 1.1)
    const hurt = friends.closest(x, z, 1.8, 'down'), pile = [...bundles.values()].find((p) => Math.hypot(p.x - x, p.z - z) < 1.3 && clear(p.x, p.z))
    if (hurt) out.push({ key: 'Space', code: 'Space', text: `help ${hurt.f.name} up`, time: 3.5, does: () => link.tell({ t: 'help', id: hurt.f.id }) })
    else if (pile) out.push({ key: 'Space', code: 'Space', text: `pick up ${pile.items.map(([i, n]) => `${S.ITEMS[i].name.toLowerCase()}${n > 1 ? ` ×${n}` : ''}`).join(', ')}`, time: 0.6, does: () => void ask({ do: 'grab', id: pile.id }, (items) => leave(collect(items, 'Picked up'))) })
    else if (box) out.push({ key: 'Space', code: 'Space', text: stock.has(key(box)) ? `take the rest from the ${name(box)}` : `search the ${name(box)}`, time: 1.1, noise: ['rummage', 0.28], does: () => void search(box) })
    else if (tree) out.push({ key: 'Space', code: 'Space', text: 'gather branches', time: 1.8, noise: ['snap', 0.55], does: () => void ask({ do: 'tree', key: keyOf(tree.x, tree.z) }, (items) => leave(collect(items))) })
    if (wooden) out.push({ key: 'B', code: 'KeyB', text: `break up the ${name(wooden)} for firewood`, time: 3, noise: ['blow', 0.6], does: () => void smash(wooden) })
    const stove = near.find((f) => f.it.t === 'tilestove')
    if (fire && fire.fuel > 0) { if (S.count(s, 'wood') && fire.fuel < S.FIRE_MAX - S.WOOD_HOURS) out.push({ key: 'C', code: 'KeyC', text: `add firewood (burns ${fire.fuel.toFixed(1)} h${fire.stove ? ', longer in a stove' : ''})`, time: 0.5, does: () => void ask({ do: 'feed', id: fire.id! }, () => { S.drop(s, 'wood'); cue('log'); bag() }, 'It does not need more wood.') }) }
    else if (S.canLight(s)) out.push({ key: 'C', code: 'KeyC', text: stove ? 'light the tiled stove' : fire ? 'relight the fire' : 'light a fire', time: 1.6, noise: ['match', 0.85], does: () => {
      if (fire) return light({ do: 'relight', id: fire.id! })
      if (stove) { const [a, b] = stove.it.d, k = stove.it.l / 2 + 0.05; return light({ do: 'light', x: stove.it.c[0] - b * k, z: stove.it.c[1] + a * k, stove: true, inside: true }) }
      const a = player.body.rotation.y, fx = x + Math.cos(a) * 1.2, fz = z - Math.sin(a) * 1.2, [mx, mz] = city.collide(fx, fz, 0.55, settings.overgrowth)
      if (Math.hypot(mx - fx, mz - fz) > 0.05 || !clear(fx, fz)) return say('There is no room for a fire here. Turn to an open spot.')
      if (city.height(fx, fz) < settings.waterLevel + 0.05) return say('The ground is under water.')
      light({ do: 'light', x: fx, z: fz, stove: false, inside: !!city.buildingAt(fx, fz) })
    } })
    else if (S.count(s, 'wood') >= 2) out.push({ key: '', code: '', text: `a fire also needs ${[S.count(s, 'tinder') ? '' : 'paper or rags', S.count(s, 'match') ? '' : 'a match'].filter(Boolean).join(' and ')}`, time: 0, does: () => {} })
    if (s.rest < 80) out.push({ key: 'V', code: 'KeyV', text: near.some((f) => f.it.t === 'bed') ? 'sleep in the bed' : 'sleep here', time: 0.8, does: () => asleep(true) })
    return out
  }

  const bag = () => {
    const list = (Object.keys(S.ITEMS) as S.ItemId[]).filter((i) => S.count(s, i)); $('weight').textContent = `${S.weight(s).toFixed(1)} of ${S.CARRY} kg`
    $('items').replaceChildren(...(list.length ? list.map((i) => {
      const row = document.createElement('div'), label = document.createElement('span'); label.textContent = `${S.ITEMS[i].name}${S.count(s, i) > 1 ? ` ×${S.count(s, i)}` : ''}`; row.append(label)
      const button = (t: string, f: () => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { if (mode === 'play') { f(); bag() } b.blur() }; row.append(b) }
      if (S.ITEMS[i].use) button(S.ITEMS[i].use!, () => { const had = S.count(s, i); say(S.use(s, i)); if (S.count(s, i) < had) cue(i === 'tin' || i === 'jar' ? 'eat' : i === 'battery' ? 'click' : 'wear') })
      button('Drop', () => { S.drop(s, i); leave([[i, 1]]); save() }); return row
    }) : [Object.assign(document.createElement('div'), { textContent: 'Empty' })]))
    $('worn').textContent = [s.coat && 'coat', s.blanket && 'blanket'].filter(Boolean).join(' and ') || 'thin clothes'
  }
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.repeat) return
    if (mode === 'sleep') { asleep(false); return }
    if (mode !== 'play') return
    if (e.code === 'KeyT' && link.shared) cue('whistle')
    if (e.code === 'KeyI') { $('bag').hidden = !$('bag').hidden; bag() }
    if (e.code === 'Space') e.preventDefault()
    if (e.code === 'KeyF' && s.torch <= 0) { player.torchOn = false; say('The flashlight is dead.') }
    if (actions.some((a) => a.code === e.code)) { held = e.code; progress = 0 }
  })
  addEventListener('keyup', (e) => { if (e.code === held) { held = ''; progress = 0 } }); addEventListener('blur', () => { held = ''; progress = 0 })

  const bar = (id: string, v: number) => { const e = $(id); e.style.width = `${v}%`; e.parentElement!.parentElement!.classList.toggle('low', v < 25) }
  /** Returns how many game hours pass this frame. */
  const time = (dt: number) => link.shared && mode !== 'menu' ? (offline ? 0 : rate * dt) : (mode === 'menu' || mode === 'dead' ? 0 : mode === 'sleep' ? dt * 0.9 : settings.timeSpeed * dt)

  const update = (dt: number, h: number) => {
    player.still = mode !== 'play' && mode !== 'look'
    U.uFrost.value += ((mode === 'look' || mode === 'menu' ? 0 : Math.max(0, Math.min(1, (45 - s.warmth) / 42))) - U.uFrost.value) * Math.min(1, dt * 1.5) // ice creeps in from the edges
    if (mode === 'look' || mode === 'menu') return
    player.lying = mode === 'sleep' || mode === 'down'
    if (link.shared) {
      if ((tellIn -= dt) < 0 && mode !== 'dead') { tellIn = 0.08; tell() }
      if ((saveIn -= dt) < 0) { saveIn = 2; save() }
      if (mode === 'dead') { const o = friends.list.find((f) => f.f.m !== 'dead'); if (o) { player.pos.set(o.x, city.height(o.x, o.z), o.z); if (watching !== o.f.name) say(`Watching ${(watching = o.f.name)}.`) } }
      if (mode === 'down') { down -= dt; if (down <= 0) return perish(); say(`You have collapsed. A friend can help you up: ${Math.ceil(down)} s`, 1) }
    }
    const { x, z } = player.pos, home = !!city.buildingAt(x, z), fell = snowShare(settings.temperature)
    let heat = 0
    for (const f of fires.list) { if (f.fuel <= 0) continue; const d = Math.hypot(f.x - x, f.z - z); if (d < 7) heat = Math.max(heat, (1 - Math.max(0, d - 1) / 6) * Math.min(1, 0.4 + f.fuel) * (clear(f.x, f.z) ? 1 : 0.25)); }
    if (mode !== 'dead' || link.shared) { link.world.tick(h, settings.rain); for (const f of fires.list) f.fuel = link.world.fires.get(f.id!)?.fuel ?? f.fuel }
    now = { temperature: settings.temperature, hour: settings.hour, wind: settings.wind, falling: settings.rain, asSnow: fell, indoors: home, depth: Math.max(0, settings.waterLevel - city.height(x, z)) * (player.pos.y > settings.waterLevel - 0.02 ? 0 : 1), fire: heat, effort: Math.min(1, player.speed / 5), asleep: mode === 'sleep', bed: mode === 'sleep' && city.itemsNear(x, z, 1.3).some((f) => f.it.t === 'bed'), torchOn: player.torchOn }
    if ((messageLeft -= dt) < 0) $('message').style.opacity = '0'
    if (mode === 'dead' || mode === 'down' || offline) return
    S.live(s, now, h); if (s.cause) return die()
    player.pace = S.pace(s); if (player.torchOn && s.torch <= 0) { player.torchOn = false; say('The flashlight dies.') }
    const night = settings.hour < 5 || settings.hour > 21; if (wasNight && !night) { nights++; say(nights === 1 ? 'Morning. You survived the night.' : `Morning. ${nights} nights survived.`, 7) } wasNight = night
    if (mode === 'sleep') { slept += h; const cold = s.warmth < 18; if (cold || s.rest >= 99) { asleep(false); say(cold ? 'You wake up shivering.' : 'You wake up rested.', 5) } else if (link.shared && rate < 0.5) say('Time passes slowly until everyone is asleep. Press any key to get up.', 1) }

    actions = mode === 'play' ? options() : []
    const a = actions.find((o) => o.code === held && held)
    if (a && player.speed < 0.3) { if (a.noise && (noiseIn -= dt) <= 0) { cue(a.noise[0]); noiseIn = a.noise[1] } progress += dt / a.time; if (progress >= 1) { held = ''; progress = 0; a.does() } } else { progress = 0; noiseIn = 0 }
    $('progress').style.width = `${progress * 100}%`; $('progress').parentElement!.style.visibility = progress ? 'visible' : 'hidden'
    if ((shown -= dt) > 0) return
    shown = 0.15
    const f = S.feels(s, now); bar('warmth', s.warmth); bar('food', s.food); bar('rest', s.rest); bar('health', s.health)
    $('state').textContent = [`feels like ${Math.min(30, f).toFixed(0)}${f > 30 ? '+' : ''} °C ${f < 10 ? '▼' : f > 14 ? '▲' : '='}`, s.wet > 0.6 ? 'soaked' : s.wet > 0.2 ? 'damp' : 'dry', `flashlight ${s.torch.toFixed(0)}%`].join(' · ')
    $('actions').replaceChildren(...actions.map((o) => { const d = document.createElement('div'); if (o.key) { const k = document.createElement('b'); k.textContent = o.key; d.append(k, ' ') } d.append(o.text); return d }))
  }

  const menu = (text = 'It is a cold spring afternoon, and the light will not last. Survive the night.') => {
    mode = 'menu'; screen('Riga 2099', text, [['Survive', begin], ['Play together', () => void together()], ['Just look around', look]]); $('who').hidden = false
    let known = q.get('name') ?? ''; try { known ||= localStorage.getItem(NAME) ?? '' } catch { /* storage blocked */ } ($('name') as HTMLInputElement).value = known
  }
  let again = false, rejoin = false; try { again = sessionStorage.getItem(AGAIN) === '1'; rejoin = sessionStorage.getItem(AGAIN) === '2'; sessionStorage.removeItem(AGAIN) } catch { /* storage blocked */ }
  if (again || q.get('survival') === '1') begin(); else if (q.get('survival') === '0') look()
  else { menu(); if (rejoin || q.get('coop') === '1') void together() }
  return { update, time, state: s, seed, begin, options, get link() { return link }, get shared() { return link.shared }, get mode() { return mode }, get actions() { return actions } }
}
export type Game = ReturnType<typeof createGame>
