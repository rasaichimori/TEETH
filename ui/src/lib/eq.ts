import { EQ_SLOTS, eqParam } from "./params"
import type { Plugin } from "./plugin.svelte"
import type { Band } from "./response"
import type { Sound } from "./sound.svelte"

/** The response graph, inside its 1px border. */
export const GRAPH_WIDTH = 354
export const GRAPH_HEIGHT = 88
/** The plot sits 3px below the top and leaves room for axis labels underneath. */
export const PLOT_HEIGHT = GRAPH_HEIGHT - 20
export const PLOT_TOP = 3
export const MID = PLOT_TOP + PLOT_HEIGHT / 2
const AMP = PLOT_HEIGHT / 2
const GAIN_RANGE = 18
export const LOG_HARMONICS = Math.log(128)

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export const harmonicX = (h: number) => (GRAPH_WIDTH * Math.log(clamp(h, 0.5, 64) / 0.5)) / LOG_HARMONICS

export const xHarmonic = (x: number) => 0.5 * Math.exp((LOG_HARMONICS * clamp(x, 0, GRAPH_WIDTH)) / GRAPH_WIDTH)

export const gainY = (g: number) => MID - (clamp(g, -GAIN_RANGE, GAIN_RANGE) * AMP) / GAIN_RANGE

export const yGain = (y: number) =>
  Math.round(((MID - clamp(y, PLOT_TOP, PLOT_TOP + PLOT_HEIGHT)) * GAIN_RANGE * 10) / AMP) / 10

export const NOTCH = 3

export const pointY = (band: Band) => (band.type === NOTCH ? MID : gainY(band.gain))

export const freeSlot = (plugin: Plugin) => {
  for (let slot = 0; slot < EQ_SLOTS; slot++) if (Math.round(plugin.values[eqParam(slot, "type")]) === 0) return slot
  return -1
}

/** Fills the first free slot and returns it, or -1 when all six are in use. */
export const addBand = (plugin: Plugin, band: Omit<Band, "slot">) => {
  const slot = freeSlot(plugin)
  if (slot < 0) return -1
  plugin.edit([
    [eqParam(slot, "type"), band.type + 1],
    [eqParam(slot, "harmonic"), band.harmonic],
    [eqParam(slot, "gain"), band.gain],
    [eqParam(slot, "q"), band.q],
  ])
  return slot
}

/** A bell on the lowest tooth that has no point yet. */
export const addPoint = (plugin: Plugin, sound: Sound) => {
  const step = sound.sign > 0 ? 1 : 2
  let harmonic = sound.sign > 0 ? 2 : 3
  while (harmonic < 40 && sound.bands.some((b) => Math.abs(b.harmonic - harmonic) < 0.05)) harmonic += step
  return addBand(plugin, { type: 0, harmonic, gain: 4, q: 2 })
}

export const removeBand = (plugin: Plugin, slot: number) => plugin.edit([[eqParam(slot, "type"), 0]])
