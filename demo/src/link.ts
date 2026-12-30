// How the game reaches the shared world: directly when alone, over the network in co-op.
import { World, type Ev, type Reply, type Req, type Sky, type Snapshot } from './world.ts'
import type { State } from './survive.ts'

export type Mode = 'play' | 'sleep' | 'down' | 'dead'
export type Friend = { id: number; name: string; x: number; z: number; a: number; s: number; l: boolean; m: Mode }
export type Saved = { state: State; x: number; z: number; mode: Mode; nights: number }
export type Welcome = { id: number; again: boolean; saved: Saved | null; links: string[] }
export type Handlers = {
  event: (e: Ev) => void; friends: (l: Friend[]) => void; clock: (c: Sky, rate: number) => void; heard: (from: number, sound: string) => void
  note: (text: string) => void; helped: () => void; over: () => void; restart: () => void; lost: (gone: boolean) => void
}
export interface Link { world: World; id: number; shared: boolean; ask(q: Req): Promise<Reply>; tell(m: object): void }

export function alone(world: World): Link { return { world, id: 0, shared: false, ask: async (q) => world.act(q).reply, tell: () => {} } }

const TOKEN = 'riga2099.player'
/** Join the co-op server that served this page. Reconnects by itself. */
export function join(area: string, name: string, on: Handlers): Promise<{ link: Link; welcome: Welcome }> {
  const world = new World(0, 0), waiting = new Map<number, (r: Reply) => void>(); let socket: WebSocket, n = 0, token = '', first = true
  try { token = sessionStorage.getItem(TOKEN) ?? '' } catch { /* storage blocked: a reload joins as somebody new */ }
  const link: Link = { world, id: 0, shared: true, tell: (m) => { if (socket.readyState === 1) socket.send(JSON.stringify(m)) }, ask: (q) => new Promise((r) => { if (socket.readyState !== 1) return r({ ok: false }); waiting.set(++n, r); socket.send(JSON.stringify({ t: 'ask', n, q })) }) }
  return new Promise((ready, fail) => {
    const open = () => {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/coop`)
      socket.onopen = () => socket.send(JSON.stringify({ t: 'hello', area, name, token }))
      socket.onclose = () => { for (const r of waiting.values()) r({ ok: false }); waiting.clear(); if (first) return fail(new Error('No co-op server answered.')); on.lost(true); setTimeout(open, 2000) }
      socket.onmessage = (e) => {
        const m = JSON.parse(e.data)
        if (m.t === 'no') { first = true; socket.onclose = null; socket.close(); fail(new Error(m.why)) }
        else if (m.t === 'welcome') {
          const snap = m.world as Snapshot; if (!first && snap.seed !== world.seed) return location.reload() // the server started a new world meanwhile
          token = m.token; try { sessionStorage.setItem(TOKEN, token) } catch { /* see above */ }
          world.restore(snap); link.id = m.id; on.clock(m.sky, m.rate); if (first) { first = false; ready({ link, welcome: m }) } else on.lost(false)
        }
        else if (m.t === 'ev') for (const v of m.l as Ev[]) { world.absorb(v); on.event(v) }
        else if (m.t === 're') { waiting.get(m.n)?.(m.r); waiting.delete(m.n) }
        else if (m.t === 'friends') on.friends((m.l as Friend[]).filter((f) => f.id !== link.id))
        else if (m.t === 'clock') { on.clock(m.sky, m.rate); for (const [id, fuel] of m.fuel) { const f = world.fires.get(id); if (f) f.fuel = fuel } }
        else if (m.t === 'sound') on.heard(m.id, m.s); else if (m.t === 'note') on.note(m.text); else if (m.t === 'helped') on.helped(); else if (m.t === 'over') on.over(); else if (m.t === 'restart') on.restart()
      }
    }
    open()
  })
}
