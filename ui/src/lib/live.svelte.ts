import { curve, CURVE_SHAPE } from "./envelope"
import { onFrame } from "./frame"
import { isHosted, type HostTransport } from "./host"
import { lfoHz, waveValue } from "./lfo"
import { P } from "./params"
import type { Plugin } from "./plugin.svelte"

/** Envelope stages, as the DSP reports them. */
export const STAGE_IDLE = 0
export const STAGE_ATTACK = 1
export const STAGE_DECAY = 2
export const STAGE_SUSTAIN = 3
export const STAGE_RELEASE = 4

/** The window the LFO display shows, in seconds. */
export const LFO_WINDOW = 2

const LIVE_STALE_MS = 400
const DEMO_NOTES = [48, 55, 60, 63, 67, 58]

/**
 * What the modulators are doing right now. In the host this follows the DSP's
 * live buffer and is painted once per frame. On the standalone page it plays
 * a demo phrase so the envelope, LFO and key tracking still move.
 */
export class Live {
  envLevel = $state(0)
  envStage = $state(STAGE_IDLE)
  envU = $state(0)
  lfoValue = $state(0)
  /** Position of the LFO playhead across the display window, 0–1. */
  lfoWindow = $state(0)
  note = $state(-1)
  held = $state(false)
  bpm = $state(120)

  #plugin: Plugin
  #hostAt = -Infinity
  #hostPhase = 0
  #cycles = 0
  #sustainAt = 0
  #stale = 0
  /** Latest buffer, copied out before the host reuses its array. Painted from `#publish`. */
  #dsp = { level: 0, stage: STAGE_IDLE, progress: 0, lfo: 0, window: 0, note: -1, held: false }
  #demo = { t: 0, note: 0, led: 0 }

  constructor(plugin: Plugin) {
    this.#plugin = plugin
  }

  /** LFO cycles across the display window. */
  get lfoCycles() {
    const plugin = this.#plugin
    const hz = lfoHz(plugin.on(P.lfoSync), plugin.values[P.lfoRate], plugin.index(P.lfoDivision), this.bpm)
    return Math.max(0.05, hz * LFO_WINDOW)
  }

  fromHost = (live: ArrayLike<number>) => {
    const now = performance.now()
    const dsp = this.#dsp
    const stage = Math.round(live[1])
    if (stage === STAGE_SUSTAIN && dsp.stage !== STAGE_SUSTAIN) this.#sustainAt = now
    dsp.level = live[0]
    dsp.stage = stage
    dsp.progress = live[2]
    const phase = live[4]
    let delta = phase - this.#hostPhase
    if (delta < 0) delta += 1
    if (now - this.#hostAt < LIVE_STALE_MS) this.#cycles += delta
    this.#hostPhase = phase
    const position = this.#cycles / this.lfoCycles
    dsp.window = position - Math.floor(position)
    dsp.lfo = live[3]
    dsp.note = live[5] >= 0 ? Math.round(live[5]) : -1
    dsp.held = live[6] > 0.5
    this.#hostAt = now
    if (this.#differs()) onFrame(this.#publish)
    if (this.#stale) clearTimeout(this.#stale)
    this.#stale = window.setTimeout(this.#settle, LIVE_STALE_MS)
  }

  /** Progress along the current stage. Sustain keeps moving between buffers. */
  #shownU = () => {
    const dsp = this.#dsp
    return dsp.stage === STAGE_SUSTAIN ? Math.min(1, (performance.now() - this.#sustainAt) / 1000) : dsp.progress
  }

  #differs = () => {
    const dsp = this.#dsp
    return (
      this.envLevel !== dsp.level ||
      this.envStage !== dsp.stage ||
      this.envU !== this.#shownU() ||
      this.lfoValue !== dsp.lfo ||
      this.lfoWindow !== dsp.window ||
      this.note !== dsp.note ||
      this.held !== dsp.held
    )
  }

  #publish = () => {
    const dsp = this.#dsp
    this.envLevel = dsp.level
    this.envStage = dsp.stage
    this.envU = this.#shownU()
    this.lfoValue = dsp.lfo
    this.lfoWindow = dsp.window
    this.note = dsp.note
    this.held = dsp.held
  }

  /** The host stopped pushing. Freeze the LFO and drop the envelope once. */
  #settle = () => {
    this.#stale = 0
    if (performance.now() - this.#hostAt < LIVE_STALE_MS) return
    const dsp = this.#dsp
    dsp.level = 0
    dsp.stage = STAGE_IDLE
    dsp.progress = 0
    dsp.note = -1
    dsp.held = false
    if (this.#differs()) this.#publish()
  }

  fromTransport = (transport: HostTransport) => {
    const tempo = Number(transport?.tempo)
    if (tempo > 0) this.bpm = tempo
  }

  tick = (dt: number) => {
    if (isHosted()) return
    const shown = this.lfoCycles
    this.lfoWindow = (this.lfoWindow + dt / LFO_WINDOW) % 1
    this.#cycles = this.lfoWindow * shown
    this.lfoValue = waveValue(this.#plugin.index(P.lfoShape), this.lfoWindow * shown)
    this.#playDemo(dt)
  }

  /** A note every few seconds, held long enough to reach sustain, then released. */
  #playDemo = (dt: number) => {
    const values = this.#plugin.values
    const a = values[P.attack] / 1000
    const d = values[P.decay] / 1000
    const r = values[P.release] / 1000
    const s = values[P.sustain]
    const shapes = [values[P.attackCurve], values[P.decayCurve], values[P.releaseCurve]].map((c) => c * CURVE_SHAPE)
    const gate = Math.min(4, Math.max(0.8, a + d + 0.3))
    const period = gate + r + 0.4
    const demo = this.#demo
    const next = demo.t + dt
    if (next >= period) demo.note = (demo.note + 1) % DEMO_NOTES.length
    demo.t = next % period
    const t = demo.t
    demo.led = t < gate ? 1 : Math.max(0, demo.led - dt * 5)
    const level = (tt: number) => {
      if (tt < a) return curve(shapes[0], tt / a)
      if (tt < a + d) return 1 + (s - 1) * curve(shapes[1], (tt - a) / d)
      return s
    }
    if (t < gate) {
      this.envLevel = level(t)
      if (t < a) [this.envStage, this.envU] = [STAGE_ATTACK, t / a]
      else if (t < a + d) [this.envStage, this.envU] = [STAGE_DECAY, (t - a) / d]
      else [this.envStage, this.envU] = [STAGE_SUSTAIN, (t - a - d) / Math.max(0.001, gate - a - d)]
    } else if (t < gate + r) {
      this.envLevel = level(gate) * (1 - curve(shapes[2], Math.min(1, (t - gate) / r)))
      ;[this.envStage, this.envU] = [STAGE_RELEASE, (t - gate) / r]
    } else {
      ;[this.envLevel, this.envStage, this.envU] = [0, STAGE_IDLE, 0]
    }
    this.envLevel = Math.max(0, Math.min(1, this.envLevel))
    this.note = DEMO_NOTES[demo.note]
    this.held = demo.led > 0.5
  }
}
