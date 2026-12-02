<script lang="ts">
  import type { Snippet } from "svelte"
  import type { ModSource } from "../lib/params"
  import ModHandle from "./ModHandle.svelte"

  type Props = {
    source: ModSource
    title: string
    width: number
    /** Where the cables leave the panel's top edge. */
    anchorLeft: string
    children: Snippet
  }

  let { source, title, width, anchorLeft, children }: Props = $props()

  const headingId = $props.id()
</script>

<section role="group" aria-labelledby={headingId} style:width="{width}px">
  <span class={["anchor", source]} data-anchor={source} style:left={anchorLeft} aria-hidden="true"></span>
  <div class="header">
    <h2 id={headingId} class="hl">{title}</h2>
    <ModHandle {source} />
  </div>
  {@render children()}
</section>

<style>
  section {
    position: relative;
    box-sizing: border-box;
    background: var(--panel, #151311);
    border: 1px solid var(--line, #2a2622);
    border-radius: 6px;
    flex: none;
    padding: 5px 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .anchor {
    position: absolute;
    top: 0;
    display: block;
    width: 5px;
    height: 5px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--acc, #f0141e);
    opacity: 0.8;
  }

  .anchor.lfo {
    background: var(--acc2, #e6d8ba);
  }

  .header {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 12px;
  }

  h2 {
    margin: 0;
  }
</style>
