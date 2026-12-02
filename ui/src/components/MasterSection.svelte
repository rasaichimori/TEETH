<script lang="ts">
  import logo from "../assets/logo.png"
  import { SLOT_GAIN, SLOT_MIX } from "../lib/params"
  import SoundKnob from "./SoundKnob.svelte"

  const mask = `url(${logo}) center / contain no-repeat`
</script>

<section aria-label="Master">
  <div class="logo" role="img" aria-label="TEETH">
    <span style:mask style:-webkit-mask={mask} aria-hidden="true"></span>
  </div>
  <SoundKnob slot={SLOT_GAIN} width={56} align="r" />
  <SoundKnob slot={SLOT_MIX} width={56} align="r" />
</section>

<style>
  section {
    width: 56px;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
  }

  .logo {
    display: flex;
    justify-content: center;
  }

  .logo span {
    display: block;
    width: 44px;
    height: 44px;
    flex: none;
    background: var(--logo, #f3e9d2);
  }
</style>
