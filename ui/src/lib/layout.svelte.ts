import type { Point } from "./geometry"
import { SLOT_COUNT, SLOT_MIX } from "./params"

/** A knob in artboard coordinates: centre x, its column's top and bottom, and the dial's top and bottom. */
export type KnobBox = { cx: number; top: number; bottom: number; knobTop: number; knobBottom: number }

type Anchors = {
  env: Point | null
  lfo: Point | null
  key: Point | null
  envHandle: Point | null
  lfoHandle: Point | null
  knobs: (KnobBox | null)[]
}

const ANCHORS = ["env", "lfo", "key", "envHandle", "lfoHandle"] as const

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Where the cable endpoints sit, measured from the DOM in unscaled artboard
 * pixels. Elements opt in with data-anchor, and knobs with data-knob.
 */
export class Layout {
  anchors = $state.raw<Anchors>({ env: null, lfo: null, key: null, envHandle: null, lfoHandle: null, knobs: [] })
  #root: HTMLElement | null = null
  #key = ""

  get scale() {
    const root = this.#root
    if (!root) return 1
    return root.getBoundingClientRect().width / (root.offsetWidth || 1) || 1
  }

  toLocal = (clientX: number, clientY: number): Point => {
    const root = this.#root
    if (!root) return [clientX, clientY]
    const rect = root.getBoundingClientRect()
    const scale = this.scale
    return [(clientX - rect.left) / scale, (clientY - rect.top) / scale]
  }

  attach = (root: HTMLElement) => {
    this.#root = root
    const observer = new ResizeObserver(this.measure)
    observer.observe(root)
    document.fonts?.ready.then(this.measure)
    const frame = requestAnimationFrame(this.measure)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      this.#root = null
    }
  }

  measure = () => {
    const root = this.#root
    if (!root) return
    const origin = root.getBoundingClientRect()
    const scale = origin.width / (root.offsetWidth || 1)
    if (!scale) return
    const box = (el: Element) => {
      const r = el.getBoundingClientRect()
      return {
        left: (r.left - origin.left) / scale,
        top: (r.top - origin.top) / scale,
        right: (r.right - origin.left) / scale,
        bottom: (r.bottom - origin.top) / scale,
      }
    }
    const point = (name: string): Point | null => {
      const el = root.querySelector(`[data-anchor="${name}"]`)
      if (!el) return null
      const b = box(el)
      return [round1((b.left + b.right) / 2), round1((b.top + b.bottom) / 2)]
    }
    const knobs = Array.from({ length: SLOT_COUNT }, (_, slot): KnobBox | null => {
      if (slot === SLOT_MIX) return null
      const dial = root.querySelector(`[data-knob="${slot}"]`)
      const column = dial?.parentElement
      if (!dial || !column) return null
      const k = box(dial)
      const c = box(column)
      return {
        cx: round1((k.left + k.right) / 2),
        top: round1(c.top),
        bottom: round1(c.bottom),
        knobTop: round1(k.top),
        knobBottom: round1(k.bottom),
      }
    })
    const next = Object.fromEntries(ANCHORS.map((name) => [name, point(name)])) as Omit<Anchors, "knobs">
    const anchors = { ...next, knobs }
    const key = JSON.stringify(anchors)
    if (key === this.#key) return
    this.#key = key
    this.anchors = anchors
  }
}
