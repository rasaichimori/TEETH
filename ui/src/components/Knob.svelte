<script lang="ts">
  import type { Snippet } from "svelte"
  import { getTeeth } from "../lib/context"
  import { pointerDrag } from "../lib/drag"
  import { arc } from "../lib/geometry"
  import type { ModRange } from "../lib/sound.svelte"

  type Props = {
    /** Tooltip key, unique per knob. */
    key: string
    label: string
    name: string
    size?: number
    width: number
    norm: number
    valueText: string
    bipolar?: boolean
    mod?: ModRange | null
    modColor?: string
    /** Drawn by the pointer and the value arc. Dragging still edits `norm`. */
    meter?: number | null
    /** Knob slot, so cables can find this dial. */
    slot?: number
    labelAbove?: boolean
    onchange: (norm: number) => void
    onstart?: () => void
    onend?: () => void
    /** Double-click returns the knob to its default. */
    onreset?: () => void
    oncontextmenu?: (event: MouseEvent) => void
    children?: Snippet
  }

  let {
    key,
    label,
    name,
    size = 32,
    width,
    norm,
    valueText,
    bipolar = false,
    mod = null,
    modColor = "transparent",
    meter = null,
    slot,
    labelAbove = false,
    onchange,
    onstart,
    onend,
    onreset,
    oncontextmenu,
    children,
  }: Props = $props()

  const { ui } = getTeeth()
  const inputId = $props.id()
  let hovered = false
  let dragging = false
  /** Set when the second press already reset, so the later dblclick does not reset again. */
  let resetOnPress = false

  const DRAG_PIXELS = 200
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  const angleOf = (n: number) => -135 + 270 * clamp(n)

  const c = $derived(size / 2)
  const r = $derived(c - 2)
  const body = $derived(c - 6)
  const angle = $derived(angleOf(norm))
  const drawn = $derived(angleOf(meter == null ? norm : meter))
  const track = $derived(arc(c, c, r, -135, 135))
  const value = $derived(
    bipolar ? (drawn < 0 ? arc(c, c, r, drawn, 0) : arc(c, c, r, 0, drawn)) : arc(c, c, r, -135, drawn),
  )
  const modArcs = $derived.by(() => {
    if (!mod) return null
    const rm = c + 1.5
    const now = angleOf(mod.value)
    return {
      now: now > angle ? arc(c, c, rm, angle, now) : arc(c, c, rm, now, angle),
      range: mod.hi - mod.lo > 0.002 ? arc(c, c, rm, angleOf(mod.lo), angleOf(mod.hi)) : "M0 0",
    }
  })
  const press = (event: PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    if (onreset && event.detail > 1) {
      resetOnPress = true
      onreset()
      return
    }
    resetOnPress = false
    const el = event.currentTarget as HTMLElement
    const scale = (el.getBoundingClientRect().height || size) / size
    const [y0, n0] = [event.clientY, clamp(norm)]
    dragging = true
    ui.tip = key
    onstart?.()
    pointerDrag(event, {
      move: (e) => onchange(clamp(n0 - (e.clientY - y0) / scale / DRAG_PIXELS)),
      end: () => {
        dragging = false
        onend?.()
        if (!hovered) ui.unhover(key)
      },
    })
  }

  const enter = () => {
    hovered = true
    ui.hover(key)
  }

  const leave = () => {
    hovered = false
    if (!dragging) ui.unhover(key)
  }

  const reset = (event: MouseEvent) => {
    if (!onreset) return
    event.preventDefault()
    if (resetOnPress) {
      resetOnPress = false
      return
    }
    onreset()
  }

  const fromInput = (event: Event) => {
    onstart?.()
    onchange(parseFloat((event.currentTarget as HTMLInputElement).value))
    onend?.()
  }
</script>

<div class="column" style:width="{width}px" role="group" aria-label={name} {oncontextmenu}>
  {#if labelAbove}
    <label for={inputId} class="kl">{label}</label>
  {/if}
  <div
    class="dial"
    style:width="{size}px"
    style:height="{size}px"
    data-knob={slot}
    role="presentation"
    onpointerdown={press}
    onpointerenter={enter}
    onpointerleave={leave}
    ondblclick={reset}
  >
    <svg width={size} height={size} viewBox="0 0 {size} {size}" aria-hidden="true">
      <path class="track" d={track} />
      <path class="value" d={value} />
      {#if modArcs}
        <path class="mod" d={modArcs.range} style:stroke={modColor} opacity="0.2" />
        <path class="mod" d={modArcs.now} style:stroke={modColor} opacity="0.45" />
      {/if}
      <circle class="body" cx={c} cy={c} r={body} />
      <line
        class="pointer"
        x1={c}
        y1={c - body + 2}
        x2={c}
        y2={c - body * 0.3}
        transform="rotate({drawn.toFixed(1)} {c} {c})"
      />
    </svg>
    <input
      id={inputId}
      class="kr"
      tabindex="-1"
      type="range"
      min="0"
      max="1"
      step="0.001"
      value={norm}
      onchange={fromInput}
      aria-label={onreset ? `${name}. Double-click to reset` : name}
      aria-valuetext={valueText}
    />
    {#if ui.tip === key}
      <span class="tip" aria-hidden="true">{valueText}</span>
    {/if}
  </div>
  {#if !labelAbove}
    <label for={inputId} class="kl">{label}</label>
  {/if}
  {@render children?.()}
</div>

<style>
  .column {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
  }

  .dial {
    position: relative;
    flex: none;
    cursor: ns-resize;
    touch-action: none;
  }

  svg {
    display: block;
    overflow: visible;
  }

  path {
    fill: none;
    stroke-linecap: round;
  }

  .track {
    stroke: var(--track, #36312b);
    stroke-width: 3;
  }

  .value {
    stroke: var(--acc, #f0141e);
    stroke-width: 3;
  }

  .mod {
    stroke-width: 1.25;
  }

  .body {
    fill: var(--knob, #1e1b18);
    stroke: var(--edge, #3a352f);
    stroke-width: 1;
  }

  .pointer {
    stroke: var(--ptr, #f3e9d2);
    stroke-width: 2;
    stroke-linecap: round;
  }

  .kr {
    appearance: none;
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    opacity: 0;
    pointer-events: none;
  }

  .tip {
    bottom: calc(100% + 3px);
    left: 50%;
    transform: translateX(-50%);
    line-height: 15px;
  }
</style>
