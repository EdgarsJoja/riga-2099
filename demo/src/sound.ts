// All sound is generated here, without audio files. Loops (rain, wind, fire, water) follow the world;
// single sounds are built from filtered noise ("hit") and gliding tones ("tone").
import { settings } from './settings'

export type Surface = 'wood' | 'tile' | 'stone' | 'asphalt' | 'grass' | 'snow' | 'water' | 'ice'
export type Scene = {
  dt: number; time: number; rainfall: number; wind: number; indoors: number; hall: number // hall: 0 small room, 1 large echoing one
  fire: number; firePan: number; water: number; waterPan: number // loudness 0-1 and side -1 to 1
  day: number; hour: number; temperature: number; night: number; river: boolean; leaves: number
  body?: { warmth: number; food: number; health: number; effort: number; asleep: boolean }
}
type Hit = { f: number; to?: number; q?: number; type?: BiquadFilterType; len: number; gain: number; attack?: number }
type Tone = { f: number; to?: number; via?: number; len: number; gain: number; type?: OscillatorType; attack?: number; vibrato?: number; low?: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const LOUD = 1.8 // overall level at full volume
const FAR = ['wolf', 'owl', 'crow', 'gull', 'songbird', 'cricket', 'bang'] as const

export class Sound {
  ctx?: BaseAudioContext; master!: GainNode
  private noise!: AudioBuffer; private out!: GainNode; private near!: GainNode; private muffle!: BiquadFilterNode; private room!: GainNode; private far!: ConvolverNode
  private loops: Record<string, { gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode }> = {}
  private wait: Record<string, number> = {}; private side = 0; private quiet = 1; private open = 18000

  constructor() {
    const go = () => { if (!this.ctx) this.begin(new AudioContext()); removeEventListener('pointerdown', go); removeEventListener('keydown', go) }
    addEventListener('pointerdown', go); addEventListener('keydown', go) // browsers only allow sound after a click or key
  }

  /** Also used with an OfflineAudioContext, to measure sounds. */
  begin(c: BaseAudioContext) {
    this.ctx = c
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.master = c.createGain(); this.master.gain.value = 0
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 8; this.master.connect(limit).connect(c.destination)
    const echo = (seconds: number, dark: number) => { const n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const e = b.getChannelData(k); let v = 0; for (let i = 0; i < n; i++) { v += (Math.random() * 2 - 1 - v) * dark; e[i] = v * (1 - i / n) ** 3 } } const v = c.createConvolver(); v.buffer = b; return v }
    // near: around the player, with room echo. out: outdoors, muffled when the player is inside.
    this.near = c.createGain(); this.near.connect(this.master); this.room = c.createGain(); this.room.gain.value = 0; this.near.connect(this.room).connect(echo(1.6, 0.4)).connect(this.master)
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = this.open = Math.min(18000, c.sampleRate * 0.45); this.muffle.connect(this.master)
    this.out = c.createGain(); this.out.connect(this.muffle); this.far = echo(3.2, 0.25); this.far.connect(this.muffle)
    const loop = (name: string, type: BiquadFilterType, f: number, q: number, rate: number, bus: AudioNode) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; const filter = c.createBiquadFilter(); filter.type = type; filter.frequency.value = f; filter.Q.value = q; const gain = c.createGain(); gain.gain.value = 0; const pan = c.createStereoPanner(); s.connect(filter).connect(gain).connect(pan).connect(bus); s.start(0, Math.random() * 3); this.loops[name] = { gain, pan, filter } }
    loop('rain', 'bandpass', 2400, 0.4, 1, this.out); loop('roof', 'lowpass', 520, 0.6, 0.9, this.near); loop('wind', 'lowpass', 320, 0.5, 0.6, this.out); loop('howl', 'bandpass', 480, 14, 0.8, this.near); loop('fire', 'lowpass', 260, 0.5, 0.7, this.near); loop('water', 'bandpass', 520, 0.7, 0.5, this.out)
  }

  private place(bus: AudioNode) { const p = this.ctx!.createStereoPanner(); p.pan.value = this.side; p.connect(bus); return p }
  private hit(at: number, h: Hit, bus: AudioNode = this.near) {
    const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true
    f.type = h.type ?? 'bandpass'; f.Q.value = h.q ?? 1; const wide = h.type === 'lowpass' ? h.f : h.f / (h.q ?? 1), lift = Math.min(7, Math.sqrt(9000 / wide)) // a narrow filter keeps little of the noise, so make up for it
    f.frequency.setValueAtTime(h.f, t); if (h.to) f.frequency.exponentialRampToValueAtTime(h.to, t + h.len)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(h.gain * lift * this.quiet, t + (h.attack ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + h.len)
    s.connect(f).connect(g).connect(this.place(bus)); s.start(t, Math.random() * 3); s.stop(t + h.len + 0.02)
  }
  private tone(at: number, o: Tone, bus: AudioNode = this.near) {
    const c = this.ctx!, t = c.currentTime + at, s = c.createOscillator(), g = c.createGain(), attack = Math.min(o.attack ?? 0.01, o.len / 2); s.type = o.type ?? 'sine'
    s.frequency.setValueAtTime(o.f, t); if (o.via) s.frequency.exponentialRampToValueAtTime(o.via, t + o.len * 0.3); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + o.len)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.gain * this.quiet, t + attack); g.gain.setValueAtTime(o.gain * this.quiet, t + Math.max(attack, o.len * 0.55)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.len)
    if (o.vibrato) { const v = c.createOscillator(), d = c.createGain(); v.frequency.value = 5.2; d.gain.value = o.vibrato; v.connect(d).connect(s.frequency); v.start(t); v.stop(t + o.len) }
    let last: AudioNode = s; if (o.low) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.low; last = s.connect(f) }
    last.connect(g).connect(this.place(bus)); s.start(t); s.stop(t + o.len + 0.02)
  }

  /** One footstep. force: 0.6 walking, 1 running. */
  step(on: Surface, force: number, litter = 0, side = 0) {
    if (!this.ctx) return
    const g = force * rnd(0.8, 1.15), k = rnd(0.9, 1.12); this.side = side; this.quiet = 1
    if (on === 'wood') { this.tone(0, { f: 105 * k, to: 58, len: 0.13, gain: 0.3 * g }); this.hit(0, { f: 420 * k, q: 1.5, len: 0.08, gain: 0.32 * g }); if (Math.random() < 0.09) this.cue('creak', 0.5) }
    else if (on === 'tile') { this.hit(0, { f: 1500 * k, q: 1.6, len: 0.05, gain: 0.3 * g }); this.hit(0.01, { f: 260, type: 'lowpass', len: 0.08, gain: 0.3 * g }); if (Math.random() < 0.2) this.hit(0.03, { f: 3800, q: 3, len: 0.05, gain: 0.12 * g }) }
    else if (on === 'stone' || on === 'ice') { this.hit(0, { f: (on === 'ice' ? 2300 : 1050) * k, q: 1.4, len: 0.06, gain: 0.32 * g }); this.hit(0, { f: 200, type: 'lowpass', len: 0.09, gain: 0.36 * g }); if (on === 'ice' && Math.random() < 0.1) this.tone(0.02, { f: 900, to: 180, len: 0.5, gain: 0.06 }) }
    else if (on === 'asphalt') { this.hit(0, { f: 700 * k, q: 0.8, len: 0.08, gain: 0.26 * g }); this.hit(0.02, { f: 2600, q: 0.8, len: 0.07, gain: 0.08 * g }) }
    else if (on === 'grass') { this.hit(0, { f: 2900 * k, q: 0.6, len: 0.16, gain: 0.13 * g, attack: 0.04 }); this.hit(0, { f: 170, type: 'lowpass', len: 0.09, gain: 0.3 * g }) }
    else if (on === 'snow') { for (let i = 0; i < 6; i++) this.hit(i * 0.022 + rnd(0, 0.01), { f: rnd(1500, 3600), q: 2, len: 0.045, gain: 0.2 * g }); this.hit(0, { f: 240, type: 'lowpass', len: 0.14, gain: 0.2 * g, attack: 0.03 }) }
    else { this.hit(0, { f: 1300 * k, to: 420, q: 0.8, len: 0.3, gain: 0.3 * g, attack: 0.02 }); for (let i = 0; i < 3; i++) this.tone(0.08 + rnd(0, 0.18), { f: rnd(500, 900), to: rnd(1000, 1500), len: 0.05, gain: 0.05 * g }) }
    if (litter > 0.25 && Math.random() < litter) for (let i = 0; i < 3; i++) this.hit(i * 0.035, { f: rnd(3200, 5600), q: 1.2, len: 0.05, gain: 0.1 * g })
    this.side = 0
  }

  /** A named single sound. loud scales it, side is left (-1) to right (1). */
  cue(name: string, loud = 1, side = 0) {
    if (!this.ctx) return
    this.quiet = loud; this.side = side
    const far = (FAR as readonly string[]).includes(name), bus = far ? this.out : this.near, h = (at: number, o: Hit) => this.hit(at, o, bus), n = (at: number, o: Tone) => { this.tone(at, o, bus); if (far) this.tone(at, { ...o, gain: o.gain * 0.5 }, this.far) }
    switch (name) {
      // hands and things
      case 'rummage': for (let i = 0; i < 3; i++) h(rnd(0, 0.2), { f: rnd(900, 3000), q: 1, len: rnd(0.07, 0.16), gain: 0.18, attack: 0.03 }); if (Math.random() < 0.5) h(rnd(0, 0.2), { f: rnd(250, 500), q: 3, len: 0.07, gain: 0.35 }); break
      case 'clink': for (let i = 0; i < 2; i++) n(i * 0.09, { f: rnd(1900, 3300), len: 0.18, gain: 0.07 }); h(0, { f: 2500, q: 5, len: 0.05, gain: 0.2 }); break
      case 'found': h(0, { f: 1500, q: 1, len: 0.14, gain: 0.18, attack: 0.03 }); h(0.12, { f: 380, q: 2, len: 0.08, gain: 0.3 }); break
      case 'blow': n(0, { f: rnd(130, 170), to: 65, len: 0.16, gain: 0.45 }); h(0, { f: rnd(600, 1000), q: 1.5, len: 0.09, gain: 0.5 }); if (Math.random() < 0.4) this.cue('creak', loud, side); break
      case 'smash': for (let i = 0; i < 7; i++) h(i * rnd(0.03, 0.06), { f: rnd(400, 2600), q: 2, len: rnd(0.05, 0.14), gain: 0.5 }); n(0, { f: 120, to: 50, len: 0.3, gain: 0.5 }); break
      case 'snap': h(0, { f: rnd(1400, 2400), q: 2, len: 0.05, gain: 0.5 }); h(0.05, { f: 3200, q: 1, len: 0.14, gain: 0.12, attack: 0.03 }); break
      case 'match': h(0, { f: 3200, to: 5200, q: 0.8, len: 0.32, gain: 0.3, attack: 0.03 }); h(0.28, { f: 1400, to: 500, q: 0.6, len: 0.5, gain: 0.16, attack: 0.08 }); break
      case 'hiss': h(0, { f: 5200, to: 2200, q: 0.8, len: 0.5, gain: 0.16 }); break
      case 'catch': h(0, { f: 260, to: 900, q: 0.5, len: 1.1, gain: 0.45, attack: 0.4 }); for (let i = 0; i < 6; i++) this.pop(rnd(0.3, 1.2), 0.5); break
      case 'log': n(0, { f: 150, to: 80, len: 0.12, gain: 0.35 }); h(0, { f: 500, q: 1.5, len: 0.08, gain: 0.4 }); for (let i = 0; i < 5; i++) this.pop(rnd(0.05, 0.6), 0.6); break
      case 'eat': h(0, { f: 2100, q: 6, len: 0.12, gain: 0.3 }); for (let i = 0; i < 4; i++) h(0.35 + i * 0.3, { f: rnd(700, 1100), q: 1.4, len: 0.1, gain: 0.2, attack: 0.03 }); break
      case 'wear': for (let i = 0; i < 4; i++) h(i * 0.14, { f: rnd(800, 1500), q: 0.6, len: 0.22, gain: 0.16, attack: 0.08 }); break
      case 'click': h(0, { f: 2600, q: 4, len: 0.025, gain: 0.35 }); h(0.05, { f: 1700, q: 4, len: 0.025, gain: 0.22 }); break
      case 'whistle': n(0, { f: 1500, via: 2300, to: 2150, len: 0.35, gain: 0.11, attack: 0.04 }); n(0.42, { f: 1700, via: 2500, to: 1500, len: 0.5, gain: 0.11, attack: 0.04 }); break
      case 'flap': for (let i = 0; i < 9; i++) h(i * 0.085 + rnd(0, 0.02), { f: rnd(500, 900), q: 0.7, len: 0.06, gain: 0.2 * (1 - i / 11), attack: 0.02 }); break
      case 'rustle': for (let i = 0; i < 9; i++) h(i * 0.06 + rnd(0, 0.03), { f: rnd(2600, 4600), q: 0.8, len: 0.09, gain: 0.16 * (1 - i / 12), attack: 0.02 }); break
      // the body
      case 'heart': n(0, { f: 62, to: 40, len: 0.14, gain: 0.55 }); n(0.24, { f: 54, to: 36, len: 0.16, gain: 0.4 }); break
      case 'shiver': for (let i = 0; i < 6; i++) h(i * 0.075, { f: 1500, q: 1.2, len: 0.06, gain: 0.09, attack: 0.02 }); break
      case 'breath': h(0, { f: 1100, to: 700, q: 0.9, len: 0.4, gain: 0.07, attack: 0.15 }); break
      case 'stomach': n(0, { f: 85, via: 130, to: 70, len: 0.9, gain: 0.16, type: 'triangle', attack: 0.2, vibrato: 12 }); break
      // buildings
      case 'creak': n(0, { f: rnd(210, 330), via: rnd(260, 420), to: rnd(180, 260), len: rnd(0.35, 0.8), gain: 0.05, type: 'sawtooth', attack: 0.1, vibrato: 18, low: 900 }); break
      case 'groan': n(0, { f: 70, via: 88, to: 58, len: 2.2, gain: 0.16, type: 'triangle', attack: 0.7, vibrato: 3 }); break
      case 'drip': n(0, { f: rnd(1100, 1500), to: rnd(1700, 2300), len: 0.06, gain: 0.12 }); break
      case 'scurry': for (let i = 0; i < 8; i++) h(i * 0.055 + rnd(0, 0.02), { f: rnd(2300, 3600), q: 4, len: 0.02, gain: 0.2 }); break
      case 'bang': n(0, { f: 190, to: 150, len: 0.9, gain: 0.12, type: 'triangle' }); h(0, { f: 700, q: 3, len: 0.2, gain: 0.35 }); break
      // animals, far off
      case 'wolf': { const f = rnd(290, 350); n(0, { f, via: f * 1.62, to: f * 1.25, len: rnd(3.2, 4.6), gain: 0.13, type: 'triangle', attack: 0.5, vibrato: 5, low: 1300 }); if (Math.random() < 0.6) n(1.7, { f: f * 1.1, via: f * 1.85, to: f * 1.4, len: 3.4, gain: 0.08, type: 'triangle', attack: 0.6, vibrato: 6, low: 1300 }); break }
      case 'owl': n(0, { f: 760, via: 820, to: 700, len: 0.75, gain: 0.12, attack: 0.12 }); n(2.4, { f: 730, len: 0.12, gain: 0.07, attack: 0.03 }); n(2.75, { f: 790, via: 810, to: 660, len: 1.3, gain: 0.12, attack: 0.1, vibrato: 16 }); break
      case 'crow': for (let i = 0, m = 2 + ((Math.random() * 3) | 0); i < m; i++) { n(i * 0.48, { f: rnd(520, 580), to: 430, len: 0.27, gain: 0.09, type: 'sawtooth', attack: 0.03, vibrato: 40, low: 1900 }); h(i * 0.48, { f: 1300, q: 1.5, len: 0.25, gain: 0.12, attack: 0.03 }) } break
      case 'gull': for (let i = 0, m = 3 + ((Math.random() * 3) | 0); i < m; i++) n(i * 0.36, { f: 950, via: 1420, to: 900, len: 0.32, gain: 0.06, type: 'sawtooth', attack: 0.04, low: 2800 }); break
      case 'songbird': { let t = 0; for (let i = 0, m = 5 + ((Math.random() * 5) | 0); i < m; i++) { const f = rnd(1800, 3100), len = rnd(0.09, 0.28); n(t, { f, to: f * rnd(0.75, 1.3), len, gain: 0.05, attack: 0.02 }); t += len + rnd(0.02, 0.12) } break }
      case 'cricket': for (let i = 0; i < 4; i++) n(i * 0.045, { f: 4300, len: 0.03, gain: 0.05 }); break
    }
    this.quiet = 1; this.side = 0
  }
  private pop(at: number, loud: number) { this.hit(at, { f: rnd(900, 3800), q: 2.5, len: rnd(0.012, 0.045), gain: rnd(0.1, 0.5) * loud }) }

  /** Every so often: play a sound on average once per "every" seconds. */
  private often(name: string, every: number, dt: number, play: () => void) { const w = this.wait[name]; if (w === undefined || w > every * 3) { this.wait[name] = rnd(0.2, 1) * every; return } if ((this.wait[name] = w - dt) <= 0) { this.wait[name] = rnd(0.45, 1.6) * every; play() } }

  update(s: Scene) {
    const c = this.ctx; if (!c) return
    const now = c.currentTime, asleep = !!s.body?.asleep, set = (p: AudioParam, v: number, k = 0.3) => p.setTargetAtTime(v, now, k), gust = 0.65 + 0.35 * Math.sin(s.time * 0.7) * Math.sin(s.time * 0.31), blow = s.wind ** 2
    const level = (n: string, v: number, pan = 0) => { set(this.loops[n].gain.gain, v); set(this.loops[n].pan.pan, pan, 0.1) }
    set(this.master.gain, settings.volume * LOUD * (asleep ? 0.45 : 1), 0.2); set(this.muffle.frequency, s.indoors > 0.5 ? 750 : this.open, 0.12); set(this.room.gain, s.indoors * (0.12 + 0.6 * s.hall), 0.2)
    level('rain', s.rainfall * 0.16 * (1 - 0.35 * s.indoors)); level('roof', s.rainfall * 0.3 * s.indoors); level('wind', blow * 0.45 * gust * (1 - 0.3 * s.indoors))
    level('howl', s.indoors * Math.max(0, s.wind - 0.35) * 0.5 * gust ** 2); set(this.loops.howl.filter.frequency, 380 + 260 * gust * s.wind, 0.5)
    level('fire', s.fire * 0.28, s.firePan); level('water', s.water * 0.16 * (0.75 + 0.25 * Math.sin(s.time * 0.9)), s.waterPan)
    if (s.fire > 0.04) { this.side = s.firePan; if (Math.random() < s.dt * 9) this.pop(0, s.fire); this.side = 0 }

    const side = () => rnd(-0.85, 0.85), away = () => rnd(0.35, 1), dt = s.dt, light = s.hour > 4.5 && s.hour < 20.5 && s.night < 0.6, calm = s.rainfall < 0.3 && s.wind < 0.75
    if (!asleep) {
      if (light && calm && s.day > 75 && s.day < 215) this.often('songbird', s.hour < 9 || s.hour > 17 ? 5 : 11, dt, () => this.cue('songbird', away(), side()))
      if (light) this.often('crow', s.temperature < 6 ? 22 : 45, dt, () => this.cue('crow', away(), side()))
      if (light && s.river) this.often('gull', 26, dt, () => this.cue('gull', away(), side()))
      if (s.night > 0.6 && calm) this.often('owl', 55, dt, () => this.cue('owl', away(), side()))
      if (s.night > 0.8) this.often('wolf', s.temperature < 0 ? 60 : 130, dt, () => this.cue('wolf', away(), side()))
      if (s.night > 0.6 && s.temperature > 13 && s.rainfall < 0.1) this.often('cricket', 0.8, dt, () => this.cue('cricket', rnd(0.3, 1), side()))
      if (s.wind > 0.55) this.often('bang', 24 / s.wind, dt, () => this.cue('bang', rnd(0.3, 0.9), side()))
      if (s.indoors > 0.5) {
        this.often('creak', 26 - 14 * s.wind, dt, () => this.cue('creak', rnd(0.4, 1), side())); this.often('groan', 70, dt, () => this.cue('groan', away(), side())); this.often('scurry', 60, dt, () => this.cue('scurry', rnd(0.3, 0.8), side()))
        if (s.rainfall > 0.1) this.often('drip', 2.2 - s.rainfall, dt, () => this.cue('drip', away(), side()))
      }
    }
    const b = s.body; if (!b || asleep) return
    if (b.warmth < 12 || b.health < 35) this.often('heart', 1.3, dt * 1.2, () => this.cue('heart', 0.5 + 0.5 * (1 - Math.min(b.health, 100) / 100)))
    if (b.warmth < 32) this.often('shiver', 5, dt, () => this.cue('shiver'))
    if (b.food < 22) this.often('stomach', 28, dt, () => this.cue('stomach'))
    if (b.effort > 0.7) this.often('breath', 0.9, dt, () => this.cue('breath', 1))
  }

  thunder(delay: number, dist: number) {
    if (!this.ctx) return
    const c = this.ctx, t = c.currentTime + delay, near = Math.max(0, 1 - dist / 3500), len = 3.5 + (1 - near) * 3
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(120 + near * near * 3500, t); f.frequency.exponentialRampToValueAtTime(70, t + 1.2 + near)
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((0.5 + near * 1.3) * 0.6, t + 0.03 + (1 - near) * 0.5)
    for (let k = 1; k < 7; k++) g.gain.linearRampToValueAtTime((0.25 + Math.random() * 0.7) * (1 - k / 7) * (0.7 + near) * 0.6, t + 0.5 + (k * len) / 8)
    g.gain.linearRampToValueAtTime(0, t + len); src.connect(f).connect(g).connect(this.out); src.start(t, Math.random() * 3); src.stop(t + len + 0.1)
  }
}
