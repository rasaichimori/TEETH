import { half, roundedPath, type Point } from "./geometry"
import type { KnobBox, Layout } from "./layout.svelte"
import { SLOT_COUNT, SLOT_GAIN, type ModSource } from "./params"

export type Route = { d: string; end: Point }

export type Routes = { env: (Route | null)[]; lfo: (Route | null)[]; key: Route | null }

/** Gap between a modulator's bus and the row it runs along. */
const BUS_OFFSET = 6

/**
 * Cables as buses: envelope cables rise from the envelope panel to a bus
 * under the knob labels, LFO cables to a bus above the knobs. Lines from the
 * same modulator overlap until they turn off to their knob. Gain sits above
 * the mix knob, so its cable runs up the gap beside that column instead.
 */
const gainRoute = (knob: KnobBox, from: Point, busY: number, edge: "top" | "bottom"): Route => {
  const radius = (knob.knobBottom - knob.knobTop) / 2
  const laneX = half(knob.cx - radius - 8)
  const y = half(edge === "top" ? knob.top - 3 : knob.bottom + 3)
  const end: Point = [half(knob.cx), y]
  return { d: roundedPath([from, [from[0], busY], [laneX, busY], [laneX, y], end]), end }
}

export const busRoutes = (layout: Layout["anchors"], isOn: (source: ModSource, slot: number) => boolean): Routes => {
  const { knobs, env, lfo, key } = layout
  const routes: Routes = { env: Array(SLOT_COUNT).fill(null), lfo: Array(SLOT_COUNT).fill(null), key: null }
  const top = Math.min(...knobs.map((knob, slot) => (knob && slot !== SLOT_GAIN ? knob.top : Infinity)))
  if (env) {
    const [ex, ey] = [half(env[0]), env[1]]
    const busY = half(ey - BUS_OFFSET)
    knobs.forEach((k, slot) => {
      if (!k || !isOn("env", slot)) return
      if (slot === SLOT_GAIN) {
        routes.env[slot] = gainRoute(k, [ex, ey], busY, "bottom")
        return
      }
      const [kx, py] = [half(k.cx), k.bottom + 3]
      routes.env[slot] = { d: roundedPath([[ex, ey], [ex, busY], [kx, busY], [kx, py]]), end: [kx, py] }
    })
  }
  const cutoff = knobs[0]
  if (key && cutoff) {
    const radius = (cutoff.knobBottom - cutoff.knobTop) / 2
    const cy = half((cutoff.knobTop + cutoff.knobBottom) / 2)
    const px = Math.round((cutoff.cx - radius - 3) * 10) / 10
    const [kx, ky] = [key[0], half(key[1])]
    const mx = half((kx + px) / 2)
    const points: Point[] =
      Math.abs(ky - cy) < 0.6
        ? [[kx, cy], [px, cy]]
        : [[kx, ky], [mx, ky], [mx, cy], [px, cy]]
    routes.key = { d: roundedPath(points), end: [px, cy] }
  }
  if (lfo && Number.isFinite(top)) {
    const [lx, ly] = [half(lfo[0]), lfo[1]]
    const busY = half(top - BUS_OFFSET)
    knobs.forEach((k, slot) => {
      if (!k || !isOn("lfo", slot)) return
      if (slot === SLOT_GAIN) {
        routes.lfo[slot] = gainRoute(k, [lx, ly], busY, "top")
        return
      }
      const [kx, py] = [half(k.cx), k.top - 3]
      routes.lfo[slot] = { d: roundedPath([[lx, ly], [lx, busY], [kx, busY], [kx, py]]), end: [kx, py] }
    })
  }
  return routes
}
