<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { pointerDrag } from "../lib/drag"
  import {
    addBand,
    GRAPH_HEIGHT,
    GRAPH_WIDTH,
    harmonicX,
    MID,
    NOTCH,
    pointY,
    removeBand,
    xHarmonic,
    yGain,
  } from "../lib/eq"
  import { gainText, harmonicText, hz } from "../lib/format"
  import { eqParam } from "../lib/params"
  import { snapHarmonic } from "../lib/response"

  const { plugin, sound, ui } = getTeeth()

  const W = GRAPH_WIDTH
  const TYPE_NAMES = ["bell", "low shelf", "high shelf", "notch"]
  const TYPE_BUTTONS = [
    { label: "Bell", icon: "M1 9 Q5 9 8 2 Q11 9 15 9" },
    { label: "Low shelf", icon: "M1 3 L5 3 L10 8 L15 8" },
    { label: "High shelf", icon: "M1 8 L6 8 L11 3 L15 3" },
    { label: "Notch", icon: "M1 3 L6 3 L8 9 L10 3 L15 3" },
  ]

  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

  const points = $derived(sound.bands.map((band) => ({ band, x: harmonicX(band.harmonic), y: pointY(band) })))
  const find = (slot: number) => points.find((point) => point.band.slot === slot)
  const tipPoint = $derived(ui.deleting < 0 ? find(ui.pointTip) : undefined)
  const selected = $derived(!ui.draggingPoint && ui.deleting < 0 ? find(ui.selected) : undefined)
  const deleting = $derived(find(ui.deleting))

  let hovered = -1

  const pointLabel = (slot: number) => {
    const point = find(slot)
    if (!point) return ""
    const { band } = point
    const gain = band.type === NOTCH ? "" : ", " + gainText(band.gain)
    return `EQ point ${slot + 1}: ${TYPE_NAMES[band.type]} at harmonic ${harmonicText(band.harmonic)}${gain}. Double-click or press Backspace to delete`
  }

  const DOUBLE_CLICK_MS = 400
  let opened = { slot: -1, at: 0 }
  /** The click that removes a point can land on the graph underneath. */
  let ignoreGraphUntil = 0
  /** The click that finishes a double-click must not deselect the point it just added. */
  let eatClick = false
  /** The second press already added the point, so the later dblclick must not add another. */
  let placed = false
  let graphDown = { at: 0, x: 0, y: 0 }

  const remove = (slot: number) => {
    removeBand(plugin, slot)
    ui.deleting = -1
    ui.selected = -1
    ui.pointTip = -1
    opened = { slot: -1, at: 0 }
  }

  const frameOf = (event: Event) => (event.currentTarget as HTMLElement).parentElement?.getBoundingClientRect()

  const locate = (rect: DOMRect, clientX: number, clientY: number) => {
    const scale = rect.width / (W + 2)
    return {
      x: clamp((clientX - rect.left) / scale - 1, 0, W),
      y: (clientY - rect.top) / scale - 1,
    }
  }

  const track = (event: PointerEvent, slot: number, rect: DOMRect) => {
    const ids = [eqParam(slot, "harmonic"), eqParam(slot, "gain")]
    let dragging = false
    pointerDrag(event, {
      move: (e) => {
        if (!dragging) {
          dragging = true
          ids.forEach((id) => plugin.begin(id))
          ui.draggingPoint = true
        }
        const { x, y } = locate(rect, e.clientX, e.clientY)
        plugin.set(ids[0], snapHarmonic(xHarmonic(x), sound.sign))
        if (Math.round(plugin.values[eqParam(slot, "type")]) - 1 !== NOTCH) plugin.set(ids[1], yGain(y))
      },
      end: () => {
        if (dragging) {
          ids.forEach((id) => plugin.end(id))
          opened = { slot: -1, at: 0 }
        }
        ui.draggingPoint = false
        if (hovered !== slot) ui.pointTip = -1
      },
    })
  }

  const press = (event: PointerEvent, slot: number) => {
    if (event.button !== 0) return
    event.preventDefault()
    graphDown = { at: 0, x: 0, y: 0 }
    placed = false
    const now = event.timeStamp
    if (opened.slot === slot && now - opened.at < DOUBLE_CLICK_MS) {
      ignoreGraphUntil = performance.now() + 500
      remove(slot)
      return
    }
    opened = { slot, at: now }
    const rect = frameOf(event)
    if (!rect) return
    ui.selected = slot
    ui.deleting = -1
    ui.pointTip = slot
    track(event, slot, rect)
  }

  const enter = (slot: number) => {
    hovered = slot
    ui.pointTip = slot
  }

  const leave = (slot: number) => {
    hovered = -1
    if (!ui.draggingPoint && ui.pointTip === slot) ui.pointTip = -1
  }

  const openDelete = (event: MouseEvent, slot: number) => {
    event.preventDefault()
    ui.menu = -1
    ui.filterMenu = false
    ui.deleting = slot
    ui.selected = slot
    ui.draggingPoint = false
    ui.pointTip = -1
  }

  const deselect = (event: MouseEvent) => {
    if (eatClick || event.detail > 1) {
      eatClick = false
      return
    }
    if (performance.now() < ignoreGraphUntil) return
    ui.selected = -1
    ui.deleting = -1
  }

  /** The second press adds the point. dblclick only fires after release, which is too late to drag. */
  const place = (event: PointerEvent) => {
    if (event.button !== 0 || performance.now() < ignoreGraphUntil) return
    const now = event.timeStamp
    const dx = event.clientX - graphDown.x
    const dy = event.clientY - graphDown.y
    const second =
      event.detail === 2 || (graphDown.at > 0 && now - graphDown.at < DOUBLE_CLICK_MS && dx * dx + dy * dy < 64)
    if (!second) {
      eatClick = false
      placed = false
      graphDown = { at: now, x: event.clientX, y: event.clientY }
      return
    }
    graphDown = { at: 0, x: 0, y: 0 }
    const rect = frameOf(event)
    if (!rect) return
    const { x, y } = locate(rect, event.clientX, event.clientY)
    const slot = addBand(plugin, { type: 0, harmonic: snapHarmonic(xHarmonic(x), sound.sign), gain: yGain(y), q: 1 })
    if (slot < 0) return
    event.preventDefault()
    eatClick = true
    placed = true
    ui.selected = slot
    ui.deleting = -1
    ui.pointTip = slot
    ui.draggingPoint = true
    track(event, slot, rect)
  }

  /** Fallback when the second press was not recognized, so a plain double-click still adds a point. */
  const addAt = (event: MouseEvent) => {
    if (placed || performance.now() < ignoreGraphUntil) {
      placed = false
      return
    }
    const rect = frameOf(event)
    if (!rect) return
    const { x, y } = locate(rect, event.clientX, event.clientY)
    const slot = addBand(plugin, { type: 0, harmonic: snapHarmonic(xHarmonic(x), sound.sign), gain: yGain(y), q: 1 })
    if (slot < 0) return
    ui.selected = slot
    ui.deleting = -1
  }

  /** Backspace deletes the selected point. The host only delivers the key while this device is selected. */
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Backspace" && event.key !== "Delete") return
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
    if (ui.selected < 0 || !find(ui.selected)) return
    const target = event.target
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      return
    }
    event.preventDefault()
    remove(ui.selected)
  }
</script>

<svelte:window onkeydown={onKey} />

<button
  type="button"
  class="area"
  aria-label="EQ area. Double-click to add a point and drag to place it"
  onpointerdown={place}
  onclick={deselect}
  ondblclick={addAt}
></button>
{#each points as { band, x, y } (band.slot)}
  <button
    type="button"
    class="point"
    aria-label={pointLabel(band.slot)}
    aria-pressed={ui.selected === band.slot}
    style:left="{(x - 8).toFixed(1)}px"
    style:top="{(y - 8).toFixed(1)}px"
    onpointerdown={(event) => press(event, band.slot)}
    onpointerenter={() => enter(band.slot)}
    onpointerleave={() => leave(band.slot)}
    oncontextmenu={(event) => openDelete(event, band.slot)}
  >
    <span class:selected={ui.selected === band.slot}></span>
  </button>
{/each}
{#if tipPoint}
  {@const { band, x, y } = tipPoint}
  {@const right = x < W - 170}
  <span
    class="tip point-tip"
    aria-hidden="true"
    style:left="{(right ? x + 11 : x - 11).toFixed(1)}px"
    style:top="{(y - 8).toFixed(1)}px"
    style:transform={right ? "none" : "translateX(-100%)"}
  >
    {harmonicText(band.harmonic)}× ({hz(band.harmonic * sound.baseCutoffHz)}) · {band.type === NOTCH
      ? "notch"
      : gainText(band.gain)}
  </span>
{/if}
{#if selected}
  {@const { band, x, y } = selected}
  {@const qId = eqParam(band.slot, "q")}
  <div
    class="settings"
    role="group"
    aria-label="EQ point settings"
    style:left="{clamp(x - 52, 2, W - 106).toFixed(1)}px"
    style:top="{(y > MID + 6 ? y - 52 : y + 12).toFixed(1)}px"
  >
    <div class="types" role="group" aria-label="Type">
      {#each TYPE_BUTTONS as { label, icon }, type (label)}
        <button
          type="button"
          class:on={band.type === type}
          aria-pressed={band.type === type}
          aria-label={label}
          title={label}
          onclick={() => plugin.edit([[eqParam(band.slot, "type"), type + 1]])}
        >
          <svg width="14" height="9" viewBox="0 0 16 10" aria-hidden="true"><path d={icon} /></svg>
        </button>
      {/each}
    </div>
    <div class="q">
      <label for="eq-q" class="q-label">Q</label>
      <div class="q-track">
        <input
          id="eq-q"
          class="q-range"
          type="range"
          min="0"
          max="1"
          step="0.001"
          value={plugin.normalized(qId)}
          onpointerdown={() => plugin.hold(qId)}
          oninput={(event) => plugin.setNormalized(qId, parseFloat(event.currentTarget.value))}
        />
      </div>
      <span class="q-value">{band.q.toFixed(2)}</span>
    </div>
  </div>
{/if}
{#if deleting}
  {@const { band, x, y } = deleting}
  <div
    class="menu delete"
    role="menu"
    aria-label="EQ point"
    style:left="{clamp(x + 10, 2, W - 100).toFixed(1)}px"
    style:top="{clamp(y - 6, 2, GRAPH_HEIGHT - 34).toFixed(1)}px"
  >
    <button type="button" role="menuitem" class="mi" onclick={() => remove(band.slot)}>Delete point</button>
  </div>
{/if}

<style>
  .area {
    position: absolute;
    left: 0;
    top: 0;
    width: 354px;
    height: 88px;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    cursor: crosshair;
    touch-action: none;
  }

  .point {
    position: absolute;
    width: 16px;
    height: 16px;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    cursor: grab;
    touch-action: none;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .point span {
    display: block;
    box-sizing: border-box;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    pointer-events: none;
    background: var(--acc, #f0141e);
  }

  .point span.selected {
    width: 12px;
    height: 12px;
    box-shadow:
      0 0 0 2px var(--well, #080707),
      0 0 0 3.5px var(--ink, #f3e9d2);
  }

  .point-tip {
    z-index: 7;
    font-size: 9px;
  }

  .settings {
    position: absolute;
    z-index: 6;
    width: 104px;
    box-sizing: border-box;
    padding: 4px;
    background: var(--menubg, #151311);
    border: 1px solid var(--edge, #3a352f);
    border-radius: var(--rs, 4px);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .types {
    display: flex;
    gap: 2px;
    flex: none;
  }

  .types button {
    width: 20px;
    height: 16px;
    padding: 0;
    border: 1px solid var(--line, #2a2622);
    border-radius: 3px;
    background: transparent;
    color: var(--sub, #b8ad98);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .types button.on {
    border-color: var(--on, #f3e9d2);
    background: var(--on, #f3e9d2);
    color: var(--onfg, #0b0a09);
  }

  .types path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linejoin: round;
  }

  .q {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 14px;
  }

  .q-label {
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 9px;
    font-weight: 600;
    color: var(--sub, #b8ad98);
  }

  .q-track {
    position: relative;
    flex: 1;
    height: 14px;
  }

  .q-value {
    font-family: var(--fmono, ui-monospace, monospace);
    font-size: 9px;
    line-height: 14px;
    width: 24px;
    text-align: right;
    color: var(--ink, #f3e9d2);
  }

  .q-range {
    appearance: none;
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 14px;
    margin: 0;
    padding: 0;
    background: transparent;
    cursor: ew-resize;
  }

  .q-range::-webkit-slider-runnable-track {
    height: 2px;
    border-radius: 1px;
    background: var(--track, #36312b);
  }

  .q-range::-webkit-slider-thumb {
    appearance: none;
    width: 8px;
    height: 8px;
    margin-top: -3px;
    border: none;
    border-radius: 50%;
    background: var(--ink, #f3e9d2);
  }

  .q-range::-moz-range-track {
    height: 2px;
    border-radius: 1px;
    background: var(--track, #36312b);
  }

  .q-range::-moz-range-thumb {
    width: 8px;
    height: 8px;
    border: none;
    border-radius: 50%;
    background: var(--ink, #f3e9d2);
  }

  .delete button {
    display: flex;
    align-items: center;
    height: 24px;
    padding: 0 10px;
    border: none;
    border-radius: 4px;
    color: var(--ink, #f3e9d2);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 12px;
    cursor: pointer;
    white-space: nowrap;
  }
</style>
