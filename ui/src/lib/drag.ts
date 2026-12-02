type DragHandlers = {
  move: (event: PointerEvent) => void
  end?: () => void
}

/** Follows one pointer until release, batching moves to one per frame. */
export const pointerDrag = (start: PointerEvent, handlers: DragHandlers) => {
  const target = start.currentTarget
  if (target instanceof Element) {
    try {
      target.setPointerCapture(start.pointerId)
    } catch {
      // The pointer may already be gone.
    }
  }
  let pending: PointerEvent | null = null
  let frame = 0
  const flush = () => {
    frame = 0
    if (!pending) return
    const event = pending
    pending = null
    handlers.move(event)
  }
  const move = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return
    pending = event
    if (!frame) frame = requestAnimationFrame(flush)
  }
  const end = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return
    window.removeEventListener("pointermove", move, true)
    window.removeEventListener("pointerup", end, true)
    window.removeEventListener("pointercancel", end, true)
    if (frame) cancelAnimationFrame(frame)
    flush()
    handlers.end?.()
  }
  window.addEventListener("pointermove", move, true)
  window.addEventListener("pointerup", end, true)
  window.addEventListener("pointercancel", end, true)
}

/** Runs a callback once when the current press ends, wherever the pointer is. */
export const onRelease = (callback: () => void) => {
  const done = () => {
    window.removeEventListener("pointerup", done, true)
    window.removeEventListener("pointercancel", done, true)
    callback()
  }
  window.addEventListener("pointerup", done, true)
  window.addEventListener("pointercancel", done, true)
}
