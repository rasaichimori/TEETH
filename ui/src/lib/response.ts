/**
 * Magnitude responses for the graph. They follow the structures in the DSP:
 * the loop gain at each frequency is the resonance, shaped by dampen and the
 * harmonic EQ.
 */

type Kind = "comb" | "comb2" | "chord" | "notch" | "flg" | "flg2" | "ph" | "scream"

export type FilterType = { name: string; group: number; kind: Kind; allpasses: number; lo: number; hi: number }

export const FILTER_GROUPS = ["COMB", "FLANGE", "PHASER", "SCREAM"]

/** In Filter Type choice order. lo/hi are the dB range the graph shows. */
export const FILTER_TYPES: FilterType[] = [
  { name: "Comb", group: 0, kind: "comb", allpasses: 0, lo: -8, hi: 46 },
  { name: "Comb 2", group: 0, kind: "comb2", allpasses: 0, lo: -8, hi: 46 },
  { name: "Comb Chord", group: 0, kind: "chord", allpasses: 0, lo: -14, hi: 40 },
  { name: "Comb Notch", group: 0, kind: "notch", allpasses: 0, lo: -46, hi: 8 },
  { name: "Flanger", group: 1, kind: "flg", allpasses: 0, lo: -22, hi: 38 },
  { name: "Flanger 2", group: 1, kind: "flg2", allpasses: 0, lo: -22, hi: 38 },
  { name: "Phaser 4", group: 2, kind: "ph", allpasses: 4, lo: -30, hi: 24 },
  { name: "Phaser 8", group: 2, kind: "ph", allpasses: 8, lo: -30, hi: 24 },
  { name: "Phaser 12", group: 2, kind: "ph", allpasses: 12, lo: -30, hi: 24 },
  { name: "Scream", group: 3, kind: "scream", allpasses: 0, lo: -48, hi: 18 },
]

const CHORD = [1, 1.25, 1.5]

const softened = (e: number) => Math.max(0, 1 - (1 - e) * 1.6)

/**
 * Cycles of delay at the cutoff. In-phase feedback (s > 0) is one cycle and
 * rings every harmonic. Out-of-phase feedback is half a cycle, so the odd
 * harmonics ring and the first peak is the cutoff.
 */
const delayCycles = (s: number) => (s > 0 ? 1 : 0.5)

/** dB response of filter type t at f, for cutoff f0, loop gain e and feedback sign s. */
const response = (t: FilterType, f: number, f0: number, e: number, s: number) => {
  if (t.kind === "scream") {
    // Low-pass magnitude. Damping k = 2 − 1.85 e, so e is the resonance.
    const k = Math.max(0.05, 2 - 1.85 * Math.min(0.992, Math.max(0, e)))
    const r = f / Math.max(1e-3, f0)
    const flat = 1 - r * r
    return -10 * Math.log10(Math.max(1e-12, flat * flat + k * r * (k * r)))
  }
  if (t.kind === "ph") {
    const tune = s > 0 ? f0 : f0 / Math.tan(Math.PI / (2 * t.allpasses))
    const ph = -2 * t.allpasses * Math.atan(f / tune)
    const [ar, ai] = [Math.cos(ph), Math.sin(ph)]
    const g = s * e * 0.9
    const [dr, di] = [1 - g * ar, -g * ai]
    const dd = dr * dr + di * di
    const wr = (ar * dr + ai * di) / dd
    const wi = (ai * dr - ar * di) / dd
    const [hr, hi] = [(1 + wr) / 2, wi / 2]
    return 10 * Math.log10(Math.max(1e-9, hr * hr + hi * hi))
  }
  if (t.kind === "chord") {
    let [sr, si] = [0, 0]
    for (const ratio of CHORD) {
      const th = (2 * Math.PI * f * delayCycles(s)) / (f0 * ratio)
      const a = s * e
      const [xr, xi] = [1 - a * Math.cos(th), a * Math.sin(th)]
      const xd = xr * xr + xi * xi
      sr += xr / xd
      si -= xi / xd
    }
    sr /= 3
    si /= 3
    return 10 * Math.log10(Math.max(1e-9, sr * sr + si * si))
  }
  const c = Math.cos((2 * Math.PI * f * delayCycles(s)) / f0)
  const ee = t.kind === "comb2" || t.kind === "flg2" ? softened(e) : e
  const den = Math.max(1e-9, 1 - 2 * s * ee * c + ee * ee)
  if (t.kind === "comb") return -10 * Math.log10(den)
  if (t.kind === "comb2") return -20 * Math.log10(den)
  if (t.kind === "notch") {
    const kk = (1 + e) / 2
    return 10 * Math.log10(Math.max(1e-9, ((2 - 2 * s * c) / den) * kk * kk))
  }
  const fl = 10 * Math.log10(Math.max(1e-9, (2 + 2 * s * c) / 4 / den))
  return t.kind === "flg2" ? 2 * fl : fl
}

/** [min, max] dB when one pixel spans many teeth, or null to sample instead. */
const envelopeBounds = (t: FilterType, e: number): [number, number] | null => {
  if (t.kind === "comb") return [-20 * Math.log10(1 + e), -20 * Math.log10(1 - e)]
  if (t.kind === "comb2") {
    const f2 = softened(e)
    return [-40 * Math.log10(1 + f2), -40 * Math.log10(1 - f2)]
  }
  if (t.kind === "chord") return [-12, 20 * Math.log10(1 / (1 - e) / 3 + 0.66)]
  if (t.kind === "notch") return [-90, 0]
  if (t.kind === "flg") return [-90, -20 * Math.log10(1 - e)]
  if (t.kind === "flg2") return [-90, -40 * Math.log10(1 - softened(e))]
  return null
}

/** EQ point. type: 0 bell, 1 low shelf, 2 high shelf, 3 notch. harmonic is a multiple of the cutoff. */
export type Band = { slot: number; type: number; harmonic: number; gain: number; q: number }

/** Dampen as the DSP's one-pole: positive is a lowpass from 20 kHz down to 400 Hz, negative a highpass up to 1 kHz. */
const dampenGain = (f: number, g: number, d: number) => {
  if (d > 0.001) {
    const r = f / (20000 * Math.pow(0.02, d))
    return g / Math.sqrt(1 + r * r)
  }
  if (d < -0.001) {
    const q = f / (20 * Math.pow(50, -d))
    return (g * q) / Math.sqrt(1 + q * q)
  }
  return g
}

export const eqDb = (bands: Band[], f: number, f0: number) => {
  let sum = 0
  for (const b of bands) {
    const t = Math.log(f / (b.harmonic * f0)) / Math.LN2
    if (b.type === 0) {
      const sg = 0.6 / b.q
      sum += b.gain * Math.exp((-t * t) / (2 * sg * sg))
    } else if (b.type === 1) {
      sum += b.gain / (1 + Math.exp(Math.max(-50, Math.min(50, 4 * b.q * t))))
    } else if (b.type === 2) {
      sum += b.gain / (1 + Math.exp(Math.max(-50, Math.min(50, -4 * b.q * t))))
    } else {
      const sg = 0.25 / b.q
      sum -= 30 * Math.exp((-t * t) / (2 * sg * sg))
    }
  }
  return sum
}

export type LoopGain = (f: number) => number

/** EQ in dB scales how long each harmonic rings: the loop gain becomes e^(1/m). */
export const loopGain =
  (bands: Band[], res: number, dampen: number, f0: number): LoopGain =>
  (f) => {
    const e = dampenGain(f, res, dampen)
    if (e <= 0) return 0
    const m = Math.pow(10, eqDb(bands, f, f0) / 20)
    return Math.min(0.998, Math.pow(e, 1 / m))
  }

const yAt = (v: number, H: number, lo: number, hi: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  return (H - t * H).toFixed(1)
}

type CombOptions = {
  width: number
  height: number
  f0: number
  gain: LoopGain
  sign: number
  type: FilterType
  fmin?: number
  logRange?: number
}

/**
 * Log-frequency response as a min/max stroke per pixel column, so dense
 * teeth read as a band instead of aliasing.
 */
export const combPath = ({ width, height, f0, gain, sign, type, fmin = 20, logRange = Math.log(1000) }: CombOptions) => {
  const ratios = type.kind === "chord" ? CHORD : [1]
  const phaser = type.kind === "ph"
  const parts: string[] = []
  for (let x = 0; x < width; x++) {
    const fa = fmin * Math.exp((logRange * x) / width)
    const fb = fmin * Math.exp((logRange * (x + 1)) / width)
    let [mx, mn] = [-1e9, 1e9]
    const bounds = phaser ? null : envelopeBounds(type, gain(fa))
    if (bounds && fb - fa >= f0) {
      ;[mn, mx] = bounds
    } else {
      const samples = phaser ? 6 : 4
      for (let j = 0; j <= samples; j++) {
        const ff = fa + ((fb - fa) * j) / samples
        const v = response(type, ff, f0, gain(ff), sign)
        mx = Math.max(mx, v)
        mn = Math.min(mn, v)
      }
      if (!phaser) {
        for (const ratio of ratios) {
          const bf = ratio * f0
          const peak = Math.ceil(fa / bf) * bf
          const trough = (Math.ceil(fa / bf - 0.5) + 0.5) * bf
          for (const p of [peak, trough]) {
            if (p > fb) continue
            const v = response(type, p, f0, gain(p), sign)
            mx = Math.max(mx, v)
            mn = Math.min(mn, v)
          }
        }
      }
    }
    const [a, b] = [yAt(mn, height, type.lo, type.hi), yAt(mx, height, type.lo, type.hi)]
    if (x % 2) parts.push(x + " " + b, x + " " + a)
    else parts.push(x + " " + a, x + " " + b)
  }
  return "M" + parts.join(" L")
}

/** Snaps a dragged harmonic onto a tooth: odd harmonics for positive feedback, every harmonic for inverse. */
export const snapHarmonic = (h: number, sign: number) => {
  const target = sign > 0 ? Math.max(1, Math.round(h)) : Math.max(1, 2 * Math.round((h - 1) / 2) + 1)
  return Math.abs(Math.log(h / target) / Math.LN2) < 0.05 ? target : h
}
