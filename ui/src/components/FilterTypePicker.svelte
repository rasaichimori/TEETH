<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { P } from "../lib/params"
  import { FILTER_GROUPS, FILTER_TYPES } from "../lib/response"

  const { plugin, ui } = getTeeth()

  const current = $derived(plugin.index(P.filterType))
  const groups = FILTER_GROUPS.map((label, group) => ({
    label,
    types: FILTER_TYPES.map((type, index) => ({ ...type, index })).filter((type) => type.group === group),
  }))

  const pick = (index: number) => {
    const count = FILTER_TYPES.length
    plugin.edit([[P.filterType, ((index % count) + count) % count]])
    ui.filterMenu = false
  }

  const toggle = () => {
    ui.filterMenu = !ui.filterMenu
    ui.menu = -1
    ui.deleting = -1
  }
</script>

<div class="picker" role="group" aria-label="Filter type">
  <button type="button" class="step" tabindex="-1" aria-label="Previous filter type" onclick={() => pick(current - 1)}>
    <svg width="6" height="8" viewBox="0 0 6 8" aria-hidden="true"><path d="M4.5 0.8 L1.3 4 L4.5 7.2" /></svg>
  </button>
  <button
    type="button"
    class="name"
    tabindex="-1"
    aria-haspopup="menu"
    aria-expanded={ui.filterMenu}
    aria-label="Filter type: {FILTER_TYPES[current].name}"
    onclick={toggle}
  >
    {FILTER_TYPES[current].name}
  </button>
  <button type="button" class="step" tabindex="-1" aria-label="Next filter type" onclick={() => pick(current + 1)}>
    <svg width="6" height="8" viewBox="0 0 6 8" aria-hidden="true"><path d="M1.5 0.8 L4.7 4 L1.5 7.2" /></svg>
  </button>
  {#if ui.filterMenu}
    <div class="menu types" role="menu" aria-label="Filter type">
      {#each groups as group (group.label)}
        <div class="group" role="group" aria-label={group.label}>
          <span class="heading" aria-hidden="true">{group.label}</span>
          {#each group.types as type (type.index)}
            <button
              type="button"
              role="menuitemradio"
              aria-checked={type.index === current}
              class="mi item"
              onclick={() => pick(type.index)}
            >
              <span class="check" aria-hidden="true">{type.index === current ? "✓" : ""}</span>{type.name}
            </button>
          {/each}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  /* Above the click-away backdrop, so the menu's own buttons stay clickable. */
  .picker {
    position: relative;
    z-index: 9;
    height: 16px;
    box-sizing: border-box;
    display: flex;
    align-items: stretch;
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rs, 4px);
  }

  .step {
    width: 16px;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--sub, #b8ad98);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .step svg {
    display: block;
  }

  .step path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .name {
    width: 96px;
    margin: 0;
    padding: 0 4px;
    border: none;
    border-left: 1px solid var(--line, #2a2622);
    border-right: 1px solid var(--line, #2a2622);
    background: transparent;
    color: var(--ink, #f3e9d2);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.06em;
    line-height: 14px;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .types {
    top: calc(100% + 4px);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 4px;
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: max-content;
    min-width: 76px;
  }

  .heading {
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.08em;
    line-height: 12px;
    color: var(--sub, #b8ad98);
    padding: 3px 6px 2px;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 19px;
    padding: 0 6px;
    border: none;
    border-radius: 4px;
    color: var(--ink, #f3e9d2);
    font-family: var(--fui, system-ui, sans-serif);
    font-size: 11px;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
  }

  .check {
    width: 9px;
    flex: none;
    color: var(--acc, #f0141e);
  }
</style>
