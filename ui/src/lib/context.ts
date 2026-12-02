import { createContext } from "svelte"
import type { Layout } from "./layout.svelte"
import type { Live } from "./live.svelte"
import type { Plugin } from "./plugin.svelte"
import type { Sound } from "./sound.svelte"
import type { UiState } from "./ui.svelte"

export type Teeth = { plugin: Plugin; live: Live; sound: Sound; ui: UiState; layout: Layout }

export const [getTeeth, setTeeth] = createContext<Teeth>()
