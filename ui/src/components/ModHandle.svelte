<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { pointerDrag } from "../lib/drag"
  import { connectChanges, type ModSource } from "../lib/params"

  type Props = { source: ModSource }

  let { source }: Props = $props()

  const { plugin, sound, ui, layout } = getTeeth()

  const tipKey = $derived("drag-" + source)
  const label = $derived(source === "env" ? "Envelope" : "LFO")
  const dragging = $derived(ui.modDrag?.source === source)

  /** Knob under the pointer, with 8px of slack around the dial. */
  const knobAt = (x: number, y: number) => {
    let found = -1
    layout.anchors.knobs.forEach((knob, slot) => {
      if (!knob) return
      const r = (knob.knobBottom - knob.knobTop) / 2
      const cy = (knob.knobTop + knob.knobBottom) / 2
      if ((x - knob.cx) ** 2 + (y - cy) ** 2 <= (r + 8) ** 2) found = slot
    })
    return found
  }

  const press = (event: PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    const [x, y] = layout.toLocal(event.clientX, event.clientY)
    ui.handleTip = ""
    ui.menu = -1
    ui.modDrag = { source, x, y }
    ui.modHover = -1
    pointerDrag(event, {
      move: (e) => {
        const [mx, my] = layout.toLocal(e.clientX, e.clientY)
        ui.modDrag = { source, x: mx, y: my }
        ui.modHover = knobAt(mx, my)
      },
      end: () => {
        const slot = ui.modHover
        ui.modDrag = null
        ui.modHover = -1
        if (slot < 0) return
        plugin.edit(connectChanges(source, slot, sound.amount(source, slot)))
      },
    })
  }
</script>

<button
  type="button"
  tabindex="-1"
  class={source}
  class:dragging
  data-anchor={source === "env" ? "envHandle" : "lfoHandle"}
  aria-label="Drag onto a knob to modulate it with the {label}"
  onpointerdown={press}
  onpointerenter={() => {
    if (!ui.modDrag) ui.handleTip = tipKey
  }}
  onpointerleave={() => {
    if (ui.handleTip === tipKey) ui.handleTip = ""
  }}
>
  <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
    <circle class="ring" cx="5.5" cy="5.5" r="3" />
    <line x1="5.5" y1="0" x2="5.5" y2="2" />
    <line x1="5.5" y1="9" x2="5.5" y2="11" />
    <line x1="0" y1="5.5" x2="2" y2="5.5" />
    <line x1="9" y1="5.5" x2="11" y2="5.5" />
    <circle class="dot" cx="5.5" cy="5.5" r="1" />
  </svg>
  {#if ui.handleTip === tipKey && !ui.modDrag}
    <span class="tip" aria-hidden="true">Drag to a knob</span>
  {/if}
</button>

<style>
  button {
    position: relative;
    flex: none;
    width: 12px;
    height: 12px;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--acc, #f0141e);
    cursor: grab;
    touch-action: none;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  button.lfo {
    color: var(--acc2, #e6d8ba);
  }

  button.dragging {
    cursor: grabbing;
  }

  svg {
    display: block;
  }

  .ring {
    fill: none;
    stroke: currentColor;
    stroke-width: 1;
  }

  line {
    stroke: currentColor;
    stroke-width: 1;
  }

  .dot {
    fill: currentColor;
  }

  .tip {
    left: calc(100% + 6px);
    top: 50%;
    transform: translateY(-50%);
  }
</style>
