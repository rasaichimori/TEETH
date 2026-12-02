<script lang="ts">
  import { busRoutes, type Route } from "../lib/cables"
  import { getTeeth } from "../lib/context"
  import { bipolar } from "../lib/format"
  import { DESIGN_HEIGHT, DESIGN_WIDTH } from "../lib/host"
  import { modAmountParam, modOnParam, SLOT_NAMES, type ModSource } from "../lib/params"
  import AmountHandle from "./AmountHandle.svelte"

  const { sound, ui, layout } = getTeeth()

  const routes = $derived(busRoutes(layout.anchors, sound.isOn))

  type End = { source: ModSource; slot: number; route: Route }

  const ends = $derived(
    (["env", "lfo"] as const).flatMap((source) =>
      routes[source].flatMap((route, slot): End[] => (route ? [{ source, slot, route }] : [])),
    ),
  )
  const lines = (source: ModSource) =>
    routes[source].flatMap((route) => (route ? [route.d] : [])).join(" ") || "M0 0"

  /** Dashed line from the handle being dragged, snapping to the ring of the knob under it. */
  const dragLine = $derived.by(() => {
    const drag = ui.modDrag
    if (!drag) return null
    const { anchors } = layout
    const from = drag.source === "env" ? anchors.envHandle : anchors.lfoHandle
    if (!from) return null
    const color = drag.source === "env" ? "var(--acc, #f0141e)" : "var(--acc2, #e6d8ba)"
    const knob = ui.modHover >= 0 ? anchors.knobs[ui.modHover] : null
    if (!knob) return { d: `M${from[0]} ${from[1]} L${drag.x.toFixed(1)} ${drag.y.toFixed(1)}`, color, ring: null }
    const cy = (knob.knobTop + knob.knobBottom) / 2
    const r = (knob.knobBottom - knob.knobTop) / 2 + 4
    const [vx, vy] = [knob.cx - from[0], cy - from[1]]
    const length = Math.max(1, Math.hypot(vx, vy))
    const [ex, ey] = [knob.cx - (vx / length) * r, cy - (vy / length) * r]
    return {
      d: `M${from[0]} ${from[1]} L${ex.toFixed(1)} ${ey.toFixed(1)}`,
      color,
      ring: { cx: knob.cx, cy, r },
    }
  })

  const keyOn = $derived(sound.keyTrack)
  const handleTip = $derived(ends.find((end) => ui.handleTip === end.source + end.slot))
</script>

<svg
  class="cables"
  width={DESIGN_WIDTH}
  height={DESIGN_HEIGHT}
  viewBox="0 0 {DESIGN_WIDTH} {DESIGN_HEIGHT}"
  aria-hidden="true"
>
  <path class="env" d={lines("env")} />
  <path class="lfo" d={lines("lfo")} />
  {#if dragLine}
    <path class="drag" d={dragLine.d} style:stroke={dragLine.color} />
    {#if dragLine.ring}
      <circle class="ring" cx={dragLine.ring.cx} cy={dragLine.ring.cy} r={dragLine.ring.r} style:stroke={dragLine.color} />
    {/if}
  {/if}
  {#if routes.key}
    <path class="key" d={routes.key.d} opacity={keyOn ? 0.6 : 0.2} />
    <circle class="key-dot" cx={routes.key.end[0]} cy={routes.key.end[1]} r="1.5" opacity={keyOn ? 0.8 : 0.3} />
  {/if}
  {#each ends as { source, slot, route } (source + slot)}
    {@const hot = ui.handleTip === source + slot}
    <circle
      class={["dot", source]}
      cx={route.end[0]}
      cy={route.end[1]}
      r={hot ? 2.5 : 1.5}
      opacity={hot ? 1 : source === "env" ? 0.7 : 0.6}
    />
  {/each}
</svg>
{#each ends as { source, slot, route } (source + slot)}
  <AmountHandle
    tipKey={source + slot}
    at={route.end}
    onId={modOnParam(source, slot)}
    amountId={modAmountParam(source, slot)}
    label="{source === 'env' ? 'Envelope' : 'LFO'} amount for {SLOT_NAMES[slot]}: drag up or down, double-click to reset, right-click to remove"
  />
{/each}
{#if handleTip}
  {@const { source, slot, route } = handleTip}
  <span
    class="tip"
    aria-hidden="true"
    style:left="{route.end[0].toFixed(1)}px"
    style:top="{(source === 'env' ? route.end[1] + 7 : route.end[1] - 7).toFixed(1)}px"
    style:transform={source === "env" ? "translateX(-50%)" : "translate(-50%, -100%)"}
  >
    {source === "env" ? "ENV" : "LFO"}
    {bipolar(sound.amount(source, slot))}
  </span>
{/if}

<style>
  .cables {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    overflow: visible;
  }

  path {
    fill: none;
    stroke-width: 1;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .env {
    stroke: var(--acc, #f0141e);
    opacity: 0.5;
  }

  .lfo {
    stroke: var(--acc2, #e6d8ba);
    opacity: 0.4;
  }

  .drag {
    stroke-dasharray: 3 3;
    opacity: 0.8;
  }

  .ring {
    fill: none;
    stroke-width: 1;
    opacity: 0.9;
  }

  .key {
    stroke: var(--sub, #b8ad98);
  }

  .key-dot {
    fill: var(--sub, #b8ad98);
  }

  .dot.env {
    fill: var(--acc, #f0141e);
  }

  .dot.lfo {
    fill: var(--acc2, #e6d8ba);
  }
</style>
