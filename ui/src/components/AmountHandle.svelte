<script lang="ts">
  import { getTeeth } from "../lib/context"
  import { pointerDrag } from "../lib/drag"
  import type { Point } from "../lib/geometry"
  import { MOD_CONNECT_AMOUNT } from "../lib/params"

  type Props = { tipKey: string; at: Point; onId: number; amountId: number; label: string }

  let { tipKey, at, onId, amountId, label }: Props = $props()

  const { plugin, ui, layout } = getTeeth()

  const DRAG_PIXELS = 100
  let dragging = false
  let hovered = false

  const press = (event: PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    const [y0, start, scale] = [event.clientY, plugin.values[amountId], layout.scale]
    dragging = true
    ui.handleTip = tipKey
    plugin.begin(amountId)
    pointerDrag(event, {
      move: (e) => plugin.set(amountId, Math.round((start - (e.clientY - y0) / scale / DRAG_PIXELS) * 100) / 100),
      end: () => {
        dragging = false
        plugin.end(amountId)
        if (!hovered && ui.handleTip === tipKey) ui.handleTip = ""
      },
    })
  }

  const remove = (event: MouseEvent) => {
    event.preventDefault()
    ui.handleTip = ""
    ui.menu = -1
    plugin.edit([[onId, 0]])
  }

  const reset = (event: MouseEvent) => {
    event.preventDefault()
    plugin.edit([[amountId, MOD_CONNECT_AMOUNT]])
  }
</script>

<button
  type="button"
  tabindex="-1"
  aria-label={label}
  style:left="{(at[0] - 6).toFixed(1)}px"
  style:top="{(at[1] - 6).toFixed(1)}px"
  onpointerdown={press}
  onpointerenter={() => {
    hovered = true
    if (!dragging) ui.handleTip = tipKey
  }}
  onpointerleave={() => {
    hovered = false
    if (!dragging && ui.handleTip === tipKey) ui.handleTip = ""
  }}
  ondblclick={reset}
  oncontextmenu={remove}
></button>

<style>
  button {
    position: absolute;
    width: 12px;
    height: 12px;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    cursor: ns-resize;
    touch-action: none;
  }
</style>
