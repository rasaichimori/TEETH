<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { GRAPH_HEIGHT, GRAPH_WIDTH, harmonicX, LOG_HARMONICS, MID, PLOT_HEIGHT, gainY } from "../lib/eq"
  import { hz } from "../lib/format"
  import { combPath, eqDb, loopGain } from "../lib/response"
  import EqEditor from "./EqEditor.svelte"

  const { sound, ui } = getTeeth()

  const W = GRAPH_WIDTH
  const PH = PLOT_HEIGHT
  const FREQ_GRID = [82.5, 200.5, 318.5]
  const FREQ_LABELS: [number, string][] = [[5, "20"], [85.5, "100"], [203.5, "1k"], [321.5, "10k"]]
  const HARMONIC_GRID = [50.6, 101.1, 151.7, 202.3, 252.9, 303.4]
  const HARMONIC_LABELS: [number, string][] = [
    [53.6, "1×"],
    [104.1, "2×"],
    [154.7, "4×"],
    [205.3, "8×"],
    [255.9, "16×"],
    [306.4, "32×"],
  ]

  const isEq = $derived(ui.tab === 1)

  const comb = $derived.by(() => {
    if (isEq) return null
    const { type, sign } = sound
    const left = combPath({ width: W, height: PH, f0: sound.cutoffHz, gain: sound.leftGain, sign, type })
    const right = combPath({ width: W, height: PH, f0: sound.rightHz, gain: sound.rightGain, sign, type })
    return { left, right, fill: `${left} L${W} ${PH} L0 ${PH} Z` }
  })

  /** EQ view: the curve over harmonics, with a reference comb at a fixed cutoff of 1. */
  const eq = $derived.by(() => {
    if (!isEq) return null
    const { bands, sign, type } = sound
    const points: string[] = []
    for (let x = 0; x <= W; x += 2) {
      points.push(x + " " + gainY(eqDb(bands, 0.5 * Math.exp((LOG_HARMONICS * x) / W), 1)).toFixed(1))
    }
    const line = "M" + points.join(" L")
    const base = combPath({
      width: W,
      height: PH,
      f0: 1,
      gain: loopGain(bands, 0.9, 0, 1),
      sign,
      type,
      fmin: 0.5,
      logRange: LOG_HARMONICS,
    })
    const ticks: string[] = []
    let lastX = -9
    for (let k = 1; k <= 64; k += sign > 0 ? 1 : 2) {
      const x = harmonicX(k)
      if (x - lastX < 3) continue
      ticks.push(`M${x.toFixed(1)} ${PH - 3} V${3 + PH}`)
      lastX = x
    }
    return { line, fill: `${line} L${W} ${MID} L0 ${MID} Z`, base, ticks: ticks.join(" ") || "M0 0" }
  })

  const cutoffX = $derived((W * Math.log(sound.cutoffHz / 20)) / Math.log(1000))
  const flip = $derived(cutoffX > W - 120)
</script>

<div class="well">
  <svg
    width={W}
    height={GRAPH_HEIGHT}
    viewBox="0 0 {W} {GRAPH_HEIGHT}"
    role="img"
    aria-label={isEq
      ? "Comb shape EQ by harmonic: how long each harmonic rings, independent of Cutoff and Resonance"
      : "Frequency response of the left and right channels, 20 Hz to 20 kHz"}
  >
    <line class="grid" x1="0" y1="71.5" x2={W} y2="71.5" />
    {#if comb}
      {#each FREQ_GRID as x (x)}
        <line class="grid" x1={x} y1="3" x2={x} y2="71" />
      {/each}
      {#each FREQ_LABELS as [x, label] (label)}
        <text class="axis" {x} y="83">{label}</text>
      {/each}
      <g transform="translate(0 3)">
        <path class="comb-fill" d={comb.fill} />
        <path class="comb-right" d={comb.right} />
        <path class="comb-left" d={comb.left} />
      </g>
      <line class="cutoff" x1={cutoffX.toFixed(1)} y1="3" x2={cutoffX.toFixed(1)} y2="71" />
      <text
        class="cutoff-label"
        x={(flip ? cutoffX - 6 : cutoffX + 6).toFixed(1)}
        y="13"
        text-anchor={flip ? "end" : "start"}>{hz(sound.cutoffHz)}</text
      >
    {/if}
    {#if eq}
      {#each HARMONIC_GRID as x (x)}
        <line class="grid" x1={x} y1="3" x2={x} y2="71" />
      {/each}
      {#each HARMONIC_LABELS as [x, label] (label)}
        <text class="axis" {x} y="83">{label}</text>
      {/each}
      <text class="axis" x="350" y="83" text-anchor="end">64×</text>
      <g transform="translate(0 3)"><path class="eq-base" d={eq.base} /></g>
      <line class="eq-mid" x1="0" y1={MID.toFixed(1)} x2={W} y2={MID.toFixed(1)} stroke-dasharray="2 3" />
      <path class="eq-ticks" d={eq.ticks} />
      <path class="eq-fill" d={eq.fill} />
      <path class="eq-line" d={eq.line} />
    {/if}
  </svg>
  {#if isEq}
    <EqEditor />
  {/if}
</div>

<style>
  .well {
    position: relative;
    flex: none;
    width: 356px;
    height: 90px;
    box-sizing: border-box;
    background: var(--well, #080707);
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rw, 5px);
  }

  svg {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
  }

  path {
    fill: none;
  }

  .grid {
    stroke: var(--grid, #1a1715);
    stroke-width: 1;
  }

  .axis {
    font-family: var(--fmono, ui-monospace, monospace);
    font-size: 9px;
    fill: var(--sub, #b8ad98);
  }

  .comb-fill {
    fill: var(--acc, #f0141e);
    fill-opacity: 0.12;
  }

  .comb-right {
    stroke: var(--acc, #f0141e);
    stroke-width: 1;
  }

  .comb-left {
    stroke: var(--ink, #f3e9d2);
    stroke-width: 1.25;
  }

  .cutoff {
    stroke: var(--acc, #f0141e);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }

  .cutoff-label {
    font-family: var(--fmono, ui-monospace, monospace);
    font-size: 10px;
    fill: var(--acc, #f0141e);
  }

  .eq-base {
    stroke: var(--ink, #f3e9d2);
    stroke-opacity: 0.25;
    stroke-width: 1;
  }

  .eq-mid {
    stroke: var(--sub, #b8ad98);
    stroke-opacity: 0.5;
  }

  .eq-ticks {
    stroke: var(--ink, #f3e9d2);
    stroke-opacity: 0.55;
    stroke-width: 1;
  }

  .eq-fill {
    fill: var(--acc, #f0141e);
    fill-opacity: 0.14;
  }

  .eq-line {
    stroke: var(--acc, #f0141e);
    stroke-width: 1.5;
  }
</style>
