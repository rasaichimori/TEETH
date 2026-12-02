# TEETH

A resonant comb effect for Audiotool FMX. Cutoff sets the tooth spacing, resonance is the feedback, and an envelope and an LFO can be cabled onto any of the sound knobs. The interface follows the "C6c · Master, tightened" design at its native 436×277.

Build it, then load `build/plugin.fmx` on an FMX device in Studio. Outside Studio, `npm run dev` serves the interface with a demo phrase driving the envelope, LFO and key tracking, so the modulation can be seen without audio.

## Layout

- `parameters.json` is the parameter table. The host, the DSP and the interface all read it. Ids start at 0. Once TEETH is in a project, append parameters; do not renumber or rename them.
- `dsp/plugin.rs` is the ABI 1 WebAssembly DSP. Ranges and defaults come from `build/params.rs`, which the pack script generates from the table.
- `ui/` is a Svelte 5 app. Vite builds it into one HTML file with the fonts and logo inlined, since Studio loads it offline.
- `pack.mjs` builds both halves, checks the contract, runs smoke renders and writes `build/plugin.fmx`.
- `build/` is generated. Do not commit it.

## Sound

There are ten filter types. Comb is one feedback comb, Comb 2 is two in series, Comb Chord runs three in parallel at 1, 1.25 and 1.5 times the cutoff, and Comb Notch cancels at the teeth instead of ringing at them. Flanger and Flanger 2 add a feedforward copy, and Phaser 4, 8 and 12 replace the delay with that many allpass stages. Scream is a low-pass whose band-pass is fed back through a saturator. Every filter follows its input and goes silent once that input has stopped.

Cutoff runs from 20 Hz to 8 kHz. On the comb, flanger and phaser, resonance is the loop gain. Positive feedback is out of phase and rings the odd harmonics, with the first peak on the cutoff. Inverse feedback rings at every harmonic of the cutoff. Drive pushes the loop into a soft saturator. On Scream, resonance is the low-pass Q, Drive is how hard the band-pass feedback saturates, Positive adds that feedback and Inverse subtracts it. Stereo detunes the right channel up to half an octave either way. Dampen filters inside the loop: positive is darker, negative is thinner. Mix is dry/wet, and mix 0 is the input unchanged. Gain trims the output by ±24 dB before a soft limiter.

The EQ tab shapes how long each harmonic rings, independent of cutoff and resonance. Up to six points sit on harmonics of the cutoff: bell, low shelf, high shelf or notch. They are filters inside the loop, and the delay is shortened by their phase delay so the teeth stay in tune.

KEY makes cutoff follow the played note. TEETH exports `noteOn` and `noteOff`, so Studio sends it notes like an instrument. Last note wins. With key tracking on, the cutoff knob becomes an offset of ±24 semitones from the note. With no note held, that pitch is invalid and cutoff stays on the knob.

## Modulation

Drag the crosshair next to ENVELOPE or LFO onto a knob, or right-click a knob, to cable a modulator to it. Each knob has its own amount per modulator. Drag the dot at the cable's end to change it, double-click to reset it to +0.2, and right-click to remove the cable. The gain knob's pointer follows the modulated level. Both offsets add in the knob's own range, so cutoff moves in octaves and gain moves across its ±24 dB. Mix cannot be modulated.

The envelope is a curved ADSR. Notes trigger it, and a note-off goes straight to release. With no note held and the envelope idle, its level is invalid and it does not move the knobs. Drag a segment up or down to bend it, and drag the square to set sustain. The LFO has five shapes and runs free from 0.05 to 20 Hz, or locked to the song position in divisions from 8 bars to 1/32 triplets.

## Build

```bash
npm install
npm run build
```

That needs the `wasm32-unknown-unknown` rustc target. The pack script refuses the build if the parameter table is inconsistent, the DSP reports a different parameter count, the wasm imports anything besides `env.hostExposeBuffer` and `env.abort`, the interface loads anything from outside the file, or a smoke render fails. The smoke renders check that every knob, filter type, EQ type, key tracking, the envelope and the transport-locked LFO change the sound, that bad values fall back to defaults, and that the output stays under 0 dBFS.

`npm run check` type-checks the interface.

## Memory

The host owns the low part of the wasm memory:

- the stack grows down from byte 65536
- parameter f32s start at byte 65536
- transport occupies bytes 66056–66108 while the parameter block ends at or before byte 66056
- the sidechain occupies bytes 98304–131075 once `init` has returned and memory reaches that far

Static data is linked at byte 131088. `init` still sees parameter values of zero. `process` reads them on every block. Output stays finite. The DSP does not grow memory after `init`.

The DSP shares 16 floats with the interface as the `live` buffer: envelope level, stage and progress, LFO value and phase, the current note (`-1` when none is held), whether a note is held, the six modulated knob positions, the left cutoff in Hz, and the output peaks.
