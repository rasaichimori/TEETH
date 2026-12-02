<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { DIVISIONS, SHAPE_LABELS, shapeIcon, waveValue, wavePath } from "../lib/lfo"
  import { P } from "../lib/params"
  import Knob from "./Knob.svelte"
  import ModulatorPanel from "./ModulatorPanel.svelte"

  const { plugin, live } = getTeeth()

  const LW = 116
  const LH = 34
  const ICONS = SHAPE_LABELS.map((_, shape) => shapeIcon(18, 10, shape))

  const shape = $derived(plugin.index(P.lfoShape))
  const synced = $derived(plugin.on(P.lfoSync))
  const rateId = $derived(synced ? P.lfoDivision : P.lfoRate)
  const wave = $derived(wavePath(LW, LH, shape, live.lfoCycles))
  const playX = $derived((live.lfoWindow * LW).toFixed(1))
  const playY = $derived((LH / 2 - waveValue(shape, live.lfoWindow * live.lfoCycles) * LH * 0.38).toFixed(1))
  const rateText = $derived(
    synced ? DIVISIONS[plugin.index(P.lfoDivision)] : plugin.values[P.lfoRate].toFixed(2) + " Hz",
  )
</script>

<ModulatorPanel source="lfo" title="LFO" width={176} anchorLeft="115px">
  <div class="body">
    <div class="left">
      <div class="display">
        <svg
          width={LW}
          height={LH}
          viewBox="0 0 {LW} {LH}"
          role="img"
          aria-label="LFO over a two-second window: Rate sets how many cycles show, and a moving line marks the current position"
        >
          <line class="mid" x1="0" y1="17" x2={LW} y2="17" stroke-dasharray="2 3" />
          <path class="ghost" d={wave} />
          <path class="wave" d={wave} />
          <line class="playhead" x1={playX} y1="2" x2={playX} y2="32" />
          <circle class="playhead-dot" cx={playX} cy={playY} r="3" />
        </svg>
      </div>
      <div class="shapes" role="group" aria-label="LFO shape">
        {#each SHAPE_LABELS as label, index (label)}
          <button
            type="button"
            class:on={shape === index}
            aria-pressed={shape === index}
            aria-label={label}
            title={label}
            onclick={() => plugin.edit([[P.lfoShape, index]])}
          >
            <svg width="12" height="7" viewBox="0 0 18 10" aria-hidden="true"><path d={ICONS[index]} /></svg>
          </button>
        {/each}
      </div>
    </div>
    <div class="right">
      <Knob
        key="rate"
        label="RATE"
        name="LFO rate"
        size={24}
        width={36}
        labelAbove
        norm={plugin.normalized(rateId)}
        valueText={rateText}
        onchange={(norm) => plugin.setNormalized(rateId, norm)}
        onstart={() => plugin.begin(rateId)}
        onend={() => plugin.end(rateId)}
        onreset={() => plugin.reset(rateId)}
      />
      <button
        type="button"
        class="sync"
        class:on={synced}
        tabindex="-1"
        aria-pressed={synced}
        aria-label="Sync LFO rate to tempo"
        onclick={() => plugin.edit([[P.lfoSync, synced ? 0 : 1]])}
      >
        SYNC
      </button>
    </div>
  </div>
</ModulatorPanel>

<style>
  .body {
    display: flex;
    align-items: flex-end;
    gap: 4px;
  }

  .left {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .display {
    flex: none;
    width: 118px;
    height: 36px;
    box-sizing: border-box;
    background: var(--well, #080707);
    border: 1px solid var(--line, #2a2622);
    border-radius: 4px;
  }

  .display svg {
    display: block;
  }

  .mid {
    stroke: var(--line, #2a2622);
  }

  .ghost,
  .wave {
    fill: none;
    stroke-linejoin: round;
  }

  .ghost {
    stroke: var(--sub, #b8ad98);
    stroke-opacity: 0.3;
    stroke-width: 1;
  }

  .wave {
    stroke: var(--acc2, #e6d8ba);
    stroke-width: 1.5;
  }

  .playhead {
    stroke: var(--acc2, #e6d8ba);
    stroke-opacity: 0.35;
    stroke-width: 1;
  }

  .playhead-dot {
    fill: var(--acc2, #e6d8ba);
    stroke: var(--well, #080707);
    stroke-width: 1.5;
  }

  .shapes {
    width: 118px;
    flex: none;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 3px;
  }

  .shapes button {
    height: 14px;
    padding: 0;
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rs, 4px);
    background: transparent;
    color: var(--sub, #b8ad98);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .shapes path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linejoin: round;
  }

  .shapes button.on,
  .sync.on {
    border-color: var(--on, #f3e9d2);
    background: var(--on, #f3e9d2);
    color: var(--onfg, #0b0a09);
  }

  .right {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .sync {
    width: 36px;
    height: 14px;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rs, 4px);
    background: transparent;
    color: var(--sub, #b8ad98);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 8px;
    font-weight: 600;
    line-height: 12px;
    letter-spacing: 0.06em;
    cursor: pointer;
  }
</style>
