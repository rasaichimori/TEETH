import { noteHz } from "./format"
import type { Live } from "./live.svelte"
import {
  clamp01,
  EQ_SLOTS,
  eqParam,
  MOD_SLOTS,
  modAmountParam,
  modOnParam,
  P,
  SLOT_COUNT,
  SLOT_MIX,
  SLOT_PARAMS,
  type ModSource,
} from "./params"
import type { Plugin } from "./plugin.svelte"
import { FILTER_TYPES, loopGain, type Band } from "./response"

export type ModRange = { lo: number; hi: number; value: number }

/** Values the DSP derives from the parameters and modulators, recomputed for display. */
export class Sound {
  #plugin: Plugin
  #live: Live

  constructor(plugin: Plugin, live: Live) {
    this.#plugin = plugin
    this.#live = live
  }

  type = $derived.by(() => FILTER_TYPES[this.#plugin.index(P.filterType)] ?? FILTER_TYPES[0])
  /** Positive (0) is out of phase, odd harmonics from the cutoff. Inverse (1) rings every harmonic. */
  sign = $derived.by(() => (this.#plugin.index(P.feedback) === 1 ? 1 : -1))
  keyTrack = $derived.by(() => this.#plugin.on(P.keyTrack))
  /** Key tracking only has a pitch while a note is held. Otherwise the cutoff knob stands. */
  keyActive = $derived.by(() => this.keyTrack && this.#live.held && this.#live.note >= 0)

  /** Knob positions before modulation. With key tracking, cutoff shows the offset instead. */
  bases = $derived.by(() =>
    SLOT_PARAMS.map((id, slot) =>
      slot === 0 && this.keyTrack ? this.#plugin.normalized(P.keyOffset) : this.#plugin.normalized(id),
    ),
  )

  isOn = (source: ModSource, slot: number) =>
    MOD_SLOTS.includes(slot) && this.#plugin.on(modOnParam(source, slot))

  amount = (source: ModSource, slot: number) =>
    MOD_SLOTS.includes(slot) ? this.#plugin.values[modAmountParam(source, slot)] : 0

  norms = $derived.by(() => {
    const { envLevel, lfoValue } = this.#live
    return this.bases.map((base, slot) => {
      if (slot === SLOT_MIX) return base
      const env = this.isOn("env", slot) ? this.amount("env", slot) * envLevel : 0
      const lfo = this.isOn("lfo", slot) ? this.amount("lfo", slot) * lfoValue : 0
      return clamp01(base + env + lfo)
    })
  })

  /** The span each modulated knob sweeps, for its outer arc. */
  ranges = $derived.by(() =>
    Array.from({ length: SLOT_COUNT }, (_, slot): ModRange | null => {
      const env = this.isOn("env", slot) ? this.amount("env", slot) : 0
      const lfo = this.isOn("lfo", slot) ? Math.abs(this.amount("lfo", slot)) : 0
      if (!this.isOn("env", slot) && !this.isOn("lfo", slot)) return null
      const base = this.bases[slot]
      return {
        lo: Math.max(0, base + Math.min(0, env) - lfo),
        hi: Math.min(1, base + Math.max(0, env) + lfo),
        value: this.norms[slot],
      }
    }),
  )

  cutoffHz = $derived.by(() => {
    if (!this.keyActive) {
      const env = this.isOn("env", 0) ? this.amount("env", 0) * this.#live.envLevel : 0
      const lfo = this.isOn("lfo", 0) ? this.amount("lfo", 0) * this.#live.lfoValue : 0
      const n = clamp01(this.#plugin.normalized(P.cutoff) + env + lfo)
      return 20 * Math.pow(400, n)
    }
    const n = this.norms[0]
    return Math.min(8000, Math.max(20, noteHz(this.#live.note) * Math.pow(2, (n * 48 - 24) / 12)))
  })

  /** Cutoff as the knob sets it, before the modulators move it. */
  baseCutoffHz = $derived.by(() => {
    const values = this.#plugin.values
    if (!this.keyActive) return values[P.cutoff]
    return Math.min(8000, Math.max(20, noteHz(this.#live.note) * Math.pow(2, values[P.keyOffset] / 12)))
  })

  resonance = $derived.by(() => this.norms[1] * 0.992)
  stereo = $derived.by(() => this.norms[4] * 2 - 1)
  dampen = $derived.by(() => this.norms[5] * 2 - 1)
  rightHz = $derived.by(() => this.cutoffHz * Math.pow(2, -0.5 * this.stereo))

  /** Active EQ points. Band type is the parameter choice minus one, since choice 0 is Off. */
  bands = $derived.by(() => {
    const values = this.#plugin.values
    const bands: Band[] = []
    for (let slot = 0; slot < EQ_SLOTS; slot++) {
      const type = Math.round(values[eqParam(slot, "type")]) - 1
      if (type < 0) continue
      bands.push({
        slot,
        type,
        harmonic: values[eqParam(slot, "harmonic")],
        gain: values[eqParam(slot, "gain")],
        q: values[eqParam(slot, "q")],
      })
    }
    return bands
  })

  leftGain = $derived.by(() => loopGain(this.bands, this.resonance, this.dampen, this.cutoffHz))
  rightGain = $derived.by(() => loopGain(this.bands, this.resonance, this.dampen, this.rightHz))
}
