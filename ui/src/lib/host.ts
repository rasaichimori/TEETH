type HostMessage = { msg: string; paramIdx?: number; value?: number }

export type HostTransport = { tempo?: number; isPlaying?: boolean } | null

declare global {
  interface Window {
    IPlugSendMsg?: (message: HostMessage) => void
    SPVFD?: (paramIdx: number, normalized: number) => void
    __vstOnProcessorBuffers?: (buffers: { live?: ArrayLike<number> } | null) => void
    __vstOnTransport?: (transport: HostTransport) => void
    __spaceMeta?: { initialParams?: Record<string, number> }
  }
}

/** The artboard size. Studio draws interfaces at 2× and halves the size the plugin reports. */
export const DESIGN_WIDTH = 436
export const DESIGN_HEIGHT = 277

export const isHosted = () => typeof window.IPlugSendMsg === "function"

export const sendToHost = (message: HostMessage) => window.IPlugSendMsg?.(message)

export const initialParams = () => window.__spaceMeta?.initialParams ?? null

type HostHandlers = {
  parameter: (id: number, normalized: number) => void
  live: (live: ArrayLike<number>) => void
  transport: (transport: HostTransport) => void
}

export const connectHost = (handlers: HostHandlers) => {
  window.SPVFD = handlers.parameter
  window.__vstOnProcessorBuffers = (buffers) => {
    if (buffers?.live) handlers.live(buffers.live)
  }
  window.__vstOnTransport = handlers.transport
  const host = window.parent && window.parent !== window ? (window.parent.opener ?? window.parent) : null
  host?.postMessage({ type: "resize", width: DESIGN_WIDTH * 2, height: DESIGN_HEIGHT * 2 }, "*")
  sendToHost({ msg: "vstGetTransport" })
}
