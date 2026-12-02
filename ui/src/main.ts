import "@fontsource/instrument-sans/latin-400.css"
import "@fontsource/instrument-sans/latin-500.css"
import "@fontsource/instrument-sans/latin-600.css"
import "@fontsource/ibm-plex-mono/latin-400.css"
import "@fontsource/ibm-plex-mono/latin-500.css"
import "./theme.css"
import { mount } from "svelte"
import App from "./App.svelte"

const target = document.getElementById("app")
if (target) mount(App, { target })
