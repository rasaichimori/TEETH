<script lang="ts">
  import CableLayer from "./components/CableLayer.svelte"
  import EnvelopePanel from "./components/EnvelopePanel.svelte"
  import LfoPanel from "./components/LfoPanel.svelte"
  import MasterSection from "./components/MasterSection.svelte"
  import SoundSection from "./components/SoundSection.svelte"
  import { setTeeth } from "./lib/context"
  import { connectHost, DESIGN_HEIGHT, DESIGN_WIDTH, isHosted } from "./lib/host"
  import { Layout } from "./lib/layout.svelte"
  import { Live } from "./lib/live.svelte"
  import { Plugin } from "./lib/plugin.svelte"
  import { Sound } from "./lib/sound.svelte"
  import { UiState } from "./lib/ui.svelte"

  const plugin = new Plugin()
  const live = new Live(plugin)
  const sound = new Sound(plugin, live)
  const ui = new UiState()
  const layout = new Layout()
  setTeeth({ plugin, live, sound, ui, layout })
  connectHost({ parameter: plugin.fromHost, live: live.fromHost, transport: live.fromTransport })

  let innerWidth = $state(DESIGN_WIDTH)
  let innerHeight = $state(DESIGN_HEIGHT)
  const scale = $derived(Math.max(0.25, Math.min(innerWidth / DESIGN_WIDTH, innerHeight / DESIGN_HEIGHT)))

  const FRAME_SECONDS = 0.033

  /**
   * The standalone page plays a demo phrase. The host pushes the live buffer,
   * so there the clock stays stopped and an idle plugin does no work.
   */
  const animate = () => {
    if (isHosted()) return
    let frame = 0
    let last = 0
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop)
      if (!last) {
        last = time
        return
      }
      const dt = (time - last) / 1000
      if (dt < FRAME_SECONDS) return
      last = time
      live.tick(Math.min(dt, 0.25))
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }

  /** Clicks should not leave focus rings behind. */
  const blur = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement) event.target.blur()
  }

  const closeMenus = (event: MouseEvent) => {
    event.preventDefault()
    ui.closeMenus()
  }
</script>

<svelte:window bind:innerWidth bind:innerHeight />

<div class="stage" style:transform="scale({scale})">
  <div class="root" {@attach layout.attach} {@attach animate} onfocusin={blur}>
    <div class="top">
      <SoundSection />
      <MasterSection />
    </div>
    <div class="bottom">
      <EnvelopePanel />
      <LfoPanel />
    </div>
    <CableLayer />
    {#if ui.menuOpen}
      <button type="button" class="backdrop" aria-label="Close menu" onclick={closeMenus} oncontextmenu={closeMenus}
      ></button>
    {/if}
  </div>
</div>

<style>
  .stage {
    width: 436px;
    height: 277px;
    transform-origin: 0 0;
  }

  .root {
    position: relative;
    width: 436px;
    height: 277px;
    box-sizing: border-box;
    padding: 8px;
    background: var(--bg, #0b0a09);
    color: var(--ink, #f3e9d2);
    font-family: var(--fui, system-ui, sans-serif);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .top {
    height: 165px;
    flex: none;
    display: flex;
    gap: 8px;
  }

  .bottom {
    height: 84px;
    flex: none;
    display: flex;
    gap: 8px;
  }

  /* Between the content and the open menu, which sits higher. */
  .backdrop {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    z-index: 5;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    cursor: default;
  }
</style>
