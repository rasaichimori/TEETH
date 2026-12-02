export const hz = (f: number) =>
  f < 1000 ? (f < 100 ? f.toFixed(1) : String(Math.round(f))) + " Hz" : (f / 1000).toFixed(2) + " kHz"

export const ms = (t: number) =>
  t < 1000 ? (t < 10 ? t.toFixed(1) : String(Math.round(t))) + " ms" : (t / 1000).toFixed(2) + " s"

export const bipolar = (x: number) => (x > 0.004 ? "+" : x < -0.004 ? "−" : "") + Math.abs(x).toFixed(2)

export const curveText = (c: number) => (Math.abs(c) < 0.005 ? "linear" : bipolar(c))

export const gainText = (g: number) => (g > 0.04 ? "+" : g < -0.04 ? "−" : "") + Math.abs(g).toFixed(1) + " dB"

export const outputGainText = (g: number) =>
  Math.abs(g) < 0.05 ? "0.0 dB" : (g > 0 ? "+" : "−") + Math.abs(g).toFixed(1) + " dB"

export const harmonicText = (h: number) =>
  Math.abs(h - Math.round(h)) < 0.005 ? String(Math.round(h)) : h.toFixed(2)

export const semitoneText = (st: number) => {
  const v = Math.round(st)
  return v === 0 ? "0 st" : (v > 0 ? "+" : "−") + Math.abs(v) + " st"
}

export const stereoText = (s: number) => (Math.abs(s) < 0.005 ? "mono" : bipolar(s))

export const dampenText = (d: number) => (Math.abs(d) < 0.005 ? "open" : bipolar(d) + (d > 0 ? " dark" : " thin"))

const NOTE_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"]

export const noteName = (note: number) => NOTE_NAMES[note % 12] + (Math.floor(note / 12) - 2)

export const noteHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12)
