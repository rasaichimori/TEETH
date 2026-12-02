import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { build } from "vite"

const root = path.dirname(fileURLToPath(import.meta.url))
const buildDir = path.join(root, "build")
const wasmPath = path.join(buildDir, "plugin.wasm")
const htmlPath = path.join(buildDir, "ui", "index.html")
const fmxPath = path.join(buildDir, "plugin.fmx")

const SPACE_ID = "7dc7a491-431e-45cb-93c8-b0e4e780f9c8"
const PARAMETER_BASE = 65_536
const TRANSPORT_PPQ = 66_056
const TRANSPORT_SPB = 66_072
const TRANSPORT_VALID = 66_104
const STATIC_BASE = 131_088
const LIVE_LEN = 16
const MAX_FMX_BYTES = 2_097_152

const parameters = JSON.parse(fs.readFileSync(path.join(root, "parameters.json"), "utf8"))
const byName = Object.fromEntries(parameters.map((parameter) => [parameter.name, parameter.id]))

const assertParameterTable = () => {
  parameters.forEach((parameter, index) => {
    if (parameter.id !== index) throw new Error(`parameter ${parameter.name} id is ${parameter.id}, expected ${index}`)
    if (typeof parameter.name !== "string" || parameter.name.length === 0) {
      throw new Error(`parameter ${index} is missing a name`)
    }
    if (!(parameter.min < parameter.max)) throw new Error(`parameter ${parameter.name} has an empty range`)
    if (parameter.default < parameter.min || parameter.default > parameter.max) {
      throw new Error(`parameter ${parameter.name} default is outside its range`)
    }
    if (parameter.curve === "exponential" && parameter.min <= 0) {
      throw new Error(`parameter ${parameter.name} is exponential but its range includes zero`)
    }
    if (parameter.choices.length > 0 && parameter.choices.length !== parameter.max - parameter.min + 1) {
      throw new Error(`parameter ${parameter.name} has ${parameter.choices.length} choices for its range`)
    }
  })
  if (PARAMETER_BASE + parameters.length * 4 > TRANSPORT_PPQ) {
    throw new Error(`${parameters.length} parameters overlap the transport block`)
  }
}

const number = (value) => (Number.isInteger(value) ? `${value}.0` : String(value))

/** The DSP reads ranges and defaults from the same table as the host. */
const writeParamsRs = () => {
  fs.mkdirSync(buildDir, { recursive: true })
  const rows = parameters.map((p) => `    (${number(p.min)}, ${number(p.max)}, ${number(p.default)}),`).join("\n")
  const source = `const PARAM_COUNT: usize = ${parameters.length};\nconst PARAMS: [(f32, f32, f32); PARAM_COUNT] = [\n${rows}\n];\n`
  fs.writeFileSync(path.join(buildDir, "params.rs"), source)
}

const compile = () => {
  const result = spawnSync(
    "rustc",
    [
      ...["--target", "wasm32-unknown-unknown", "--edition", "2021"],
      ...["--crate-type", "cdylib", "--crate-name", "teeth"],
      ...["-C", "opt-level=3", "-C", "panic=abort", "-C", "debuginfo=0", "-C", "strip=symbols"],
      ...["-C", "link-arg=--no-entry", "-C", "link-arg=--stack-first"],
      ...["-C", "link-arg=-z", "-C", "link-arg=stack-size=65536"],
      ...["-C", `link-arg=--global-base=${STATIC_BASE}`, "-C", "link-arg=--initial-memory=2097152"],
      ...["-C", "link-arg=--export=__stack_pointer"],
      ...["-o", wasmPath, path.join(root, "dsp", "plugin.rs")],
    ],
    { stdio: "inherit" },
  )
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const buildUi = async () => {
  await build({ configFile: path.join(root, "vite.config.ts"), logLevel: "warn" })
  return fs.readFileSync(htmlPath, "utf8")
}

/** Studio loads the interface offline under a strict CSP: everything has to be inline. */
const assertHtml = (html) => {
  if (/<script[^>]*\ssrc=/i.test(html)) throw new Error("ui still loads an external script")
  if (/<link[^>]*rel="stylesheet"/i.test(html)) throw new Error("ui still loads an external stylesheet")
  for (const [, css] of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (/url\((?!["']?data:)/i.test(css)) throw new Error("ui css references a non-inline url()")
  }
  if (/\s(?:src|href)=["']?(?:https?:)?\/\//i.test(html)) throw new Error("ui loads something from the network")
  for (const parameter of parameters) {
    if (!html.includes(parameter.name)) throw new Error(`ui is missing parameter ${parameter.name}`)
  }
}

const load = (wasm) => {
  const held = { exports: null }
  const exposed = {}
  const module = new WebAssembly.Module(wasm)
  const instance = new WebAssembly.Instance(module, {
    env: {
      hostExposeBuffer: (namePtr, nameLen, dataPtr, count) => {
        const name = new TextDecoder().decode(new Uint8Array(held.exports.memory.buffer, namePtr, nameLen))
        exposed[name] = { ptr: dataPtr, count }
        return 1
      },
      abort: () => {
        throw new Error("wasm aborted")
      },
    },
  })
  held.exports = instance.exports
  return { module, exports: instance.exports, exposed }
}

const assertWasm = (wasm) => {
  const { module, exports } = load(wasm)
  const imports = WebAssembly.Module.imports(module).map((entry) => `${entry.module}.${entry.name}`)
  const foreign = imports.filter((name) => name !== "env.hostExposeBuffer" && name !== "env.abort")
  if (foreign.length > 0) throw new Error(`forbidden wasm imports: ${foreign.join(", ")}`)
  const names = new Set(WebAssembly.Module.exports(module).map((entry) => entry.name))
  for (const name of ["memory", "init", "process", "reset", "getNumParams", "getAbiVersion", "noteOn", "noteOff"]) {
    if (!names.has(name)) throw new Error(`missing wasm export ${name}`)
  }
  if (exports.getAbiVersion() !== 1) throw new Error("abi is not 1")
  if (exports.__stack_pointer.value > PARAMETER_BASE) {
    throw new Error(`stack pointer starts at ${exports.__stack_pointer.value}`)
  }
  if (exports.getNumParams() !== parameters.length) {
    throw new Error(`parameter table ${parameters.length} drifted from the DSP (${exports.getNumParams()})`)
  }
}

const smoke = (wasm) => {
  const { exports, exposed } = load(wasm)
  exports.init(48_000)
  const live = exposed.live
  if (!live || live.count !== LIVE_LEN) throw new Error("live buffer was not exposed")
  if (live.ptr < STATIC_BASE) throw new Error(`live buffer overlaps host memory at ${live.ptr}`)

  // The host grows memory once after init and puts the audio buffers at the old end.
  const before = exports.memory.buffer.byteLength
  exports.memory.grow(1)
  const block = 4096 * 4
  const frames = 128
  const base = before
  const view = () => new DataView(exports.memory.buffer)
  const set = (name, value) => {
    if (!(name in byName)) throw new Error(`smoke test names unknown parameter ${name}`)
    view().setFloat32(PARAMETER_BASE + byName[name] * 4, value, true)
  }
  const transport = (ppq, valid) => {
    view().setFloat64(TRANSPORT_PPQ, ppq, true)
    view().setFloat64(TRANSPORT_SPB, 24_000, true)
    view().setInt32(TRANSPORT_VALID, valid ? 1 : 0, true)
  }
  const MOD_TARGETS = ["Cutoff", "Resonance", "Drive", "Stereo", "Dampen", "Gain"]
  /** Defaults with every modulation route off, so knobs stay where the test puts them. */
  const reset = () => {
    exports.init(48_000)
    parameters.forEach((parameter) => set(parameter.name, parameter.default))
    for (const target of MOD_TARGETS) {
      set(`Env ${target}`, 0)
      set(`LFO ${target}`, 0)
    }
    transport(0, false)
  }
  const liveView = () => Float32Array.from(new Float32Array(exports.memory.buffer, live.ptr, LIVE_LEN))
  const render = (blocks, fill) => {
    let last = null
    for (let blockIndex = 0; blockIndex < blocks; blockIndex += 1) {
      const inputL = new Float32Array(exports.memory.buffer, base, frames)
      const inputR = new Float32Array(exports.memory.buffer, base + block, frames)
      for (let index = 0; index < frames; index += 1) fill(blockIndex * frames + index, inputL, inputR, index)
      exports.process(base, base + block, base + block * 2, base + block * 3, frames)
      const outputL = new Float32Array(exports.memory.buffer, base + block * 2, frames)
      const outputR = new Float32Array(exports.memory.buffer, base + block * 3, frames)
      for (let index = 0; index < frames; index += 1) {
        if (!Number.isFinite(outputL[index]) || !Number.isFinite(outputR[index])) {
          throw new Error("process wrote a non-finite sample")
        }
      }
      last = { l: Float32Array.from(outputL), r: Float32Array.from(outputR), live: liveView() }
    }
    return last
  }
  const distance = (a, b) => {
    let sum = 0
    for (let index = 0; index < a.length; index += 1) sum += Math.abs(a[index] - b[index])
    return sum / a.length
  }
  const energy = (buffer) => Math.sqrt(buffer.reduce((sum, sample) => sum + sample * sample, 0) / buffer.length)
  const tone = (amp, freq) => (sample, l, r, index) => {
    const value = Math.sin((sample / 48_000) * Math.PI * 2 * freq) * amp
    l[index] = value
    r[index] = value
  }
  /** Broadband and repeatable, so every harmonic of the comb gets excited. */
  const noise = (amp) => (sample, l, r, index) => {
    const x = Math.sin((sample + 1) * 12.9898) * 43_758.5453
    const value = (x - Math.floor(x) - 0.5) * 2 * amp
    l[index] = value
    r[index] = value
  }
  const silence = (_sample, l, r, index) => {
    l[index] = 0
    r[index] = 0
  }
  /** Energy of the ringing tail after one impulse. */
  const tail = (blocks, skip) => {
    let total = 0
    for (let blockIndex = 0; blockIndex < blocks; blockIndex += 1) {
      const heard = render(1, (_sample, l, r, index) => {
        const impulse = blockIndex === 0 && index === 0 ? 1 : 0
        l[index] = impulse
        r[index] = impulse
      })
      if (blockIndex > skip) total += energy(heard.l)
    }
    return total
  }

  exports.process(0, 0, 0, 0, 0)

  reset()
  set("Mix", 0)
  set("Resonance", 0.99)
  set("Drive", 1)
  const dry = render(1, (_sample, l, r, index) => {
    l[index] = Math.sin(index / 6) * 0.8
    r[index] = Math.sin(index / 6) * 0.4
  })
  for (let index = 0; index < frames; index += 1) {
    const left = Math.sin(index / 6) * 0.8
    if (Math.abs(dry.l[index] - left) > 1e-5 || Math.abs(dry.r[index] - left / 2) > 1e-5) {
      throw new Error("mix 0 did not pass the dry signal")
    }
  }

  const cutoffCase = (cutoff) => {
    reset()
    set("Cutoff", cutoff)
    set("Resonance", 0.6)
    set("Mix", 1)
    return render(28, tone(0.28, 100))
  }
  if (distance(cutoffCase(140).l, cutoffCase(1800).l) < 0.02) throw new Error("cutoff did not change the comb")

  const resonanceCase = (resonance) => {
    reset()
    set("Cutoff", 280)
    set("Resonance", resonance)
    set("Drive", 0)
    set("Dampen", 0)
    set("Mix", 1)
    return tail(36, 6)
  }
  const openRes = resonanceCase(0.05)
  const hotRes = resonanceCase(0.93)
  if (!(hotRes > openRes * 1.4)) throw new Error(`resonance did not lengthen the comb (${openRes} vs ${hotRes})`)

  const driveCase = (drive) => {
    reset()
    set("Drive", drive)
    set("Resonance", 0.7)
    set("Mix", 1)
    return render(24, tone(0.45, 90))
  }
  if (distance(driveCase(0).l, driveCase(1).l) < 0.01) throw new Error("drive did not change the loop")

  const stereoCase = (stereo) => {
    reset()
    set("Stereo", stereo)
    set("Mix", 1)
    return render(24, tone(0.3, 130))
  }
  const centered = stereoCase(0)
  if (distance(centered.l, centered.r) > 1e-5) throw new Error("stereo 0 did not keep the channels together")
  for (const stereo of [-1, 1]) {
    const wide = stereoCase(stereo)
    if (distance(wide.l, wide.r) < 0.01) throw new Error(`stereo ${stereo} did not offset the channels`)
  }

  const dampCase = (dampen) => {
    reset()
    set("Dampen", dampen)
    set("Resonance", 0.94)
    set("Cutoff", 360)
    set("Drive", 0)
    set("Mix", 1)
    return tail(40, 8)
  }
  const open = dampCase(0)
  for (const dampen of [-1, 1]) {
    const damped = dampCase(dampen)
    if (!(open > damped * 1.25)) throw new Error(`dampen ${dampen} did not shorten the ring (${open} vs ${damped})`)
  }

  const typeNames = parameters[byName["Filter Type"]].choices
  const typeCase = (type, feedback) => {
    reset()
    set("Filter Type", type)
    set("Feedback", feedback)
    set("Mix", 1)
    return render(20, tone(0.3, 110))
  }
  for (const feedback of [0, 1]) {
    const heard = typeNames.map((_name, type) => typeCase(type, feedback).l)
    for (let a = 0; a < heard.length; a += 1) {
      for (let b = a + 1; b < heard.length; b += 1) {
        // Phaser 8 and 12 settle about 0.0004 apart on this sine, under the cutoff.
        if (distance(heard[a], heard[b]) < 2e-4) {
          throw new Error(`${typeNames[a]} and ${typeNames[b]} sound the same (feedback ${feedback})`)
        }
      }
    }
  }
  if (distance(typeCase(0, 0).l, typeCase(0, 1).l) < 0.01) throw new Error("feedback polarity did nothing")

  const eqCase = (type, gain) => {
    reset()
    for (let slot = 1; slot <= 6; slot += 1) set(`EQ ${slot} Type`, 0)
    set("EQ 1 Type", type)
    set("EQ 1 Harmonic", 3)
    set("EQ 1 Gain", gain)
    set("Resonance", 0.9)
    set("Mix", 1)
    return render(28, noise(0.3))
  }
  const flat = eqCase(0, 0)
  for (const [type, gain] of [[1, 18], [2, -18], [3, 18], [4, 0]]) {
    if (distance(flat.l, eqCase(type, gain).l) < 1e-3) throw new Error(`EQ type ${type} did not change the comb`)
  }

  const gainCase = (gain) => {
    reset()
    set("Gain", gain)
    set("Mix", 0)
    return render(4, tone(0.5, 200))
  }
  const quiet = energy(gainCase(-24).l)
  const unity = energy(gainCase(0).l)
  if (!(quiet < unity * 0.1)) throw new Error(`gain -24 dB did not attenuate (${quiet} vs ${unity})`)

  const gainModCase = () => {
    reset()
    set("Mix", 0)
    set("Gain", 0)
    set("Attack", 1)
    set("Sustain", 1)
    exports.noteOn(60, 100)
    return energy(render(6, tone(0.05, 200)).l)
  }
  const plainGain = gainModCase()
  reset()
  set("Mix", 0)
  set("Gain", 0)
  set("Env Gain", 1)
  set("Env Gain Amount", 1)
  set("Attack", 1)
  set("Sustain", 1)
  exports.noteOn(60, 100)
  const liftedGain = energy(render(6, tone(0.05, 200)).l)
  if (!(liftedGain > plainGain * 4)) {
    throw new Error(`the envelope did not raise the output gain (${plainGain} vs ${liftedGain})`)
  }

  reset()
  set("Key Track", 1)
  exports.noteOn(69, 100)
  const a4 = render(2, silence)
  if (Math.abs(a4.live[13] - 440) > 1) throw new Error(`key tracking put A4 at ${a4.live[13]} Hz`)
  if (a4.live[5] !== 69 || a4.live[6] !== 1) throw new Error("the held note was not reported")
  set("Key Offset", 12)
  if (Math.abs(render(1, silence).live[13] - 880) > 2) throw new Error("key offset did not shift the cutoff")
  const keyCase = (note) => {
    reset()
    set("Key Track", 1)
    set("Mix", 1)
    exports.noteOn(note, 100)
    return render(24, tone(0.3, 90))
  }
  if (distance(keyCase(48).l, keyCase(72).l) < 0.01) throw new Error("the played note did not move the comb")
  reset()
  exports.noteOn(60, 100)
  exports.noteOn(64, 100)
  exports.noteOff(64)
  if (render(1, silence).live[5] !== 60) throw new Error("releasing a note did not fall back to the held one")
  exports.noteOn(60, 0)
  const releasedNote = render(1, silence)
  if (releasedNote.live[6] !== 0 || releasedNote.live[5] !== -1) {
    throw new Error("velocity 0 did not clear the note")
  }

  reset()
  set("Attack", 1)
  set("Sustain", 1)
  set("Key Track", 1)
  if (render(3, silence).live[0] > 0.02) throw new Error("envelope rose on silence")
  const opened = render(4, tone(0.55, 80))
  if (opened.live[0] > 0.02 || opened.live[1] !== 0) {
    throw new Error(`envelope opened without a note (stage ${opened.live[1]}, level ${opened.live[0]})`)
  }
  if (opened.live[5] !== -1) throw new Error(`a key was reported without a note (${opened.live[5]})`)
  if (Math.abs(opened.live[13] - parameters[byName.Cutoff].default) > 1) {
    throw new Error(`key tracking without a note put cutoff at ${opened.live[13]} Hz`)
  }

  reset()
  set("Attack", 1)
  set("Decay", 5)
  set("Sustain", 0.5)
  set("Release", 5)
  exports.noteOn(60, 100)
  const sustained = render(20, silence)
  if (sustained.live[1] !== 3 || Math.abs(sustained.live[0] - 0.5) > 0.02) {
    throw new Error(`a held note did not reach sustain (stage ${sustained.live[1]}, level ${sustained.live[0]})`)
  }
  exports.noteOff(60)
  if (render(1, tone(0.8, 200)).live[1] !== 4) throw new Error("note off did not release the envelope")
  const finished = render(40, tone(0.8, 200))
  if (finished.live[0] > 0.01 || finished.live[1] !== 0 || finished.live[5] !== -1) {
    throw new Error("the envelope did not finish releasing")
  }

  reset()
  set("Env Cutoff", 1)
  set("Env Cutoff Amount", 0.5)
  set("Attack", 1)
  set("Sustain", 1)
  const cutoffBase = Math.log(parameters[byName.Cutoff].default / 20) / Math.log(400)
  const idlePush = render(6, tone(0.55, 80))
  if (Math.abs(idlePush.live[7] - cutoffBase) > 0.01) throw new Error("the envelope pushed cutoff without a note")
  exports.noteOn(60, 100)
  const pushed = render(6, silence)
  if (Math.abs(pushed.live[7] - (cutoffBase + 0.5 * pushed.live[0])) > 0.01) {
    throw new Error("the envelope did not push the cutoff by its amount")
  }

  const lfoCase = (amount) => {
    reset()
    set("LFO Cutoff", amount === 0 ? 0 : 1)
    set("LFO Cutoff Amount", amount)
    set("LFO Shape", 2)
    set("LFO Rate", 8)
    set("Mix", 1)
    return render(36, noise(0.3))
  }
  const still = lfoCase(0)
  const swept = lfoCase(1)
  // The cutoff is set once per 32-sample sub-block; the LFO value is reported at the block's end.
  if (Math.abs(swept.live[7] - Math.min(1, Math.max(0, cutoffBase + swept.live[3]))) > 0.02) {
    throw new Error("the LFO did not push the cutoff by its amount")
  }
  if (distance(still.l, swept.l) < 0.02) throw new Error("the LFO did not move the comb")

  reset()
  set("LFO Sync", 1)
  set("LFO Division", parameters[byName["LFO Division"]].choices.indexOf("1/4"))
  set("LFO Shape", 0)
  transport(0, true)
  const phaseStart = render(1, silence)
  transport(0.25, true)
  const phasePeak = render(1, silence)
  if (Math.abs(phaseStart.live[3]) > 0.15) throw new Error(`synced LFO did not start near zero (${phaseStart.live[3]})`)
  if (phasePeak.live[3] < 0.9) throw new Error(`synced LFO did not follow the transport (${phasePeak.live[3]})`)

  const settled = (mutate) => {
    reset()
    mutate()
    return render(8, tone(0.25, 100))
  }
  const fallback = settled(() => {})
  for (const name of ["Cutoff", "Resonance", "Filter Type", "EQ 1 Harmonic"]) {
    const broken = settled(() => set(name, Number.NaN))
    if (distance(fallback.l, broken.l) > 1e-4) throw new Error(`a NaN ${name} did not fall back to the default`)
  }

  reset()
  set("Resonance", 0.992)
  set("Drive", 1)
  set("Mix", 1)
  set("Gain", 24)
  for (let type = 0; type < typeNames.length; type += 1) {
    set("Filter Type", type)
    const hot = render(20, tone(0.9, 90))
    const peak = Math.max(...hot.l.map(Math.abs), ...hot.r.map(Math.abs))
    if (peak > 1.02) throw new Error(`${typeNames[type]} peaked at ${peak}`)
    if (!(hot.live[14] > 0) || !(hot.live[15] > 0)) throw new Error("meters did not follow the audio")
  }

  // The host calls reset() when the transport stops. It has to clear a ringing tail,
  // drop held notes, and match a freshly initialized instance on the same parameters.
  reset()
  set("Resonance", 0.95)
  set("Mix", 1)
  set("Cutoff", 300)
  exports.noteOn(60, 100)
  const excited = render(12, tone(0.6, 180))
  if (energy(excited.l) < 0.02) throw new Error("expected the comb to ring before reset")
  exports.reset()
  const cleared = render(4, silence)
  if (energy(cleared.l) > 1e-4 || energy(cleared.r) > 1e-4) throw new Error("reset left a tail")
  if (cleared.live[5] !== -1 || cleared.live[6] !== 0) throw new Error("reset left a held note")
  reset()
  set("Resonance", 0.95)
  set("Mix", 1)
  set("Cutoff", 300)
  const fresh = render(4, silence)
  if (distance(cleared.l, fresh.l) > 1e-5 || distance(cleared.r, fresh.r) > 1e-5) {
    throw new Error("reset did not sound like a fresh instance")
  }

  if (exports.memory.buffer.byteLength !== before + 65_536) throw new Error("process grew memory")
}

assertParameterTable()
writeParamsRs()
compile()
const html = await buildUi()
assertHtml(html)
const wasm = fs.readFileSync(wasmPath)
assertWasm(wasm)
smoke(wasm)
const fmx = JSON.stringify({
  version: "1.0.0",
  versionId: randomUUID(),
  spaceId: SPACE_ID,
  spaceVersion: 1,
  name: "TEETH",
  type: "vst_effect",
  html: gzipSync(html, { level: 9 }).toString("base64"),
  wasm: gzipSync(wasm, { level: 9 }).toString("base64"),
  metadata: JSON.stringify({ params: parameters }),
  signature: "",
})
if (Buffer.byteLength(fmx) > MAX_FMX_BYTES) throw new Error("fmx is larger than 2 MB")
fs.writeFileSync(fmxPath, fmx)
console.log(
  `wrote ${path.relative(root, fmxPath)} (${Buffer.byteLength(fmx)} bytes; wasm ${wasm.length}, html ${html.length})`,
)
