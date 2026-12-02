import { onRelease } from "./drag"
import { onFrame } from "./frame"
import { initialParams, sendToHost } from "./host"
import { clamp01, denormalize, normalize, parameters, type Parameter } from "./params"

const quantize = (parameter: Parameter, normalized: number) =>
  parameter.stepped ? normalize(parameter, denormalize(parameter, normalized)) : normalized

/** Parameter values in plugin units. Every edit is sent to the host as a normalized value. */
export class Plugin {
  values = $state(parameters.map((parameter) => parameter.default))
  /** 1 while a drag owns that parameter, so an echo from the host is ignored. */
  #gestures = new Uint8Array(parameters.length)
  /** Latest host value per parameter. `#dirty` marks the ones waiting for the next frame. */
  #queued = new Float64Array(parameters.length)
  #dirty = new Uint8Array(parameters.length)
  #ids: number[] = []

  constructor() {
    const stored = initialParams()
    if (!stored) return
    for (const parameter of parameters) {
      const value = stored[parameter.id] ?? stored[String(parameter.id)]
      if (typeof value === "number") this.values[parameter.id] = denormalize(parameter, clamp01(value))
    }
  }

  index = (id: number) => Math.round(this.values[id])

  on = (id: number) => this.values[id] >= 0.5

  normalized = (id: number) => clamp01(normalize(parameters[id], this.values[id]))

  setNormalized = (id: number, normalized: number) => {
    const parameter = parameters[id]
    const value = quantize(parameter, clamp01(normalized))
    this.values[id] = denormalize(parameter, value)
    sendToHost({ msg: "SPVFUI", paramIdx: id, value })
  }

  set = (id: number, value: number) => {
    const parameter = parameters[id]
    this.setNormalized(id, normalize(parameter, Math.min(parameter.max, Math.max(parameter.min, value))))
  }

  begin = (id: number) => {
    this.#gestures[id] = 1
    sendToHost({ msg: "BPCFUI", paramIdx: id })
  }

  end = (id: number) => {
    this.#gestures[id] = 0
    sendToHost({ msg: "EPCFUI", paramIdx: id })
  }

  /** Starts a gesture that ends when the press is released, for native range inputs. */
  hold = (id: number) => {
    this.begin(id)
    onRelease(() => this.end(id))
  }

  /** A complete edit for clicks and menu picks: gesture, value, gesture end. */
  edit = (changes: [id: number, value: number][]) => {
    for (const [id] of changes) this.begin(id)
    for (const [id, value] of changes) this.set(id, value)
    for (const [id] of changes) this.end(id)
  }

  reset = (id: number) => this.edit([[id, parameters[id].default]])

  fromHost = (id: number, normalized: number) => {
    const parameter = parameters[id]
    if (!parameter || this.#gestures[id] || !Number.isFinite(normalized)) return
    const value = denormalize(parameter, clamp01(normalized))
    const shown = this.#dirty[id] ? this.#queued[id] : this.values[id]
    if (Object.is(value, shown)) return
    if (!this.#dirty[id]) {
      this.#dirty[id] = 1
      this.#ids.push(id)
    }
    this.#queued[id] = value
    onFrame(this.#commit)
  }

  /** One paint for a burst of automation, instead of one per message. */
  #commit = () => {
    const ids = this.#ids
    for (let index = 0; index < ids.length; index++) {
      const id = ids[index]
      this.#dirty[id] = 0
      if (!this.#gestures[id]) this.values[id] = this.#queued[id]
    }
    ids.length = 0
  }
}
