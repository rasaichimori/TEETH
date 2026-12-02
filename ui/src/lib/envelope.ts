/** Curve amount ±1 maps to this exponent, in the DSP as well. */
export const CURVE_SHAPE = 6.36

export const curve = (shape: number, u: number) =>
  Math.abs(shape) < 0.001 ? u : (Math.exp(shape * u) - 1) / (Math.exp(shape) - 1)

export type Segment = { q: string; hx: number; hy: number; fr: number; ya: number; yb: number }

/** One curved envelope segment as path commands, plus the handle at its midpoint. */
export const segment = (xa: number, ya: number, xb: number, yb: number, amount: number): Segment => {
  const shape = amount * CURVE_SHAPE
  const parts: string[] = []
  for (let i = 1; i <= 32; i++) {
    const u = i / 32
    parts.push("L" + (xa + (xb - xa) * u).toFixed(1) + " " + (ya + (yb - ya) * curve(shape, u)).toFixed(1))
  }
  const fr = curve(shape, 0.5)
  return { q: parts.join(" "), hx: (xa + xb) / 2, hy: ya + (yb - ya) * fr, fr, ya, yb }
}

/** Inverse of the midpoint height, for dragging a curve handle. */
export const amountForMidpoint = (fraction: number) => {
  const fr = Math.max(0.04, Math.min(0.96, fraction))
  return Math.max(-1, Math.min(1, (2 * Math.log(1 / fr - 1)) / CURVE_SHAPE))
}
