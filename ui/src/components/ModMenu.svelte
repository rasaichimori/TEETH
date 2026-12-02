<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { bipolar } from "../lib/format"
  import { connectChanges, modAmountParam, modOnParam, SLOT_NAMES, type ModSource } from "../lib/params"

  type Props = { slot: number; align: "l" | "c" | "r" }

  let { slot, align }: Props = $props()

  const { plugin, sound } = getTeeth()
  const name = $derived(SLOT_NAMES[slot])

  const SOURCES: { source: ModSource; label: string; color: string }[] = [
    { source: "env", label: "Envelope", color: "var(--acc, #f0141e)" },
    { source: "lfo", label: "LFO", color: "var(--acc2, #e6d8ba)" },
  ]

  /** Turning a source on with no amount starts it at +0.2. */
  const toggle = (source: ModSource) => {
    const on = sound.isOn(source, slot)
    plugin.edit(on ? [[modOnParam(source, slot), 0]] : connectChanges(source, slot, sound.amount(source, slot)))
  }

  const setAmount = (source: ModSource, event: Event) =>
    plugin.set(modAmountParam(source, slot), parseFloat((event.currentTarget as HTMLInputElement).value))
</script>

<div class={["menu", "mod-menu", align]} role="menu" aria-label="Modulation for {name}">
  <span class="title">Modulate {name} with</span>
  {#each SOURCES as { source, label, color } (source)}
    {@const on = sound.isOn(source, slot)}
    {@const amount = sound.amount(source, slot)}
    <div class="row">
      <button type="button" role="menuitemcheckbox" aria-checked={on} class="mi item" onclick={() => toggle(source)}>
        <span class="mark" style:color>{on ? "✓" : ""}</span>{label}
      </button>
      {#if on}
        <input
          class="amount"
          type="range"
          tabindex="-1"
          min="-1"
          max="1"
          step="0.01"
          value={amount}
          style:--mc={color}
          onpointerdown={() => plugin.hold(modAmountParam(source, slot))}
          oninput={(event) => setAmount(source, event)}
          aria-label="{label} amount for {name}"
          aria-valuetext={bipolar(amount)}
        />
        <span class="readout">{bipolar(amount)}</span>
      {/if}
    </div>
  {/each}
</div>

<style>
  .mod-menu {
    top: calc(100% + 4px);
    width: 212px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    text-align: left;
  }

  .l {
    left: 0;
  }

  .c {
    left: 50%;
    transform: translateX(-50%);
  }

  .r {
    right: 0;
  }

  .title {
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 10px;
    line-height: 12px;
    color: var(--sub, #b8ad98);
    padding: 4px 8px 3px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .item {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 26px;
    padding: 0 8px;
    border: none;
    border-radius: 4px;
    color: var(--ink, #f3e9d2);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .mark {
    width: 10px;
    font-weight: 600;
  }

  .readout {
    width: 34px;
    padding-right: 6px;
    text-align: right;
    font-family: var(--fmono, ui-monospace, monospace);
    font-size: 10px;
    line-height: 12px;
    color: var(--sub, #b8ad98);
  }

  .amount {
    appearance: none;
    flex: none;
    width: 58px;
    height: 6px;
    margin: 0;
    padding: 0;
    border-radius: 3px;
    background: var(--strip, #2a2622);
    cursor: ew-resize;
  }

  .amount::-webkit-slider-runnable-track {
    height: 6px;
    background: transparent;
    border: none;
  }

  .amount::-webkit-slider-thumb {
    appearance: none;
    width: 8px;
    height: 8px;
    margin-top: -1px;
    border: none;
    border-radius: 50%;
    background: var(--mc, #f3e9d2);
  }

  .amount::-moz-range-track {
    height: 6px;
    background: transparent;
    border: none;
  }

  .amount::-moz-range-thumb {
    width: 8px;
    height: 8px;
    border: none;
    border-radius: 50%;
    background: var(--mc, #f3e9d2);
  }
</style>
