<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { dampenText, hz, outputGainText, semitoneText, stereoText } from "../lib/format"
  import { P, SLOT_GAIN, SLOT_LABELS, SLOT_MIX, SLOT_NAMES, SLOT_PARAMS } from "../lib/params"
  import Knob from "./Knob.svelte"
  import ModMenu from "./ModMenu.svelte"

  type Props = { slot: number; width: number; align?: "l" | "c" | "r" }

  let { slot, width, align = "c" }: Props = $props()

  const { plugin, sound, ui } = getTeeth()

  const keyed = $derived(slot === 0 && sound.keyTrack)
  const id = $derived(keyed ? P.keyOffset : SLOT_PARAMS[slot])
  const value = $derived(plugin.values[id])
  const valueText = $derived.by(() => {
    if (keyed) return semitoneText(value)
    if (slot === 0) return hz(value)
    if (slot === 1) return value.toFixed(3)
    if (slot === 4) return stereoText(value)
    if (slot === 5) return dampenText(value)
    if (slot === SLOT_GAIN) return outputGainText(sound.norms[slot] * 48 - 24)
    return value.toFixed(2)
  })
  const env = $derived(sound.isOn("env", slot))
  const lfo = $derived(sound.isOn("lfo", slot))
  const modColor = $derived(
    env && lfo ? "var(--ink, #f3e9d2)" : env ? "var(--acc, #f0141e)" : "var(--acc2, #e6d8ba)",
  )

  const openMenu = (event: MouseEvent) => {
    event.preventDefault()
    if (slot === SLOT_MIX) return
    ui.filterMenu = false
    ui.deleting = -1
    ui.menu = slot
    ui.tip = ""
  }
</script>

<Knob
  key={SLOT_LABELS[slot]}
  label={SLOT_LABELS[slot]}
  name={keyed ? "Cutoff, in semitones from the played note" : slot === SLOT_GAIN ? "Output gain" : SLOT_NAMES[slot]}
  {width}
  {slot}
  norm={sound.bases[slot]}
  {valueText}
  bipolar={slot === 4 || slot === 5 || slot === SLOT_GAIN}
  meter={slot === SLOT_GAIN ? sound.norms[slot] : null}
  mod={sound.ranges[slot]}
  {modColor}
  onchange={(norm) => plugin.setNormalized(id, norm)}
  onstart={() => plugin.begin(id)}
  onend={() => plugin.end(id)}
  onreset={() => plugin.reset(id)}
  oncontextmenu={openMenu}
>
  {#if ui.menu === slot}
    <ModMenu {slot} {align} />
  {/if}
</Knob>
