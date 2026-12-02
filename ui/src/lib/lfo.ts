import { P, parameters } from "./params"

/** In LFO Shape choice order. */
export const SHAPE_LABELS = ["Sine", "Triangle", "Saw down", "Square", "S&H"]
export const SHAPE_SNH = 4

export const DIVISIONS = parameters[P.lfoDivision].choices
/** Quarter notes per cycle, matching DIVISION_BEATS in the DSP. */
const BEATS = [32, 16, 8, 4, 3, 2, 4 / 3, 1.5, 1, 2 / 3, 0.75, 0.5, 1 / 3, 0.375, 0.25, 1 / 6, 0.1875, 0.125, 1 / 12]

const STEPS = [0.62, -0.35, 0.88, 0.1, -0.72, 0.41, -0.15, 0.95, -0.55, 0.25, -0.85, 0.5]

const random = (i: number) => {
  const x = Math.sin((i + 1) * 12.9898) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}

export const lfoHz = (synced: boolean, rate: number, division: number, bpm: number) =>
  synced ? bpm / 60 / BEATS[Math.max(0, Math.min(BEATS.length - 1, division))] : rate

export const waveValue = (shape: number, p: number) => {
  const ph = p - Math.floor(p)
  if (shape === 0) return Math.sin(2 * Math.PI * p)
  if (shape === 1) return ph < 0.25 ? ph * 4 : ph < 0.75 ? 2 - ph * 4 : ph * 4 - 4
  if (shape === 2) return 1 - 2 * ph
  if (shape === 3) return ph < 0.5 ? 1 : -1
  return random(Math.floor(p))
}

export const wavePath = (W: number, H: number, shape: number, cycles: number) => {
  const m = H / 2
  const a = H * 0.38
  const n = Math.min(1200, Math.max(240, Math.ceil(cycles * 16)))
  const parts: string[] = []
  for (let i = 0; i <= n; i++) {
    const p = (i / n) * cycles
    const y = m - waveValue(shape, Math.min(p, cycles - 1e-6)) * a
    parts.push((i ? "L" : "M") + ((i / n) * W).toFixed(2) + " " + y.toFixed(1))
  }
  return parts.join(" ")
}

/** One cycle as a crisp icon for the shape buttons. */
export const shapeIcon = (W: number, H: number, shape: number) => {
  const m = H / 2
  const a = H * 0.38
  const f = (n: number) => n.toFixed(1)
  if (shape === 3) return `M0 ${f(m - a)} L${f(W / 2)} ${f(m - a)} L${f(W / 2)} ${f(m + a)} L${f(W)} ${f(m + a)}`
  if (shape === 2) return `M0 ${f(m - a)} L${f(W)} ${f(m + a)} L${f(W)} ${f(m - a)}`
  if (shape === SHAPE_SNH) {
    const parts: string[] = []
    for (let i = 0; i < 4; i++) {
      const y = f(m - STEPS[i] * a)
      parts.push((i ? "L" : "M") + f((i * W) / 4) + " " + y, "L" + f(((i + 1) * W) / 4) + " " + y)
    }
    return parts.join(" ")
  }
  const parts: string[] = []
  for (let i = 0; i <= 120; i++) {
    parts.push((i ? "L" : "M") + f((i / 120) * W) + " " + f(m - waveValue(shape, i / 120) * a))
  }
  return parts.join(" ")
}
