<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { pointerDrag } from "../lib/drag"
  import { amountForMidpoint, curve, CURVE_SHAPE, segment, type Segment } from "../lib/envelope"
  import { curveText, ms } from "../lib/format"
  import { STAGE_IDLE } from "../lib/live.svelte"
  import { P } from "../lib/params"
  import ModulatorPanel from "./ModulatorPanel.svelte"

  const { plugin, live, ui } = getTeeth()

  const EW = 218
  const EH = 44
  const CW = EW / 4
  const TOP = 7
  const BOT = EH - 6

  const v = plugin.values
  const sustainY = $derived(BOT - v[P.sustain] * (BOT - TOP))
  const attack = $derived(segment(0, BOT, CW, TOP, v[P.attackCurve]))
  const decay = $derived(segment(CW, TOP, 2 * CW, sustainY, v[P.decayCurve]))
  const release = $derived(segment(3 * CW, sustainY, EW, BOT, v[P.releaseCurve]))
  const path = $derived(
    `M0 ${BOT} ${attack.q} ${decay.q} L${3 * CW} ${sustainY.toFixed(1)} ${release.q}`,
  )

  /** Playhead on the drawn curve, from the stage and progress the envelope reports. */
  const playhead = $derived.by(() => {
    if (live.envStage === STAGE_IDLE) return null
    const stage = live.envStage - 1
    const u = Math.min(1, Math.max(0, live.envU))
    const s = v[P.sustain]
    const level = [
      () => curve(v[P.attackCurve] * CURVE_SHAPE, u),
      () => 1 + (s - 1) * curve(v[P.decayCurve] * CURVE_SHAPE, u),
      () => s,
      () => s * (1 - curve(v[P.releaseCurve] * CURVE_SHAPE, u)),
    ][stage]()
    return { x: ((stage + u) * CW).toFixed(1), y: (BOT - level * (BOT - TOP)).toFixed(1) }
  })

  type Handle = { key: string; column: number; id: number; aria: string; segment: Segment | null }

  const handles: Handle[] = $derived([
    { key: "ac", column: 0, id: P.attackCurve, aria: "Attack curve. Drag up or down", segment: attack },
    { key: "dc", column: 1, id: P.decayCurve, aria: "Decay curve. Drag up or down", segment: decay },
    { key: "sus", column: 2, id: P.sustain, aria: "Sustain level. Drag up or down", segment: null },
    { key: "rc", column: 3, id: P.releaseCurve, aria: "Release curve. Drag up or down", segment: release },
  ])

  const STRIPS = [
    { key: "att", column: 0, id: P.attack, aria: "Attack time" },
    { key: "dec", column: 1, id: P.decay, aria: "Decay time" },
    { key: "rel", column: 3, id: P.release, aria: "Release time" },
  ]

  const tips = $derived<Record<string, [number, string]>>({
    att: [0, "Attack " + ms(v[P.attack])],
    ac: [0, "Attack curve " + curveText(v[P.attackCurve])],
    dec: [1, "Decay " + ms(v[P.decay])],
    dc: [1, "Decay curve " + curveText(v[P.decayCurve])],
    sus: [2, "Sustain " + v[P.sustain].toFixed(2)],
    rel: [3, "Release " + ms(v[P.release])],
    rc: [3, "Release curve " + curveText(v[P.releaseCurve])],
  })
  const tip = $derived(tips[ui.tip])

  let hovered = ""

  /** Curves drag by their midpoint height; sustain drags its level. */
  const press = (event: PointerEvent, handle: Handle) => {
    if (event.button !== 0) return
    event.preventDefault()
    const scale = (event.currentTarget as HTMLElement).getBoundingClientRect().height / EH
    const sg = handle.segment
    const start = sg ? sg.fr : v[P.sustain]
    const span = sg ? Math.max(30, Math.abs(sg.yb - sg.ya)) : BOT - TOP
    const upward = !sg || sg.yb < sg.ya
    const y0 = event.clientY
    ui.tip = handle.key
    plugin.begin(handle.id)
    pointerDrag(event, {
      move: (e) => {
        const dy = (e.clientY - y0) / scale
        const next = start + (upward ? -dy : dy) / span
        plugin.set(handle.id, sg ? amountForMidpoint(next) : Math.min(1, Math.max(0, next)))
      },
      end: () => {
        plugin.end(handle.id)
        if (hovered !== handle.key) ui.unhover(handle.key)
      },
    })
  }

  const enter = (key: string) => {
    hovered = key
    ui.hover(key)
  }

  const leave = (key: string) => {
    hovered = ""
    ui.unhover(key)
  }
</script>

<ModulatorPanel source="env" title="ENVELOPE" width={236} anchorLeft="50%">
  <div class="area">
    <svg width={EW} height={EH} viewBox="0 0 {EW} {EH}" role="img" aria-label="Envelope: attack, decay, sustain and release segments">
      <rect class="frame" x="0.5" y="0.5" width="217" height="43" rx="4" />
      <rect class="shade" x="54.5" y="1" width="54.5" height="42" />
      <rect class="shade" x="163.5" y="1" width="53.5" height="42" />
      <line class="divider" x1="54.5" y1="1" x2="54.5" y2="43" />
      <line class="divider" x1="109" y1="1" x2="109" y2="43" />
      <line class="divider" x1="163.5" y1="1" x2="163.5" y2="43" />
      <path class="fill" d="{path} Z" />
      <path class="curve" d={path} />
      {#if playhead}
        <line class="playhead" x1={playhead.x} y1="2" x2={playhead.x} y2="43" />
        <circle class="playhead-dot" cx={playhead.x} cy={playhead.y} r="3" />
      {/if}
      <circle class="handle" cx={attack.hx.toFixed(1)} cy={attack.hy.toFixed(1)} r="4" />
      <circle class="handle" cx={decay.hx.toFixed(1)} cy={decay.hy.toFixed(1)} r="4" />
      <rect class="handle" x={(2.5 * CW - 4).toFixed(1)} y={(sustainY - 4).toFixed(1)} width="8" height="8" rx="1.5" />
      <circle class="handle" cx={release.hx.toFixed(1)} cy={release.hy.toFixed(1)} r="4" />
    </svg>
    <div class="no-time" aria-hidden="true"></div>
    {#each STRIPS as strip (strip.key)}
      <input
        class="strip"
        type="range"
        min="0"
        max="1"
        step="0.001"
        value={plugin.normalized(strip.id)}
        style:left="{(strip.column * CW + 1).toFixed(1)}px"
        style:width="{(CW - 2).toFixed(1)}px"
        onpointerdown={() => plugin.hold(strip.id)}
        oninput={(event) => plugin.setNormalized(strip.id, parseFloat(event.currentTarget.value))}
        onmouseenter={() => ui.hover(strip.key)}
        onmouseleave={() => ui.unhover(strip.key)}
        aria-label={strip.aria}
        aria-valuetext={ms(v[strip.id])}
      />
    {/each}
    {#each handles as handle (handle.key)}
      {@const hy = handle.segment ? handle.segment.hy : sustainY}
      <button
        type="button"
        class="drag"
        aria-label={handle.aria}
        style:left="{(handle.column * CW).toFixed(1)}px"
        style:width="{CW.toFixed(1)}px"
        onpointerdown={(event) => press(event, handle)}
        onpointerenter={() => enter(handle.key)}
        onpointerleave={() => leave(handle.key)}
      ></button>
      <span
        class="ring"
        aria-hidden="true"
        style:left="{((handle.column + 0.5) * CW - 7).toFixed(1)}px"
        style:top="{(hy - 7).toFixed(1)}px"
      ></span>
    {/each}
    {#if tip}
      <span class="tip" aria-hidden="true" style:left="{Math.max(52, Math.min(EW - 52, (tip[0] + 0.5) * CW)).toFixed(1)}px">
        {tip[1]}
      </span>
    {/if}
  </div>
</ModulatorPanel>

<style>
  .area {
    position: relative;
    flex: none;
    width: 218px;
    height: 56px;
  }

  svg {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
  }

  .frame {
    fill: var(--well, #080707);
    stroke: var(--line, #2a2622);
  }

  .shade {
    fill: var(--col2, #0d0c0b);
  }

  .divider {
    stroke: var(--line, #2a2622);
    stroke-width: 1;
  }

  .fill {
    fill: var(--acc, #f0141e);
    fill-opacity: 0.12;
  }

  .curve {
    fill: none;
    stroke: var(--acc, #f0141e);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }

  .playhead {
    stroke: var(--acc, #f0141e);
    stroke-opacity: 0.35;
    stroke-width: 1;
  }

  .playhead-dot {
    fill: var(--acc, #f0141e);
    stroke: var(--well, #080707);
    stroke-width: 1.5;
  }

  .handle {
    fill: var(--ink, #f3e9d2);
  }

  .no-time {
    position: absolute;
    left: 110px;
    top: 46px;
    width: 52.5px;
    height: 10px;
    border-radius: 2px;
    background: var(--well, #080707);
  }

  .strip {
    appearance: none;
    position: absolute;
    top: 46px;
    height: 10px;
    margin: 0;
    padding: 0;
    border-radius: 2px;
    background: var(--strip, #2a2622);
    cursor: ew-resize;
  }

  .strip::-webkit-slider-runnable-track {
    height: 10px;
    background: transparent;
    border: none;
  }

  .strip::-webkit-slider-thumb {
    appearance: none;
    width: 10px;
    height: 10px;
    border: none;
    border-radius: 2px;
    background: var(--ink, #f3e9d2);
  }

  .strip::-moz-range-track {
    height: 10px;
    background: transparent;
    border: none;
  }

  .strip::-moz-range-thumb {
    width: 10px;
    height: 10px;
    border: none;
    border-radius: 2px;
    background: var(--ink, #f3e9d2);
  }

  .drag {
    position: absolute;
    top: 0;
    height: 44px;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    cursor: ns-resize;
    touch-action: none;
  }

  .ring {
    position: absolute;
    width: 14px;
    height: 14px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 2px solid var(--acc, #f0141e);
    opacity: 0;
    pointer-events: none;
  }

  .drag:hover + .ring {
    opacity: 0.5;
  }

  .tip {
    top: -19px;
    transform: translateX(-50%);
    line-height: 15px;
  }
</style>
