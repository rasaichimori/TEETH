import table from "../../../parameters.json"

export type Curve = "linear" | "exponential" | "squared" | "cubed" | "sqrt" | "cbrt"

export type Parameter = {
  id: number
  name: string
  min: number
  max: number
  default: number
  step: number
  stepped: boolean
  curve: Curve
  choices: string[]
  unit: string
  label: string
  automatable: boolean
}

export const parameters = table as Parameter[]

export const P = {
  cutoff: 0,
  resonance: 1,
  drive: 2,
  mix: 3,
  stereo: 4,
  dampen: 5,
  gain: 6,
  feedback: 7,
  filterType: 8,
  keyTrack: 9,
  keyOffset: 10,
  attack: 11,
  decay: 12,
  sustain: 13,
  release: 14,
  attackCurve: 15,
  decayCurve: 16,
  releaseCurve: 17,
  lfoShape: 18,
  lfoSync: 19,
  lfoRate: 20,
  lfoDivision: 21,
} as const

/** Knob slots. 0–5 are the sound row, with mix at 3. 6 is the output gain. */
export const SLOT_COUNT = 7
export const SLOT_MIX = 3
export const SLOT_GAIN = 6
export const SLOT_PARAMS = [P.cutoff, P.resonance, P.drive, P.mix, P.stereo, P.dampen, P.gain]
export const SLOT_NAMES = ["Cutoff", "Resonance", "Drive", "Mix", "Stereo", "Dampen", "Gain"]
export const SLOT_LABELS = ["CUTOFF", "RES", "DRIVE", "MIX", "STEREO", "DAMPEN", "GAIN"]
/** Slots with modulation parameters. Mix has none. Gain is appended after the EQ block. */
export const MOD_SLOTS = [0, 1, 2, 4, 5, SLOT_GAIN]

export type ModSource = "env" | "lfo"

const MOD_BASE = 22
/** Kept after the EQ parameters so the ids already in projects stay where they are. */
const GAIN_MOD_BASE = 66
const EQ_BASE = 42
export const EQ_SLOTS = 6

export const modOnParam = (source: ModSource, slot: number) => {
  const base = slot === SLOT_GAIN ? GAIN_MOD_BASE : MOD_BASE + MOD_SLOTS.indexOf(slot) * 4
  return base + (source === "env" ? 0 : 2)
}

export const modAmountParam = (source: ModSource, slot: number) => modOnParam(source, slot) + 1

/** Amount a modulator gets the first time it is connected, when it has none yet. */
export const MOD_CONNECT_AMOUNT = 0.2

/** Turns a modulator on. A fresh connection with no amount starts at +0.2. */
export const connectChanges = (source: ModSource, slot: number, amount: number): [number, number][] => {
  const changes: [number, number][] = [[modOnParam(source, slot), 1]]
  if (amount === 0) changes.push([modAmountParam(source, slot), MOD_CONNECT_AMOUNT])
  return changes
}

export const eqParam = (slot: number, field: "type" | "harmonic" | "gain" | "q") =>
  EQ_BASE + slot * 4 + ["type", "harmonic", "gain", "q"].indexOf(field)

const CURVE_EXPONENTS: Record<Exclude<Curve, "exponential">, number> = {
  linear: 1,
  squared: 2,
  cubed: 3,
  sqrt: 0.5,
  cbrt: 1 / 3,
}
const EXPONENTIAL_MINIMUM = 0.00000001

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Same curves as the Studio host. */
export const normalize = (parameter: Parameter, value: number) => {
  if (parameter.curve === "exponential") {
    const minimum = parameter.min <= 0 ? EXPONENTIAL_MINIMUM : parameter.min
    return (Math.log(value) - Math.log(minimum)) / Math.log(parameter.max / minimum)
  }
  const span = parameter.max - parameter.min
  if (span === 0) return 0
  return Math.pow((value - parameter.min) / span, 1 / CURVE_EXPONENTS[parameter.curve])
}

export const denormalize = (parameter: Parameter, normalized: number) => {
  const minimum =
    parameter.curve === "exponential" && parameter.min <= 0 ? EXPONENTIAL_MINIMUM : parameter.min
  const value =
    parameter.curve === "exponential"
      ? Math.exp(Math.log(minimum) + normalized * Math.log(parameter.max / minimum))
      : minimum + Math.pow(normalized, CURVE_EXPONENTS[parameter.curve]) * (parameter.max - minimum)
  if (!parameter.stepped || parameter.step <= 0) return value
  const snapped = parameter.min + Math.round((value - parameter.min) / parameter.step) * parameter.step
  return Math.min(Math.max(snapped, parameter.min), parameter.max)
}
