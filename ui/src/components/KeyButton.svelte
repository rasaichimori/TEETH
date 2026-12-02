<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { noteName } from "../lib/format"
  import { P } from "../lib/params"

  const { plugin, live, sound, ui } = getTeeth()

  const on = $derived(sound.keyTrack)
</script>

<button
  type="button"
  tabindex="-1"
  class:on
  aria-pressed={on}
  aria-label="Key tracking: Cutoff follows the played note"
  onclick={() => plugin.edit([[P.keyTrack, on ? 0 : 1]])}
  onpointerenter={() => (ui.handleTip = "key")}
  onpointerleave={() => (ui.handleTip = "")}
  oncontextmenu={(event) => event.preventDefault()}
>
  <span class="icon">
    <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
      <rect class="outline" x="0.5" y="0.5" width="15" height="11" rx="1.5" />
      <line x1="5.5" y1="6" x2="5.5" y2="11.5" />
      <line x1="10.5" y1="6" x2="10.5" y2="11.5" />
      <rect class="black" x="4" y="0.5" width="3" height="6" />
      <rect class="black" x="9" y="0.5" width="3" height="6" />
    </svg>
    <span class="anchor" data-anchor="key" aria-hidden="true"></span>
  </span>
  <span class="kl">{on && live.held ? noteName(live.note) : "KEY"}</span>
  {#if ui.handleTip === "key"}
    <span class="tip" aria-hidden="true">{on ? "Key tracking on" : "Key tracking off"}</span>
  {/if}
</button>

<style>
  button {
    position: relative;
    flex: none;
    width: 22px;
    height: 45px;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--sub, #b8ad98);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    cursor: pointer;
  }

  button.on {
    color: var(--ink, #f3e9d2);
  }

  .icon {
    position: relative;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  svg {
    display: block;
  }

  .outline {
    fill: none;
    stroke: currentColor;
    stroke-width: 1;
  }

  line {
    stroke: currentColor;
    stroke-width: 1;
  }

  .black {
    fill: currentColor;
  }

  .anchor {
    position: absolute;
    right: 0;
    top: 50%;
    width: 2px;
    height: 2px;
    transform: translateY(-50%);
  }

  .kl {
    color: inherit;
  }

  .tip {
    bottom: calc(100% + 3px);
    left: 50%;
    transform: translateX(-50%);
  }
</style>
