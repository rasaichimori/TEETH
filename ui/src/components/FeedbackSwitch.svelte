<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { P } from "../lib/params"

  const { plugin, ui } = getTeeth()

  /** In Feedback choice order: Positive, Inverse. */
  const OPTIONS = [
    { sign: "+", text: "Positive feedback" },
    { sign: "−", text: "Inverse feedback" },
  ]

  const current = $derived(plugin.index(P.feedback))
</script>

<div class="switch" role="group" aria-label="Feedback">
  {#each OPTIONS as { sign, text }, index (sign)}
    <div class="cell">
      <button
        type="button"
        tabindex="-1"
        class:on={current === index}
        aria-pressed={current === index}
        aria-label={text}
        onclick={() => plugin.edit([[P.feedback, index]])}
        onpointerenter={() => (ui.feedbackTip = index)}
        onpointerleave={() => (ui.feedbackTip = -1)}
      >
        {sign}
      </button>
      {#if ui.feedbackTip === index}
        <span class="tip" aria-hidden="true">{text}</span>
      {/if}
    </div>
  {/each}
</div>

<style>
  .switch {
    display: flex;
    flex-direction: column;
    flex: none;
    width: 24px;
    border: 1px solid var(--line, #2a2622);
    border-radius: var(--rs, 4px);
  }

  .cell {
    position: relative;
  }

  button {
    display: block;
    width: 24px;
    height: 15px;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: 3px 3px 0 0;
    background: transparent;
    color: var(--sub, #b8ad98);
    font-family: var(--fmono, ui-monospace, monospace);
    font-size: 12px;
    line-height: 15px;
    text-align: center;
    cursor: pointer;
  }

  .cell + .cell button {
    border-radius: 0 0 3px 3px;
  }

  button.on {
    background: var(--on, #f3e9d2);
    color: var(--onfg, #0b0a09);
  }

  .tip {
    left: calc(100% + 6px);
    top: 50%;
    transform: translateY(-50%);
  }
</style>
