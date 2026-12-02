<script lang="ts">
  import FeedbackSwitch from "./FeedbackSwitch.svelte"
  import KeyButton from "./KeyButton.svelte"
  import ResponseGraph from "./ResponseGraph.svelte"
  import SoundKnob from "./SoundKnob.svelte"
  import TopBar from "./TopBar.svelte"

  const KNOBS = [
    { slot: 0, align: "l" },
    { slot: 1, align: "c" },
    { slot: 2, align: "c" },
    { slot: 4, align: "c" },
    { slot: 5, align: "r" },
  ] as const
</script>

<section aria-label="Sound">
  <TopBar />
  <div class="graph">
    <ResponseGraph />
  </div>
  <div class="row">
    <div class="toggles">
      <FeedbackSwitch />
      <KeyButton />
    </div>
    <div class="knobs">
      {#each KNOBS as { slot, align } (slot)}
        <SoundKnob {slot} {align} width={60} />
      {/each}
    </div>
  </div>
</section>

<style>
  section {
    width: 356px;
    flex: none;
    display: flex;
    flex-direction: column;
  }

  .graph {
    padding-top: 4px;
  }

  .row {
    padding-top: 10px;
    height: 45px;
    display: flex;
    align-items: flex-start;
  }

  .toggles {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  .knobs {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-start;
  }
</style>
