import type { ModSource } from "./params"

export type ModDrag = { source: ModSource; x: number; y: number }

/** Interface state that is not a parameter: hover tips, open menus, the EQ selection. */
export class UiState {
  /** Hovered or dragged control, for knob and envelope tooltips. */
  tip = $state("")
  /** Hovered cable handle, modulator handle or key button. */
  handleTip = $state("")
  feedbackTip = $state(-1)
  /** Knob slot whose modulation menu is open. */
  menu = $state(-1)
  filterMenu = $state(false)
  tab = $state(0)
  /** EQ slot of the selected point. */
  selected = $state(-1)
  /** EQ slot whose delete menu is open. */
  deleting = $state(-1)
  pointTip = $state(-1)
  draggingPoint = $state(false)
  modDrag = $state<ModDrag | null>(null)
  modHover = $state(-1)

  menuOpen = $derived(this.menu >= 0 || this.deleting >= 0 || this.filterMenu)

  closeMenus = () => {
    this.menu = -1
    this.deleting = -1
    this.filterMenu = false
  }

  /** Hover tips set by pointerenter, cleared by pointerleave unless a drag owns them. */
  hover = (key: string) => {
    if (this.tip !== key) this.tip = key
  }

  unhover = (key: string) => {
    if (this.tip === key) this.tip = ""
  }
}
