// The co-op server. One shared world per area, up to four players each. It lives in memory only.
import { randomUUID, randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { readFileSync } from 'node:fs'
import { WebSocketServer } from 'ws'
import { Climate, World } from '../src/world.ts'

const AREAS = JSON.parse(readFileSync(new URL('../areas.json', import.meta.url), 'utf8')), MOST = 4, AWAKE = 0.01, ASLEEP = 0.9 // game hours per second
const SOUNDS = new Set(['rummage', 'clink', 'found', 'blow', 'smash', 'snap', 'match', 'hiss', 'catch', 'log', 'eat', 'wear', 'click', 'shiver', 'whistle']), MODES = new Set(['play', 'sleep', 'down', 'dead'])
const num = (v, most) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : 0)

class Room {
  players = new Map() // token -> player; kept after leaving, so a reload continues the same life
  constructor(area) { this.area = area; this.fresh() }
  fresh() { this.world = new World(randomInt(1e9), AREAS[this.area].fires.length); this.climate = new Climate(); this.over = false; this.ids = 0 }
  here() { return [...this.players.values()].filter((p) => p.socket) }
  send(m, but) { const s = JSON.stringify(m); for (const p of this.here()) if (p !== but) p.socket.send(s) }
  /** Time only races ahead when everybody who is still alive sleeps. */
  rate() { const l = this.here().filter((p) => p.m !== 'dead'); return !l.length || this.over ? 0 : l.every((p) => p.m === 'sleep') ? ASLEEP : AWAKE }
  tick(dt) { const h = this.rate() * dt; if (!h) return; this.climate.tick(dt, h); this.world.tick(h, this.climate.now.rain) }
  friends() { this.send({ t: 'friends', l: this.here().map(({ id, name, x, z, a, s, l, m }) => ({ id, name, x, z, a, s, l, m })) }) }
  clock() { this.send({ t: 'clock', sky: this.climate.now, rate: this.rate(), fuel: [...this.world.fires.values()].map((f) => [f.id, f.fuel]) }) }
  /** The run ends when nobody is left standing. */
  check() { const l = this.here(); if (!this.over && l.length && l.every((p) => p.m === 'dead' || p.m === 'down')) { this.over = true; this.send({ t: 'over' }) } }
}

export function attachCoop(http) {
  const rooms = new Map(), wss = new WebSocketServer({ noServer: true, maxPayload: 16384 })
  http.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/coop') return // Vite's own connection
    let from = ''; try { from = new URL(req.headers.origin).host } catch { /* no origin: refuse */ }
    if (from !== req.headers.host) { socket.destroy(); return } // other websites may not connect
    wss.handleUpgrade(req, socket, head, (ws) => greet(ws))
  })
  const greet = (ws) => {
    let room, me, budget = 80
    const refill = setInterval(() => { budget = 80 }, 1000)
    ws.on('error', () => ws.close())
    ws.on('message', (data) => { try { receive(data) } catch (e) { console.error('Ignored a bad message:', e.message) } }) // one player must never stop the game for all
    const receive = (data) => {
      if (budget-- <= 0) return
      let m; try { m = JSON.parse(data) } catch { return } if (!m || typeof m !== 'object') return
      if (!me) {
        if (m.t !== 'hello' || !Object.hasOwn(AREAS, m.area)) return ws.close()
        room = rooms.get(m.area); if (!room) rooms.set(m.area, (room = new Room(m.area)))
        if (room.over && !room.here().length) { room.players.clear(); room.fresh() }
        const old = room.players.get(m.token)
        if (!(old && !old.socket) && room.here().length >= MOST) { ws.send(JSON.stringify({ t: 'no', why: `This world is full (${MOST} players).` })); return ws.close() }
        const token = old && !old.socket ? m.token : randomUUID(), again = !!(old && !old.socket)
        me = again ? old : { id: ++room.ids, x: 0, z: 0, a: 0, s: 0, l: false, m: 'play', saved: null }; me.socket = ws; me.name = String(m.name ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 16) || `Player ${me.id}`; room.players.set(token, me)
        ws.send(JSON.stringify({ t: 'welcome', id: me.id, token, again, saved: me.saved, world: room.world.snapshot(), sky: room.climate.now, rate: room.rate(), links: links(ws) }))
        room.send({ t: 'note', text: `${me.name} ${again ? 'is back' : 'joined'}.` }, me); room.friends(); return
      }
      if (m.t === 'me') { me.x = num(m.x, 5000); me.z = num(m.z, 5000); me.a = num(m.a, 1e4); me.s = num(m.s, 10); me.l = !!m.l; if (MODES.has(m.m) && m.m !== me.m && me.m !== 'dead') { me.m = m.m; if (m.m === 'down') room.send({ t: 'note', text: `${me.name} has collapsed! Go and help.` }, me); if (m.m === 'dead') room.send({ t: 'note', text: `${me.name} is dead.` }, me); room.clock(); room.check() } }
      else if (m.t === 'ask' && m.q && typeof m.q === 'object') { const { reply, events } = me.m === 'dead' && m.q.do !== 'drop' ? { reply: { ok: false }, events: [] } : room.world.act(m.q); if (events.length) room.send({ t: 'ev', l: events }); ws.send(JSON.stringify({ t: 're', n: m.n, r: reply })) }
      else if (m.t === 'save') me.saved = m.saved
      else if (m.t === 'sound' && SOUNDS.has(m.s)) room.send({ t: 'sound', id: me.id, s: m.s }, me)
      else if (m.t === 'help') { const o = room.here().find((p) => p.id === m.id); if (o && o.m === 'down' && me.m === 'play' && Math.hypot(o.x - me.x, o.z - me.z) < 4) { o.m = 'play'; o.socket.send(JSON.stringify({ t: 'helped' })); room.send({ t: 'note', text: `${me.name} helped ${o.name} up.` }) } }
      else if (m.t === 'restart' && room.over) { room.send({ t: 'restart' }); const old = room; for (const p of old.here()) p.socket.close(); old.players.clear(); old.fresh() }
    }
    ws.on('close', () => { clearInterval(refill); if (me?.socket === ws) { me.socket = null; room.send({ t: 'note', text: `${me.name} left.` }); room.friends(); room.check() } })
    ws.alive = true; ws.on('pong', () => { ws.alive = true })
  }
  const links = () => { const port = http.address()?.port; return http.address()?.address === '127.0.0.1' || http.address()?.address === '::1' ? [] : Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal).map((a) => `http://${a.address}:${port}/`) }
  let last = performance.now(), n = 0
  const beat = setInterval(() => { const now = performance.now(), dt = Math.min(0.5, (now - last) / 1000); last = now; n++; for (const r of rooms.values()) { if (!r.here().length) continue; r.tick(dt); r.friends(); if (n % 7 === 0) r.clock() } if (n % 150 === 0) for (const c of wss.clients) { if (!c.alive) c.terminate(); else { c.alive = false; c.ping() } } }, 66)
  http.on('close', () => { clearInterval(beat); wss.close() })
  return { rooms }
}
