<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { addPoint, freeSlot } from "../lib/eq"
  import FilterTypePicker from "./FilterTypePicker.svelte"

  const { plugin, sound, ui } = getTeeth()

  const TABS = ["GRAPH", "EQ"]

  const pickTab = (tab: number) => {
    ui.tab = tab
    ui.selected = -1
    ui.deleting = -1
    ui.pointTip = -1
  }

  const add = () => {
    const slot = addPoint(plugin, sound)
    if (slot >= 0) {
      ui.selected = slot
      ui.deleting = -1
    }
  }
</script>

<div class="bar">
  <div class="start">
    <div class="tabs" role="tablist" aria-label="Display">
      {#each TABS as label, tab (label)}
        <button type="button" role="tab" aria-selected={ui.tab === tab} class:on={ui.tab === tab} onclick={() => pickTab(tab)}>
          {label}
        </button>
      {/each}
    </div>
  </div>
  <FilterTypePicker />
  <div class="end">
    {#if ui.tab === 0}
      <div class="legend" aria-hidden="true">
        <span><span class="swatch"></span>L</span>
        <span><span class="swatch right"></span>R</span>
      </div>
    {:else}
      <button
        type="button"
        class="add"
        onclick={add}
        disabled={freeSlot(plugin) < 0}
        title="Add a point. Double-click the graph to add one and drag to place it. Double-click a point, or select it and press Backspace, to delete it"
      >
        + Point
      </button>
    {/if}
  </div>
</div>

<style>
  .bar {
    width: 356px;
    height: 16px;
    flex: none;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
  }

  .start {
    justify-self: start;
    display: flex;
  }

  .tabs {
    display: flex;
    flex: none;
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rs, 4px);
    overflow: hidden;
  }

  .tabs button {
    height: 14px;
    padding: 0 10px;
    border: none;
    background: transparent;
    color: var(--sub, #b8ad98);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 9px;
    font-weight: 600;
    line-height: 14px;
    letter-spacing: 0.06em;
    cursor: pointer;
    white-space: nowrap;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .tabs button.on {
    background: var(--on, #f3e9d2);
    color: var(--onfg, #0b0a09);
  }

  .end {
    justify-self: end;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .legend {
    display: flex;
    align-items: center;
    gap: 10px;
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 10px;
    line-height: 14px;
    color: var(--sub, #b8ad98);
  }

  .legend > span {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .swatch {
    display: block;
    width: 12px;
    height: 2px;
    background: var(--ink, #f3e9d2);
  }

  .swatch.right {
    background: var(--acc, #f0141e);
  }

  .add {
    height: 14px;
    padding: 0 7px;
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rs, 4px);
    background: transparent;
    color: var(--ink, #f3e9d2);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 9px;
    font-weight: 600;
    line-height: 12px;
    cursor: pointer;
  }

  .add:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
