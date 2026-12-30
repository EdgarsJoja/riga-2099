import * as THREE from 'three'
import { loadCity, type P2 } from './map'
import { createGround } from './ground'
import { createBuildings } from './buildings'
import { createPlants } from './plants'
import { createRooms } from './rooms'
import { createSight } from './sight'
import { createProps } from './props'
import { Player } from './player'
import { createFires } from './fires'
import { createGame } from './game'
import { createFriends, createPiles } from './friends'
import { Sky } from './sky'
import { createDrips, createFlakes, createFootprints, createRain } from './weather'
import { Sound } from './sound'
import { iceFor, plantsOn, snowShare } from './seasons'
import { PixelView } from './pixel'
import { createPanel, settings, updateWeather } from './settings'
import { U } from './glsl'
import { area } from './area'
import { beat, setupArt } from './art'
import { createAir } from './air'
import { createLife } from './life'
import { createWear } from './wear'

const status = document.getElementById('status')!

async function start() {
  setupArt()
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  const city = await loadCity(), scene = new THREE.Scene(); scene.background = new THREE.Color(0x020304)

  // Each area has its own start in areas.json. ?x=..&z=.. starts elsewhere.
  const q = new URLSearchParams(location.search), spawn = city.free(Number(q.get('x') ?? area.start[0]), Number(q.get('z') ?? area.start[1]), 1.2)
  const fires: P2[] = area.fires.map(([x, z], i) => city.free(x, z, i ? 2.5 : 3))
  const ground = createGround(city), props = createProps(city, fires, spawn), sound = new Sound()
  const plants = createPlants(city, [{ x: spawn[0], z: spawn[1], r: 3 }, ...fires.map(([x, z]) => ({ x, z, r: 2.2 }))])
  const { group: houses, chimneys, eaves } = createBuildings(city), air = createAir(city, chimneys), rooms = createRooms(city), sight = createSight(city)
  const campfires = createFires(city); for (const [x, z] of fires) campfires.add(x, z, Infinity)
  const player = new Player(city, spawn), rain = createRain(), snow = createFlakes('snow'), leaves = createFlakes('leaves'), prints = createFootprints(), drips = createDrips(city, eaves), wear = createWear(), drift = new THREE.Vector3()
  scene.add(ground.group, houses, air.points, rooms.group, plants, props.group, campfires.group, player.body, player.torch, player.torch.target, rain.object, snow.object, leaves.object, prints.mesh, drips.object)
  const sky = new Sky(scene, props.working, campfires.list, sound), view = new PixelView(renderer, sky)

  // Where sounds come from: how loud, and on which side of the screen.
  const heard = (x: number, z: number, reach: number) => { const dx = x - player.pos.x, dz = z - player.pos.z, d = Math.hypot(dx, dz); return { loud: Math.max(0, 1 - d / reach) ** 2, pan: d < 0.5 ? 0 : ((dx * view.right.x + dz * view.right.z) / d) * Math.min(1, d / 6) * 0.9 } }
  const friends = createFriends(city, (x, z, fast) => { const h = heard(x, z, 26); if (h.loud > 0.02) sound.step(city.surface(x, z, settings.waterLevel, ice > 0.85, settings.snow), (fast ? 1 : 0.6) * h.loud * (sight.clear(x, z) ? 1 : 0.5), 0, h.pan) }), piles = createPiles(city)
  scene.add(friends.group, piles.group)
  // What work looks like: chips fly from furniture, sparks from a fed fire. Also for friends.
  const effect = (name: string, x: number, z: number, a: number) => {
    const fx = x + Math.cos(a) * 0.8, fz = z - Math.sin(a) * 0.8, f = campfires.nearest(x, z, 2.5)
    if (name === 'blow') air.burst('chips', fx, fz, 5); else if (name === 'smash') air.burst('smash', fx, fz, 26); else if (name === 'snap') air.burst('leaves', fx, fz, U.uLeaves.value > 0.3 || U.uLitter.value > 0.3 ? 3 : 0); else if ((name === 'log' || name === 'catch') && f) air.burst('sparks', f.x, f.z, 26)
    if (name === 'smash' || name === 'whistle' || name === 'blow') life.scare()
  }
  const life = createLife({ city, chimneys, clear: sight.clear, caw: (x, z, name) => { const h = heard(x, z, name === 'crow' ? 90 : 34); if (h.loud > 0.01) sound.cue(name, h.loud, h.pan) } }); scene.add(life.group)
  sky.topAt = (x, z) => { const b = city.buildingAt(x, z); return b ? b.base + b.top : city.height(x, z) }; sky.onStrike = () => { if (sky.streak.visible) life.scare() }
  const game = createGame({ city, player, fires: campfires, rooms, clear: sight.clear, sound, friends, piles, heard, effect })
  let time = 0
  const gui = createPanel(() => sky.strike(time, focus)), focus = player.pos.clone(), mouse = new THREE.Vector2(0.3, 0), ray = new THREE.Raycaster(), hit = new THREE.Vector3()
  addEventListener('pointermove', (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2))
  renderer.domElement.addEventListener('wheel', (e) => { settings.viewHeight = Math.max(12, Math.min(70, settings.viewHeight + Math.sign(e.deltaY) * 2)) }, { passive: true })
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.repeat) return
    if (e.code === 'KeyQ') view.yaw -= Math.PI / 2
    if (e.code === 'KeyE') view.yaw += Math.PI / 2
    if (e.code === 'KeyL') sky.strike(time, focus)
    if (e.code === 'KeyH') { const hide = gui.domElement.style.display !== 'none'; gui.domElement.style.display = hide ? 'none' : ''; document.body.classList.toggle('bare', hide) } // the map credit always stays
  })

  player.onStep = () => sound.step(city.surface(player.pos.x, player.pos.z, settings.waterLevel, ice > 0.85, settings.snow), player.speed > 3.4 ? 1 : 0.6, U.uLitter.value)
  const listen = (dt: number, rainfall: number, home: boolean) => {
    const f = campfires.nearest(player.pos.x, player.pos.z, 16, true), fire = f ? heard(f.x, f.z, 16) : { loud: 0, pan: 0 }; if (f && !sight.clear(f.x, f.z)) fire.loud *= 0.3
    if ((lapIn -= dt) < 0) { lapIn = 0.4; lap = { loud: 0, pan: 0 }; for (let i = 0; i < 24; i++) { const a = i * 0.785, r = 4 + (i >> 3) * 9, x = player.pos.x + Math.cos(a) * r, z = player.pos.z + Math.sin(a) * r; if (city.height(x, z) < settings.waterLevel - 0.1 && ice < 0.8) { const h = heard(x, z, 34); if (h.loud > lap.loud) lap = h } } }
    const inside = home ? city.buildingAt(player.pos.x, player.pos.z) : undefined, s = game.state, run = game.mode === 'play' || game.mode === 'sleep'
    sound.update({ dt, time, rainfall, wind: settings.wind, indoors, hall: !inside ? 0 : inside.use === 'hall' || inside.use === 'works' ? 1 : inside.use === 'shop' ? 0.35 : 0.08, fire: fire.loud * (f?.stove ? 0.6 : 1), firePan: fire.pan, water: lap.loud, waterPan: lap.pan, day: settings.day, hour: settings.hour, temperature: settings.temperature, night: sky.night, river: area.style === 'old', leaves: U.uLeaves.value, body: run ? { warmth: s.warmth, food: s.food, health: s.health, effort: Math.min(1, player.speed / 5), asleep: game.mode === 'sleep' } : undefined })
    if (player.torchOn !== torchWas) { torchWas = player.torchOn; sound.cue('click') }
  }
  const walked = new Map<number, number>(), beamDir = new THREE.Vector3()
  let lapIn = 0, lap = { loud: 0, pan: 0 }, torchWas = player.torchOn, folded = false, cut = 0, indoors = 0, wet = settings.rain > 0 && settings.temperature > 1 ? 1 : 0, ice = iceFor(settings.temperature), fps = 60, last = performance.now(), shown = 0
  const frame = (now: number) => {
    const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now; time += dt; fps += (1 / Math.max(real, 0.001) - fps) * 0.05
    const hours = game.time(dt); settings.hour += hours; if (settings.hour >= 24) { settings.hour -= 24; settings.day = (settings.day % 365) + 1 }
    if (!game.shared) updateWeather(dt) // in co-op the server decides the weather
    const asSnow = snowShare(settings.temperature), rainfall = settings.rain * (1 - asSnow), snowfall = settings.rain * asSnow, plant = plantsOn(settings.day)
    ice += (iceFor(settings.temperature) - ice) * Math.min(1, dt * 0.12); drift.x += settings.wind * dt; drift.z += settings.wind * dt * 0.43
    rooms.update(player.pos)
    player.update(dt, view.right, view.forward, settings.overgrowth, settings.waterLevel, ice > 0.85)
    focus.lerp(player.pos, 1 - Math.exp(-dt * 7)); view.follow(focus, dt)
    ray.setFromCamera(mouse, view.camera); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -player.pos.y - 1), hit)) player.aim = Math.atan2(-(hit.z - player.pos.z), hit.x - player.pos.x)

    const hidden = city.hidden(player.pos.x, player.pos.y, player.pos.z, view.toCam, Math.tan((settings.pitch * Math.PI) / 180))
    cut += ((hidden ? settings.cutaway : 0) - cut) * (1 - Math.exp(-dt * 8))
    wet += (Math.min(1, rainfall * 3 + (settings.temperature > 0.5 ? settings.snow : 0)) - wet) * Math.min(1, dt * 0.4)
    const home = city.buildingAt(player.pos.x, player.pos.z); if (home) U.uInside.value = home.group
    indoors += ((home ? 1 : 0) - indoors) * (1 - Math.exp(-dt * 10)); if (Math.abs((home ? 1 : 0) - indoors) < 0.01) indoors = home ? 1 : 0; U.uIn.value = indoors * 1.05
    sight.update(player.pos.x, player.pos.z, dt); game.update(dt, hours)
    if (!folded && game.mode === 'play') { folded = true; gui.close() } // the look panel only gets in the way of a run
    U.uTime.value = time; U.uPlayer.value.copy(player.pos); U.uCut.value = cut; U.uOver.value = settings.overgrowth; U.uDecay.value = settings.decay; U.uWet.value = wet; U.uRain.value = rainfall; U.uSnow.value = settings.snow; U.uIce.value = ice; U.uLeaves.value = plant.leaves; U.uFresh.value = plant.fresh; U.uAutumn.value = plant.autumn; U.uGrass.value = plant.grass; U.uLitter.value = plant.litter; U.uWind.value = settings.wind; U.uLevel.value = settings.waterLevel
    ground.water.position.y = settings.waterLevel
    sky.update(time, dt, focus); props.animate(sky.night); campfires.animate(beat(time)); rain.update(focus, rainfall, drift); snow.update(focus, snowfall, drift); leaves.update(focus, plant.autumn * plant.leaves * (0.25 + settings.wind), drift); prints.update(dt, snowfall); listen(dt, rainfall, !!home)
    const people = [{ id: 0, x: player.pos.x, y: player.pos.y, z: player.pos.z, a: player.body.rotation.y, speed: game.mode === 'dead' ? 0 : player.speed }, ...friends.list.filter((o) => o.fig.body.visible && o.f.m !== 'dead').map((o) => ({ id: o.f.id + 1, x: o.x, y: o.fig.body.position.y, z: o.z, a: o.a, speed: o.f.s }))]
    U.uDrift.value.set(drift.x * 9, drift.z * 9); U.uFall.value = snowfall; drips.update(Math.max(rainfall > 0.12 ? Math.min(0.75, rainfall) : 0, settings.temperature > 0.5 && settings.snow > 0.15 ? 0.3 : 0))
    for (const p of people) {
      const inside = p.id ? !!city.buildingAt(p.x, p.z) : !!home, depth = settings.waterLevel - city.height(p.x, p.z), wading = depth > 0.04 && ice < 0.85 && !inside
      if (p.id === 0 && game.mode === 'dead') continue
      wear.tread(p.id, p.x, p.z, inside); prints.track(p.id, p.x, p.y, p.z, inside)
      const w = (walked.get(p.id) ?? 0) + p.speed * dt; walked.set(p.id, w); if (w < (p.speed > 3.4 ? 1 : 0.75) || p.speed < 0.3) continue
      walked.set(p.id, 0) // about once per step
      const wetGround = wet > 0.6 && rainfall > 0.1 && !inside
      if (wading) { wear.ripple(p.x, p.z, 1); air.burst('splash', p.x, p.z, p.speed > 3.4 ? 12 : 5) } else if (wetGround && p.speed > 3.4) { wear.ripple(p.x, p.z, 0.7); air.burst('splash', p.x, p.z, 4) }
      else if (inside) air.burst('dust', p.x, p.z, p.speed > 3.4 ? 3 : 1); else if (p.speed > 3.4 && U.uLitter.value > 0.25 && settings.snow < 0.3) air.burst('leaves', p.x, p.z, 1 + Math.round(U.uLitter.value * 4))
    }
    wear.update(player.pos.x, player.pos.z, dt, snowfall); air.update(dt, focus, campfires.list, home?.group, people)
    life.update(dt, focus, people, { night: sky.night, sunUp: sky.sunUp, aim: player.body.rotation.y, torch: player.torchOn, right: view.right })
    // Flashlights, so that beams, rain and dust in the air can be lit.
    const beams = [...(player.torchOn ? [{ p: player.torch.position, t: player.torch.target.position, reach: sight.ahead(player.body.rotation.y) }] : []), ...friends.torches()]
    U.uTorch.value.forEach((v, i) => { const b = beams[i]; if (!b) { v.w = 0; return } v.set(b.p.x, b.p.y, b.p.z, 1); const d = beamDir.copy(b.t).sub(b.p).normalize(); U.uTorchDir.value[i].set(d.x, d.y, d.z, Math.min(26, b.reach)) })
    friends.update(dt, view.camera, sight.clear); view.render(scene)
    if (now - shown > 250) { shown = now; const h = Math.floor(settings.hour), m = Math.floor((settings.hour % 1) * 60); status.textContent = `Riga 2099, ${area.name}  ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}  ${settings.season}, ${settings.weather.toLowerCase()}, ${settings.temperature.toFixed(0)} °C${home ? '  indoors' : ''}  ${fps.toFixed(0)} fps` }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  if (import.meta.env.DEV) Object.assign(window, { game: { city, player, settings, sky, view, renderer, focus, survival: game, fires: campfires, sound, friends, life, wear, air } })
}
start().catch((e) => { console.error(e); status.textContent = `Could not start: ${e.message}` })
