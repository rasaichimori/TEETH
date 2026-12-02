//! ABI 1 DSP for TEETH, a tuned feedback filter.
//!
//! Host memory this module must leave alone:
//! - the stack grows down from byte 65536
//! - parameter f32s start at byte 65536 and end at 65816
//! - transport at bytes 66056–66108
//! - sidechain at bytes 98304–131075
//!
//! Static data is linked at byte 131088. `build/params.rs` is generated from
//! `parameters.json` by the pack script and holds the range and default of
//! every parameter. `init` sees zeros in the parameter block; `process` reads
//! all of it on every block. Notes arrive through `noteOn` / `noteOff`.
//! `reset` drops every tail and the held notes, and leaves parameters where
//! the host put them. It does not call `hostExposeBuffer`.

#![no_std]
#![allow(static_mut_refs)]

include!("../build/params.rs");

const PARAMETER_BASE: usize = 65_536;
const TRANSPORT_PPQ: usize = 66_056;
const TRANSPORT_SPB: usize = 66_072;
const TRANSPORT_VALID: usize = 66_104;

const CUTOFF: usize = 0;
const RESONANCE: usize = 1;
const DRIVE: usize = 2;
const MIX: usize = 3;
const STEREO: usize = 4;
const DAMPEN: usize = 5;
const GAIN: usize = 6;
const FEEDBACK: usize = 7;
const FILTER_TYPE: usize = 8;
const KEY_TRACK: usize = 9;
const KEY_OFFSET: usize = 10;
const ATTACK: usize = 11;
const DECAY: usize = 12;
const SUSTAIN: usize = 13;
const RELEASE: usize = 14;
const ATTACK_CURVE: usize = 15;
const DECAY_CURVE: usize = 16;
const RELEASE_CURVE: usize = 17;
const LFO_SHAPE: usize = 18;
const LFO_SYNC: usize = 19;
const LFO_RATE: usize = 20;
const LFO_DIVISION: usize = 21;
const MOD_BASE: usize = 22;
const EQ_BASE: usize = 42;
/// Appended after the EQ block so the parameter ids already in projects stay put.
const GAIN_MOD: usize = 66;

/// Knob slots in the order the interface draws them. Mix is never modulated.
const SLOT_COUNT: usize = 6;
const SLOT_MIX: usize = 3;
/// Modulation parameters come in groups of four per slot, Mix skipped.
const MOD_SLOTS: [usize; 5] = [0, 1, 2, 4, 5];

const DELAY_LEN: usize = 16_384;
const DELAY_MASK: usize = DELAY_LEN - 1;
const STAGE_COUNT: usize = 3;
const EQ_SLOTS: usize = 6;
const ALLPASS_MAX: usize = 12;
const SUB_BLOCK: usize = 32;
const LIVE_LEN: usize = 16;
const HELD_MAX: usize = 16;

const CURVE_SHAPE: f32 = 6.36;
const CHORD: [f32; STAGE_COUNT] = [1.0, 1.25, 1.5];
const PI: f32 = 3.141_592_7;
const TAU: f32 = PI * 2.0;

/// Quarter notes per LFO cycle, in the order of the LFO Division choices.
const DIVISION_BEATS: [f64; 19] = [
    32.0,
    16.0,
    8.0,
    4.0,
    3.0,
    2.0,
    4.0 / 3.0,
    1.5,
    1.0,
    2.0 / 3.0,
    0.75,
    0.5,
    1.0 / 3.0,
    0.375,
    0.25,
    1.0 / 6.0,
    0.1875,
    0.125,
    1.0 / 12.0,
];

const ENV_IDLE: i32 = 0;
const ENV_ATTACK: i32 = 1;
const ENV_DECAY: i32 = 2;
const ENV_SUSTAIN: i32 = 3;
const ENV_RELEASE: i32 = 4;

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Comb,
    Comb2,
    Chord,
    Notch,
    Flanger,
    Flanger2,
    Phaser(usize),
    /// Low-pass state-variable filter. Its band-pass is fed back through a saturator.
    Scream,
}

impl Kind {
    fn from_index(index: i32) -> Kind {
        match index {
            1 => Kind::Comb2,
            2 => Kind::Chord,
            3 => Kind::Notch,
            4 => Kind::Flanger,
            5 => Kind::Flanger2,
            6 => Kind::Phaser(4),
            7 => Kind::Phaser(8),
            8 => Kind::Phaser(12),
            9 => Kind::Scream,
            _ => Kind::Comb,
        }
    }

    fn stages(self) -> usize {
        match self {
            Kind::Comb2 | Kind::Flanger2 => 2,
            Kind::Chord => 3,
            Kind::Phaser(_) | Kind::Scream => 0,
            _ => 1,
        }
    }

    /// The doubled types run each stage at a lower feedback so the series does not explode.
    fn softened(self) -> bool {
        matches!(self, Kind::Comb2 | Kind::Flanger2)
    }
}

#[derive(Clone, Copy)]
struct Band {
    kind: i32,
    harmonic: f32,
    gain: f32,
    q: f32,
}

#[derive(Clone, Copy)]
struct Biquad {
    on: bool,
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: f32,
    z2: f32,
}

impl Biquad {
    const fn new() -> Biquad {
        Biquad { on: false, b0: 0.0, b1: 0.0, b2: 0.0, a1: 0.0, a2: 0.0, z1: 0.0, z2: 0.0 }
    }

    fn run(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.z1;
        self.z1 = flush(self.b1 * x - self.a1 * y + self.z2);
        self.z2 = flush(self.b2 * x - self.a2 * y);
        y
    }

    fn set(&mut self, b0: f32, b1: f32, b2: f32, a0: f32, a1: f32, a2: f32) {
        let inv = 1.0 / a0;
        self.on = true;
        self.b0 = b0 * inv;
        self.b1 = b1 * inv;
        self.b2 = b2 * inv;
        self.a1 = a1 * inv;
        self.a2 = a2 * inv;
    }

    fn response(&self, omega: f32) -> (f32, f32) {
        if !self.on {
            return (1.0, 0.0);
        }
        let (c1, s1) = (cos_f32(omega), sin_f32(omega));
        let (c2, s2) = (cos_f32(2.0 * omega), sin_f32(2.0 * omega));
        let num = (self.b0 + self.b1 * c1 + self.b2 * c2, -self.b1 * s1 - self.b2 * s2);
        let den = (1.0 + self.a1 * c1 + self.a2 * c2, -self.a1 * s1 - self.a2 * s2);
        divide(num, den)
    }
}

/// The filter inside every feedback loop: a one-pole dampen and up to six harmonic EQ bands.
#[derive(Clone, Copy)]
struct LoopFilter {
    mode: i32,
    coeff: f32,
    state: f32,
    eq: [Biquad; EQ_SLOTS],
}

impl LoopFilter {
    const fn new() -> LoopFilter {
        LoopFilter { mode: 0, coeff: 0.0, state: 0.0, eq: [Biquad::new(); EQ_SLOTS] }
    }

    fn run(&mut self, x: f32) -> f32 {
        let mut y = match self.mode {
            1 => {
                self.state = flush(self.state + self.coeff * (x - self.state));
                self.state
            }
            2 => {
                self.state = flush(self.state + self.coeff * (x - self.state));
                x - self.state
            }
            _ => x,
        };
        for band in self.eq.iter_mut() {
            if band.on {
                y = band.run(y);
            }
        }
        y
    }

    fn reset(&mut self) {
        self.state = 0.0;
        for band in self.eq.iter_mut() {
            band.z1 = 0.0;
            band.z2 = 0.0;
        }
    }

    fn response(&self, omega: f32) -> (f32, f32) {
        let mut total = match self.mode {
            1 | 2 => {
                let pole = 1.0 - self.coeff;
                let low = divide((self.coeff, 0.0), (1.0 - pole * cos_f32(omega), pole * sin_f32(omega)));
                if self.mode == 1 { low } else { (1.0 - low.0, -low.1) }
            }
            _ => (1.0, 0.0),
        };
        for band in self.eq.iter() {
            total = multiply(total, band.response(omega));
        }
        total
    }
}

struct Stage {
    fb: [f32; DELAY_LEN],
    ff: [f32; DELAY_LEN],
    delay: f32,
    target: f32,
    filter: LoopFilter,
}

impl Stage {
    const fn new() -> Stage {
        Stage { fb: [0.0; DELAY_LEN], ff: [0.0; DELAY_LEN], delay: 0.0, target: 0.0, filter: LoopFilter::new() }
    }
}

#[derive(Clone, Copy)]
struct Allpass {
    x1: f32,
    y1: f32,
}

struct Channel {
    stages: [Stage; STAGE_COUNT],
    write: usize,
    allpass: [Allpass; ALLPASS_MAX],
    allpass_coeff: f32,
    phaser_fb: f32,
    /// TPT state-variable integrators, the previous band-pass, and this block's coefficients.
    scream_ic1: f32,
    scream_ic2: f32,
    scream_bp: f32,
    scream_a1: f32,
    scream_a2: f32,
    scream_a3: f32,
    scream_k: f32,
    /// 1 while this channel's input is present. Falls to 0 once the input has stopped.
    input_open: f32,
    /// Samples the input has stayed under the silence floor.
    input_quiet: u32,
    /// Silence longer than this, in samples, means the input has stopped.
    input_quiet_need: u32,
    /// One-pole step that pulls the output shut after the input stops.
    input_close: f32,
    /// Set once audio has arrived, so a silent start does not wipe the buffers every sample.
    input_live: bool,
}

impl Channel {
    const fn new() -> Channel {
        Channel {
            stages: [Stage::new(), Stage::new(), Stage::new()],
            write: 0,
            allpass: [Allpass { x1: 0.0, y1: 0.0 }; ALLPASS_MAX],
            allpass_coeff: 0.0,
            phaser_fb: 0.0,
            scream_ic1: 0.0,
            scream_ic2: 0.0,
            scream_bp: 0.0,
            scream_a1: 0.0,
            scream_a2: 0.0,
            scream_a3: 0.0,
            scream_k: 0.0,
            input_open: 0.0,
            input_quiet: 0,
            input_quiet_need: 0,
            input_close: 0.0,
            input_live: false,
        }
    }

    /// Drops every loop memory so a stopped input cannot keep ringing.
    fn silence(&mut self) {
        for stage in self.stages.iter_mut() {
            stage.fb = [0.0; DELAY_LEN];
            stage.ff = [0.0; DELAY_LEN];
            stage.filter.reset();
        }
        self.allpass = [Allpass { x1: 0.0, y1: 0.0 }; ALLPASS_MAX];
        self.phaser_fb = 0.0;
        self.scream_ic1 = 0.0;
        self.scream_ic2 = 0.0;
        self.scream_bp = 0.0;
        self.input_open = 0.0;
        self.input_live = false;
    }

    fn clear(&mut self) {
        self.silence();
        self.write = 0;
        self.input_quiet = 0;
    }
}

/// Per sub-block settings shared by both channels.
struct Voice {
    kind: Kind,
    sign: f32,
    res: f32,
    drive: f32,
    input: f32,
    ff: f32,
}

struct State {
    sample_rate: f32,
    left: Channel,
    right: Channel,
    kind: i32,
    first_block: bool,
    env_stage: i32,
    env_u: f32,
    env_level: f32,
    env_from: f32,
    gate: bool,
    retrigger: bool,
    held: [i32; HELD_MAX],
    held_count: usize,
    note: i32,
    lfo_phase: f64,
    lfo_cycle: i64,
    lfo_hold: f32,
    rng: u32,
    mix: f32,
    gain: f32,
    meters: [f32; 2],
    live: [f32; LIVE_LEN],
}

/// Zero-initialized so it lands in BSS; `init` sets the real starting values.
static mut STATE: State = State {
    sample_rate: 0.0,
    left: Channel::new(),
    right: Channel::new(),
    kind: 0,
    first_block: false,
    env_stage: ENV_IDLE,
    env_u: 0.0,
    env_level: 0.0,
    env_from: 0.0,
    gate: false,
    retrigger: false,
    held: [0; HELD_MAX],
    held_count: 0,
    note: 0,
    lfo_phase: 0.0,
    lfo_cycle: 0,
    lfo_hold: 0.0,
    rng: 0,
    mix: 0.0,
    gain: 0.0,
    meters: [0.0; 2],
    live: [0.0; LIVE_LEN],
};

extern "C" {
    fn hostExposeBuffer(name: *const u8, name_len: i32, data: *mut f32, count: i32) -> i32;
}

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {}
}

#[no_mangle]
pub extern "C" fn getAbiVersion() -> i32 {
    1
}

#[no_mangle]
pub extern "C" fn getNumParams() -> i32 {
    PARAM_COUNT as i32
}

/// Audio memory only. Parameters and the sample rate stay as they are.
fn resting(state: &mut State) {
    state.left.clear();
    state.right.clear();
    state.kind = -1;
    state.first_block = true;
    state.env_stage = ENV_IDLE;
    state.env_u = 0.0;
    state.env_level = 0.0;
    state.env_from = 0.0;
    state.gate = false;
    state.retrigger = false;
    state.held_count = 0;
    state.note = -1;
    state.lfo_phase = 0.0;
    state.lfo_cycle = 0;
    state.lfo_hold = 0.0;
    state.rng = 0x2545_F491;
    state.meters = [0.0; 2];
    state.live = [0.0; LIVE_LEN];
}

#[no_mangle]
pub extern "C" fn init(sample_rate: f32) {
    unsafe {
        let state = &mut STATE;
        state.sample_rate = if sample_rate.is_finite() && sample_rate >= 8_000.0 {
            sample_rate.min(384_000.0)
        } else {
            48_000.0
        };
        resting(state);
        hostExposeBuffer(b"live".as_ptr(), 4, state.live.as_mut_ptr(), LIVE_LEN as i32);
    }
}

/// Called when the transport stops. A fresh instance and a reset one then sound the same.
#[no_mangle]
pub extern "C" fn reset() {
    unsafe {
        resting(&mut STATE);
    }
}

/// Last-note priority. A new note retriggers the envelope; releasing back to a held note does not.
#[no_mangle]
pub extern "C" fn noteOn(key: i32, velocity: i32) {
    if velocity <= 0 {
        noteOff(key);
        return;
    }
    unsafe {
        let state = &mut STATE;
        remove_held(state, key);
        if state.held_count == HELD_MAX {
            state.held.copy_within(1.., 0);
            state.held_count -= 1;
        }
        state.held[state.held_count] = key.clamp(0, 127);
        state.held_count += 1;
        state.note = key.clamp(0, 127);
        state.retrigger = true;
    }
}

#[no_mangle]
pub extern "C" fn noteOff(key: i32) {
    unsafe {
        let state = &mut STATE;
        remove_held(state, key);
        state.note = if state.held_count > 0 {
            state.held[state.held_count - 1]
        } else {
            -1
        };
    }
}

fn remove_held(state: &mut State, key: i32) {
    let mut index = 0;
    while index < state.held_count {
        if state.held[index] == key {
            state.held.copy_within(index + 1..state.held_count, index);
            state.held_count -= 1;
        } else {
            index += 1;
        }
    }
}

#[no_mangle]
pub extern "C" fn process(in_l: i32, in_r: i32, out_l: i32, out_r: i32, frames: i32) {
    if frames <= 0 || frames > 8192 || in_l == 0 || in_r == 0 || out_l == 0 || out_r == 0 {
        return;
    }
    let count = frames as usize;
    unsafe {
        let input_l = core::slice::from_raw_parts(in_l as *const f32, count);
        let input_r = core::slice::from_raw_parts(in_r as *const f32, count);
        let output_l = core::slice::from_raw_parts_mut(out_l as *mut f32, count);
        let output_r = core::slice::from_raw_parts_mut(out_r as *mut f32, count);
        run_block(&mut STATE, input_l, input_r, output_l, output_r);
    }
}

fn run_block(state: &mut State, input_l: &[f32], input_r: &[f32], output_l: &mut [f32], output_r: &mut [f32]) {
    let sr = state.sample_rate;
    let count = input_l.len();
    let kind_index = read_index(FILTER_TYPE);
    if kind_index != state.kind {
        state.left.clear();
        state.right.clear();
        state.kind = kind_index;
    }
    let kind = Kind::from_index(kind_index);
    // Positive (0) is out of phase; Inverse (1) adds in phase. Both peak first at the cutoff.
    let sign = if read_index(FEEDBACK) == 1 { 1.0 } else { -1.0 };
    let key_track = read_index(KEY_TRACK) == 1 && state.note >= 0;
    let mix_target = read(MIX);
    if state.first_block {
        state.mix = mix_target;
    }

    let attack = read(ATTACK) * 0.001;
    let decay = read(DECAY) * 0.001;
    let sustain = read(SUSTAIN);
    let release = read(RELEASE) * 0.001;
    let curves = [
        read(ATTACK_CURVE) * CURVE_SHAPE,
        read(DECAY_CURVE) * CURVE_SHAPE,
        read(RELEASE_CURVE) * CURVE_SHAPE,
    ];
    let shape = read_index(LFO_SHAPE);
    let synced = read_index(LFO_SYNC) == 1;
    let rate = read(LFO_RATE);
    let beats = DIVISION_BEATS[read_index(LFO_DIVISION).clamp(0, 18) as usize];
    let transport = read_transport();

    let mut bases = [0.0_f32; SLOT_COUNT];
    bases[0] = if key_track {
        (read(KEY_OFFSET) + 24.0) / 48.0
    } else {
        ln_f32(read(CUTOFF) / 20.0) / ln_f32(400.0)
    };
    bases[1] = read(RESONANCE) / 0.992;
    bases[2] = read(DRIVE);
    bases[3] = read(MIX);
    bases[4] = (read(STEREO) + 1.0) * 0.5;
    bases[5] = (read(DAMPEN) + 1.0) * 0.5;
    let mut env_amount = [0.0_f32; SLOT_COUNT];
    let mut lfo_amount = [0.0_f32; SLOT_COUNT];
    for (group, &slot) in MOD_SLOTS.iter().enumerate() {
        let base = MOD_BASE + group * 4;
        if read_index(base) == 1 {
            env_amount[slot] = read(base + 1);
        }
        if read_index(base + 2) == 1 {
            lfo_amount[slot] = read(base + 3);
        }
    }
    let gain_base = (read(GAIN) + 24.0) / 48.0;
    let gain_env = if read_index(GAIN_MOD) == 1 { read(GAIN_MOD + 1) } else { 0.0 };
    let gain_lfo = if read_index(GAIN_MOD + 2) == 1 { read(GAIN_MOD + 3) } else { 0.0 };
    let mut gain_target = modulated_gain(gain_base, gain_env, gain_lfo, state.env_level, state.lfo_hold_value(shape));
    if state.first_block {
        state.gain = gain_target;
    }
    let mut bands = [Band { kind: 0, harmonic: 1.0, gain: 0.0, q: 1.0 }; EQ_SLOTS];
    for (slot, band) in bands.iter_mut().enumerate() {
        let base = EQ_BASE + slot * 4;
        *band = Band { kind: read_index(base), harmonic: read(base + 1), gain: read(base + 2), q: read(base + 3) };
    }

    let mix_step = 1.0 - exp_f32(-1.0 / (0.01 * sr));
    let delay_step = 1.0 - exp_f32(-1.0 / (0.004 * sr));
    let meter_release = exp_f32(-1.0 / (0.25 * sr));
    // A zero crossing is a sample or two. A few milliseconds under the floor means the input stopped.
    let input_quiet_need = (0.003 * sr) as u32;
    let input_close = 1.0 - exp_f32(-1.0 / (0.005 * sr).max(1.0));
    state.left.input_quiet_need = input_quiet_need;
    state.right.input_quiet_need = input_quiet_need;
    state.left.input_close = input_close;
    state.right.input_close = input_close;
    let mut norms = [0.0_f32; SLOT_COUNT];
    let mut cutoff_left = 0.0_f32;
    let mut start = 0;

    while start < count {
        let end = (start + SUB_BLOCK).min(count);

        for slot in 0..SLOT_COUNT {
            let pushed = if slot == SLOT_MIX {
                0.0
            } else {
                env_amount[slot] * state.env_level + lfo_amount[slot] * state.lfo_hold_value(shape)
            };
            norms[slot] = (bases[slot] + pushed).clamp(0.0, 1.0);
        }
        gain_target = modulated_gain(gain_base, gain_env, gain_lfo, state.env_level, state.lfo_hold_value(shape));
        let cutoff = if key_track {
            let hz = 440.0 * powf_f32(2.0, (state.note as f32 - 69.0) / 12.0);
            (hz * powf_f32(2.0, (norms[0] * 48.0 - 24.0) / 12.0)).clamp(20.0, 8_000.0)
        } else {
            20.0 * powf_f32(400.0, norms[0])
        };
        let res = norms[1] * 0.992;
        let drive = norms[2];
        let stereo = norms[4] * 2.0 - 1.0;
        let dampen = norms[5] * 2.0 - 1.0;
        let cutoff_right = cutoff * powf_f32(2.0, -0.5 * stereo);
        cutoff_left = cutoff;

        let voice = voice_for(kind, sign, res, drive);
        configure(&mut state.left, &voice, cutoff, dampen, &bands, sr);
        configure(&mut state.right, &voice, cutoff_right, dampen, &bands, sr);
        if state.first_block {
            for stage in state.left.stages.iter_mut().chain(state.right.stages.iter_mut()) {
                stage.delay = stage.target;
            }
            state.first_block = false;
        }

        for index in start..end {
            let dry_l = sanitize(input_l[index]);
            let dry_r = sanitize(input_r[index]);
            step_envelope(state, attack, decay, sustain, release, &curves, sr);
            step_lfo(state, shape, synced, rate, beats, &transport, index, sr);

            let wet_l = run_channel(&mut state.left, &voice, dry_l, delay_step);
            let wet_r = run_channel(&mut state.right, &voice, dry_r, delay_step);
            state.mix += mix_step * (mix_target - state.mix);
            state.gain += mix_step * (gain_target - state.gain);
            let out_l = soft_limit((dry_l + (wet_l - dry_l) * state.mix) * state.gain);
            let out_r = soft_limit((dry_r + (wet_r - dry_r) * state.mix) * state.gain);
            output_l[index] = out_l;
            output_r[index] = out_r;
            state.meters[0] = finite(out_l.abs().max(state.meters[0] * meter_release));
            state.meters[1] = finite(out_r.abs().max(state.meters[1] * meter_release));
        }
        start = end;
    }

    state.live[0] = state.env_level;
    state.live[1] = state.env_stage as f32;
    state.live[2] = state.env_u;
    state.live[3] = state.lfo_hold_value(shape);
    state.live[4] = wrap01_f64(state.lfo_phase);
    state.live[5] = state.note as f32;
    state.live[6] = if state.held_count > 0 { 1.0 } else { 0.0 };
    state.live[7..7 + SLOT_COUNT].copy_from_slice(&norms);
    state.live[13] = cutoff_left;
    state.live[14] = state.meters[0];
    state.live[15] = state.meters[1];
}

impl State {
    fn lfo_hold_value(&self, shape: i32) -> f32 {
        let phase = wrap01_f64(self.lfo_phase);
        match shape {
            1 => {
                if phase < 0.25 {
                    phase * 4.0
                } else if phase < 0.75 {
                    2.0 - phase * 4.0
                } else {
                    phase * 4.0 - 4.0
                }
            }
            2 => 1.0 - 2.0 * phase,
            3 => {
                if phase < 0.5 { 1.0 } else { -1.0 }
            }
            4 => self.lfo_hold,
            _ => sin_f32(TAU * phase),
        }
    }
}

fn voice_for(kind: Kind, sign: f32, res: f32, drive: f32) -> Voice {
    let res = if kind.softened() { (1.0 - (1.0 - res) * 1.6).max(0.0) } else { res };
    let (input, ff) = match kind {
        Kind::Notch => ((1.0 + res) * 0.5, -sign),
        Kind::Flanger | Kind::Flanger2 => (0.5, sign),
        _ => (sqrt_f32(1.0 - res * res).max(0.06), 0.0),
    };
    Voice { kind, sign, res, drive, input: input * (1.0 + 3.0 * drive), ff }
}

/// Designs the loop filters for the cutoff, then sets each delay so the
/// first peak lands on the cutoff after the filters' own phase delay.
/// In-phase feedback is one cycle of the cutoff. Out-of-phase feedback is
/// half a cycle, so only the odd harmonics ring and the first of them is the cutoff.
fn configure(channel: &mut Channel, voice: &Voice, cutoff: f32, dampen: f32, bands: &[Band; EQ_SLOTS], sr: f32) {
    let stages = voice.kind.stages();
    if let Kind::Phaser(count) = voice.kind {
        // Out of phase, the allpasses are tuned so the stack is inverted at the cutoff.
        let tune = if voice.sign > 0.0 {
            cutoff
        } else {
            cutoff / tan_f32(PI / (2.0 * count as f32))
        };
        let t = tan_f32(PI * tune.min(0.45 * sr) / sr);
        channel.allpass_coeff = (t - 1.0) / (t + 1.0);
        design_loop(&mut channel.stages[0].filter, cutoff, voice.res, dampen, bands, sr);
        return;
    }
    if voice.kind == Kind::Scream {
        // k = 2 is a gentle low-pass. k near 0.15 is the resonant scream.
        let cut = cutoff.min(0.45 * sr);
        let g = tan_f32(PI * cut / sr);
        let k = 2.0 - 1.85 * voice.res;
        let a1 = 1.0 / (1.0 + g * (g + k));
        channel.scream_a1 = a1;
        channel.scream_a2 = g * a1;
        channel.scream_a3 = g * channel.scream_a2;
        channel.scream_k = k;
        design_loop(&mut channel.stages[0].filter, cutoff, voice.res, dampen, bands, sr);
        return;
    }
    for index in 0..stages {
        let f0 = if voice.kind == Kind::Chord { cutoff * CHORD[index] } else { cutoff };
        let stage = &mut channel.stages[index];
        design_loop(&mut stage.filter, f0, voice.res, dampen, bands, sr);
        let cycles = if voice.sign > 0.0 { 1.0 } else { 0.5 };
        let omega = TAU * f0 / sr;
        let (re, im) = stage.filter.response(omega);
        let lag = -atan2_f32(im, re) / omega;
        let period = cycles * sr / f0;
        stage.target = (period - lag.clamp(-0.5 * period, 0.5 * period)).clamp(3.0, (DELAY_LEN - 4) as f32);
    }
}

fn design_loop(filter: &mut LoopFilter, f0: f32, res: f32, dampen: f32, bands: &[Band; EQ_SLOTS], sr: f32) {
    let (mode, corner) = if dampen > 0.001 {
        (1, 20_000.0 * powf_f32(0.02, dampen))
    } else if dampen < -0.001 {
        (2, 20.0 * powf_f32(50.0, -dampen))
    } else {
        (0, 0.0)
    };
    filter.mode = mode;
    if mode != 0 {
        filter.coeff = (1.0 - exp_f32(-TAU * corner.min(0.45 * sr) / sr)).clamp(0.000_05, 1.0);
    }
    let damp_mag = |f: f32| -> f32 {
        match mode {
            1 => {
                let r = f / corner;
                1.0 / sqrt_f32(1.0 + r * r)
            }
            2 => {
                let q = f / corner;
                q / sqrt_f32(1.0 + q * q)
            }
            _ => 1.0,
        }
    };
    for (slot, band) in bands.iter().enumerate() {
        let biquad = &mut filter.eq[slot];
        biquad.on = false;
        let center = band.harmonic * f0;
        if band.kind <= 0 || band.kind > 4 || center < 5.0 || center > 0.45 * sr {
            continue;
        }
        let ring = res * damp_mag(center);
        let shaped_db = if band.kind == 4 { -30.0 } else { band.gain };
        if ring < 0.001 || shaped_db.abs() < 0.05 {
            continue;
        }
        // The band scales how long this harmonic rings, so the loop gain becomes ring^(1/m).
        let ring_db = 20.0 * log10_f32(ring);
        let m = db_to_gain(shaped_db);
        let loop_db = (ring_db * (1.0 / m - 1.0)).min(20.0 * log10_f32(0.998 / ring)).max(-60.0);
        if loop_db.abs() < 0.001 {
            continue;
        }
        let omega = TAU * center / sr;
        let (cos_w, sin_w) = (cos_f32(omega), sin_f32(omega));
        let a = powf_f32(10.0, loop_db / 40.0);
        let q = band.q.clamp(0.3, 10.0);
        match band.kind {
            1 | 4 => {
                let sigma = if band.kind == 4 { 0.25 / q } else { 0.6 / q };
                let width = 2.355 * sigma;
                let x = 0.346_573_6 * width;
                let bq = 1.0 / (exp_f32(x) - exp_f32(-x));
                let alpha = sin_w / (2.0 * bq);
                biquad.set(1.0 + alpha * a, -2.0 * cos_w, 1.0 - alpha * a, 1.0 + alpha / a, -2.0 * cos_w, 1.0 - alpha / a);
            }
            _ => {
                let slope = (q * 0.8).clamp(0.15, 1.0);
                let alpha = sin_w * 0.5 * sqrt_f32(((a + 1.0 / a) * (1.0 / slope - 1.0) + 2.0).max(0.0));
                let root = 2.0 * sqrt_f32(a) * alpha;
                if band.kind == 2 {
                    biquad.set(
                        a * ((a + 1.0) - (a - 1.0) * cos_w + root),
                        2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w),
                        a * ((a + 1.0) - (a - 1.0) * cos_w - root),
                        (a + 1.0) + (a - 1.0) * cos_w + root,
                        -2.0 * ((a - 1.0) + (a + 1.0) * cos_w),
                        (a + 1.0) + (a - 1.0) * cos_w - root,
                    );
                } else {
                    biquad.set(
                        a * ((a + 1.0) + (a - 1.0) * cos_w + root),
                        -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w),
                        a * ((a + 1.0) + (a - 1.0) * cos_w - root),
                        (a + 1.0) - (a - 1.0) * cos_w + root,
                        2.0 * ((a - 1.0) - (a + 1.0) * cos_w),
                        (a + 1.0) - (a - 1.0) * cos_w - root,
                    );
                }
            }
        }
    }
}

fn run_channel(channel: &mut Channel, voice: &Voice, x: f32, delay_step: f32) -> f32 {
    let open = follow_input(channel, x);
    if open < 1.0e-4 {
        if channel.input_live {
            channel.silence();
        }
        return 0.0;
    }
    let write = channel.write;
    channel.write = (write + 1) & DELAY_MASK;
    let wet = match voice.kind {
        Kind::Scream => run_scream(channel, voice, x),
        Kind::Phaser(count) => run_phaser(channel, voice, x, count),
        Kind::Chord => {
            let mut sum = 0.0;
            for stage in channel.stages.iter_mut() {
                sum += run_stage(stage, voice, x, write, delay_step);
            }
            sum * (1.0 / 3.0)
        }
        Kind::Comb2 | Kind::Flanger2 => {
            let first = run_stage(&mut channel.stages[0], voice, x, write, delay_step);
            run_stage(&mut channel.stages[1], voice, first, write, delay_step)
        }
        _ => run_stage(&mut channel.stages[0], voice, x, write, delay_step),
    };
    let wet = finite(wet) * open;
    if voice.kind == Kind::Scream { wet } else { wet / (1.0 + 1.5 * voice.drive) }
}

/// -80 dB. A real zero crossing never stays under this for the quiet window.
fn follow_input(channel: &mut Channel, x: f32) -> f32 {
    if x.abs() > 1.0e-4 {
        channel.input_quiet = 0;
        channel.input_open = 1.0;
        channel.input_live = true;
        return 1.0;
    }
    if !channel.input_live {
        return 0.0;
    }
    channel.input_quiet = channel.input_quiet.saturating_add(1);
    if channel.input_quiet > channel.input_quiet_need {
        channel.input_open += channel.input_close * (0.0 - channel.input_open);
    }
    channel.input_open
}

fn run_stage(stage: &mut Stage, voice: &Voice, x: f32, write: usize, delay_step: f32) -> f32 {
    stage.delay += delay_step * (stage.target - stage.delay);
    let looped = stage.filter.run(lagrange(&stage.fb, write, stage.delay));
    let fed = if voice.ff != 0.0 { x + voice.ff * lagrange(&stage.ff, write, stage.delay) } else { x };
    let y = saturate(voice.input * fed + voice.sign * voice.res * looped);
    stage.fb[write] = y;
    stage.ff[write] = x;
    y
}

/// Low-pass with its band-pass fed back through a saturator.
/// Drive is that feedback. Positive feedback adds it; inverse subtracts it.
/// Dampen and the harmonic EQ sit on the band-pass, so they darken or focus the scream.
fn run_scream(channel: &mut Channel, voice: &Voice, x: f32) -> f32 {
    let scream = voice.drive;
    let shaped = channel.stages[0].filter.run(channel.scream_bp);
    // Unity small-signal gain: tanh(1.5 y) / 1.5 ≈ y, then scaled by 1.15.
    let bent = tanh_f32(1.5 * shaped) / 1.5;
    let polarity = -voice.sign;
    let u = finite(x * (1.0 + scream * 2.5) + polarity * scream * 1.15 * bent).clamp(-12.0, 12.0);
    let v3 = u - channel.scream_ic2;
    let v1 = channel.scream_a1 * channel.scream_ic1 + channel.scream_a2 * v3;
    let v2 = channel.scream_ic2 + channel.scream_a2 * channel.scream_ic1 + channel.scream_a3 * v3;
    channel.scream_ic1 = flush(2.0 * v1 - channel.scream_ic1).clamp(-32.0, 32.0);
    channel.scream_ic2 = flush(2.0 * v2 - channel.scream_ic2).clamp(-32.0, 32.0);
    channel.scream_bp = flush(channel.scream_k * v1).clamp(-32.0, 32.0);
    let wet = tanh_f32(v2 * (1.0 + scream * 1.5)) / (1.0 + 0.5 * voice.res + 0.7 * scream);
    finite(wet)
}

fn run_phaser(channel: &mut Channel, voice: &Voice, x: f32, count: usize) -> f32 {
    let feedback = voice.res * 0.9;
    let looped = channel.stages[0].filter.run(channel.phaser_fb);
    let mut w = saturate(x * (1.0 + 3.0 * voice.drive) + voice.sign * feedback * looped);
    let c = channel.allpass_coeff;
    for allpass in channel.allpass[..count].iter_mut() {
        let y = flush(c * w + allpass.x1 - c * allpass.y1);
        allpass.x1 = w;
        allpass.y1 = y;
        w = y;
    }
    channel.phaser_fb = w;
    (x + w) * 0.5 * (1.0 - 0.5 * feedback)
}

fn step_envelope(state: &mut State, attack: f32, decay: f32, sustain: f32, release: f32, curves: &[f32; 3], sr: f32) {
    let gate = state.held_count > 0;
    if state.retrigger {
        state.retrigger = false;
        state.env_stage = ENV_ATTACK;
        state.env_u = 0.0;
        state.env_from = state.env_level;
    } else if state.gate && !gate && state.env_stage != ENV_IDLE {
        state.env_stage = ENV_RELEASE;
        state.env_u = 0.0;
        state.env_from = state.env_level;
    }
    state.gate = gate;

    let level = match state.env_stage {
        ENV_ATTACK => {
            state.env_u += 1.0 / (attack.max(0.0005) * sr);
            if state.env_u >= 1.0 {
                state.env_stage = ENV_DECAY;
                state.env_u = 0.0;
                1.0
            } else {
                state.env_from + (1.0 - state.env_from) * curve(curves[0], state.env_u)
            }
        }
        ENV_DECAY => {
            state.env_u += 1.0 / (decay.max(0.001) * sr);
            if state.env_u >= 1.0 {
                state.env_stage = ENV_SUSTAIN;
                state.env_u = 0.0;
                sustain
            } else {
                1.0 + (sustain - 1.0) * curve(curves[1], state.env_u)
            }
        }
        ENV_SUSTAIN => sustain,
        ENV_RELEASE => {
            state.env_u += 1.0 / (release.max(0.001) * sr);
            if state.env_u >= 1.0 {
                state.env_stage = ENV_IDLE;
                state.env_u = 0.0;
                0.0
            } else {
                state.env_from * (1.0 - curve(curves[2], state.env_u))
            }
        }
        _ => 0.0,
    };
    state.env_level = finite(level).clamp(0.0, 1.0);
}

fn curve(shape: f32, u: f32) -> f32 {
    if shape.abs() < 0.001 {
        return u;
    }
    (exp_f32(shape * u) - 1.0) / (exp_f32(shape) - 1.0)
}

fn step_lfo(state: &mut State, shape: i32, synced: bool, rate: f32, beats: f64, transport: &Transport, index: usize, sr: f32) {
    if synced && transport.valid {
        let ppq = transport.ppq + index as f64 / transport.samples_per_beat;
        state.lfo_phase = ppq / beats;
    } else {
        let hz = if synced {
            let samples_per_beat = if transport.samples_per_beat > 0.0 { transport.samples_per_beat } else { sr as f64 * 0.5 };
            sr as f64 / (beats * samples_per_beat)
        } else {
            rate as f64
        };
        state.lfo_phase += hz / sr as f64;
        if state.lfo_phase > 1.0e6 {
            state.lfo_phase -= floor_f64(state.lfo_phase);
            state.lfo_cycle = floor_f64(state.lfo_phase) as i64;
        }
    }
    let cycle = floor_f64(state.lfo_phase) as i64;
    if cycle != state.lfo_cycle {
        state.lfo_cycle = cycle;
        if shape == 4 {
            state.lfo_hold = random_bipolar(&mut state.rng);
        }
    }
}

struct Transport {
    valid: bool,
    ppq: f64,
    samples_per_beat: f64,
}

fn read_transport() -> Transport {
    unsafe {
        let valid = *(TRANSPORT_VALID as *const i32) != 0;
        let ppq = *(TRANSPORT_PPQ as *const f64);
        let samples = *(TRANSPORT_SPB as *const f64);
        if valid && ppq.is_finite() && samples.is_finite() && samples > 1.0 {
            Transport { valid: true, ppq, samples_per_beat: samples }
        } else {
            Transport { valid: false, ppq: 0.0, samples_per_beat: 0.0 }
        }
    }
}

/// Plugin units, clamped to the declared range. Anything unreadable falls back to the default.
fn read(index: usize) -> f32 {
    let (min, max, default) = PARAMS[index];
    let raw = unsafe { *(PARAMETER_BASE as *const f32).add(index) };
    if raw.is_finite() { raw.clamp(min, max) } else { default }
}

fn read_index(index: usize) -> i32 {
    round_f32(read(index)) as i32
}

fn lagrange(buffer: &[f32; DELAY_LEN], write: usize, delay: f32) -> f32 {
    let pos = write as f32 - delay;
    let base = floor_f32(pos);
    let d = pos - base;
    let i1 = base as i32;
    let at = |offset: i32| -> f32 { buffer[((i1 + offset) as usize) & DELAY_MASK] };
    let (x0, x1, x2, x3) = (at(-1), at(0), at(1), at(2));
    let above = d + 1.0;
    let below = d - 1.0;
    let further = d - 2.0;
    -x0 * (d * below * further) / 6.0 + x1 * (above * below * further) / 2.0
        - x2 * (above * d * further) / 2.0
        + x3 * (above * d * below) / 6.0
}

/// Unity slope through zero, so the loop gain stays the resonance until the signal gets loud.
fn saturate(sample: f32) -> f32 {
    let sample = finite(sample).clamp(-3.0, 3.0);
    let square = sample * sample;
    sample * (27.0 + square) / (27.0 + 9.0 * square)
}

fn soft_limit(sample: f32) -> f32 {
    let sample = finite(sample);
    let magnitude = sample.abs();
    if magnitude <= 0.9 {
        sample
    } else {
        let extra = magnitude - 0.9;
        sample.signum() * (0.9 + 0.1 * extra / (0.1 + extra))
    }
}

fn db_to_gain(db: f32) -> f32 {
    powf_f32(10.0, db / 20.0)
}

/// Gain modulation adds in the knob's normalized range, then converts back to amplitude.
fn modulated_gain(base: f32, env_amount: f32, lfo_amount: f32, env: f32, lfo: f32) -> f32 {
    let norm = (base + env_amount * env + lfo_amount * lfo).clamp(0.0, 1.0);
    db_to_gain(norm * 48.0 - 24.0)
}

fn log10_f32(value: f32) -> f32 {
    ln_f32(value) * 0.434_294_5
}

fn multiply(a: (f32, f32), b: (f32, f32)) -> (f32, f32) {
    (a.0 * b.0 - a.1 * b.1, a.0 * b.1 + a.1 * b.0)
}

fn divide(a: (f32, f32), b: (f32, f32)) -> (f32, f32) {
    let den = (b.0 * b.0 + b.1 * b.1).max(1.0e-20);
    ((a.0 * b.0 + a.1 * b.1) / den, (a.1 * b.0 - a.0 * b.1) / den)
}

fn random_bipolar(rng: &mut u32) -> f32 {
    let mut value = *rng;
    if value == 0 {
        value = 0xA341_316C;
    }
    value ^= value << 13;
    value ^= value >> 17;
    value ^= value << 5;
    *rng = value;
    ((value >> 8) as f32) / 8_388_608.0 - 1.0
}

fn wrap01_f64(value: f64) -> f32 {
    (value - floor_f64(value)) as f32
}

fn floor_f32(value: f32) -> f32 {
    if !value.is_finite() {
        return 0.0;
    }
    let truncated = value as i32 as f32;
    if value >= 0.0 || value == truncated { truncated } else { truncated - 1.0 }
}

fn floor_f64(value: f64) -> f64 {
    if !value.is_finite() {
        return 0.0;
    }
    let truncated = value as i64 as f64;
    if value >= 0.0 || value == truncated { truncated } else { truncated - 1.0 }
}

fn round_f32(value: f32) -> f32 {
    floor_f32(value + 0.5)
}

fn exp_f32(value: f32) -> f32 {
    if !value.is_finite() || value > 80.0 {
        return 1.0e30;
    }
    if value < -80.0 {
        return 0.0;
    }
    let ln2 = 0.693_147_2_f32;
    let steps = round_f32(value / ln2) as i32;
    let fraction = value - (steps as f32) * ln2;
    let mut term = 1.0_f32;
    let mut sum = 1.0_f32;
    let mut k = 1.0_f32;
    while k <= 9.0 {
        term *= fraction / k;
        sum += term;
        k += 1.0;
    }
    ldexp_f32(sum, steps)
}

fn ldexp_f32(value: f32, steps: i32) -> f32 {
    if value == 0.0 || !value.is_finite() {
        return 0.0;
    }
    let bits = value.to_bits();
    let exponent = ((bits >> 23) & 0xff) as i32 + steps;
    if exponent <= 0 {
        return 0.0;
    }
    if exponent >= 255 {
        return if value > 0.0 { 1.0e30 } else { -1.0e30 };
    }
    f32::from_bits((bits & 0x807f_ffff) | ((exponent as u32) << 23))
}

fn ln_f32(value: f32) -> f32 {
    if !(value > 0.0) {
        return -80.0;
    }
    let bits = value.to_bits();
    let exponent = ((bits >> 23) & 0xff) as i32 - 127;
    let mantissa = f32::from_bits((bits & 0x007f_ffff) | 0x3f80_0000);
    let z = (mantissa - 1.0) / (mantissa + 1.0);
    let square = z * z;
    let mut term = z;
    let mut sum = 0.0_f32;
    let mut k = 1.0_f32;
    while k <= 15.0 {
        sum += term / k;
        term *= square;
        k += 2.0;
    }
    2.0 * sum + (exponent as f32) * 0.693_147_2
}

fn powf_f32(base: f32, exponent: f32) -> f32 {
    if exponent == 0.0 {
        return 1.0;
    }
    if !(base > 0.0) {
        return 0.0;
    }
    exp_f32(exponent * ln_f32(base))
}

fn sqrt_f32(value: f32) -> f32 {
    if !(value > 0.0) {
        return 0.0;
    }
    let mut guess = f32::from_bits((value.to_bits() >> 1) + (0x3f80_0000 >> 1));
    let mut step = 0;
    while step < 4 {
        guess = 0.5 * (guess + value / guess);
        step += 1;
    }
    guess
}

fn sin_f32(value: f32) -> f32 {
    if !value.is_finite() {
        return 0.0;
    }
    let mut angle = value - floor_f32(value / TAU) * TAU;
    if angle > PI {
        angle -= TAU;
    }
    if angle > PI * 0.5 {
        angle = PI - angle;
    } else if angle < -PI * 0.5 {
        angle = -PI - angle;
    }
    let square = angle * angle;
    angle * (1.0 - square * (1.0 / 6.0 - square * (1.0 / 120.0 - square * (1.0 / 5040.0 - square / 362_880.0))))
}

fn cos_f32(value: f32) -> f32 {
    sin_f32(value + PI * 0.5)
}

fn tanh_f32(value: f32) -> f32 {
    let x = finite(value);
    let magnitude = x.abs();
    if magnitude < 1.0e-4 {
        return x;
    }
    if magnitude > 8.0 {
        return if x > 0.0 { 1.0 } else { -1.0 };
    }
    let raised = exp_f32(-2.0 * magnitude);
    let y = (1.0 - raised) / (1.0 + raised);
    if x < 0.0 { -y } else { y }
}

fn tan_f32(value: f32) -> f32 {
    let c = cos_f32(value);
    sin_f32(value) / if c.abs() < 1.0e-6 { 1.0e-6 } else { c }
}

fn atan2_f32(y: f32, x: f32) -> f32 {
    if x == 0.0 && y == 0.0 {
        return 0.0;
    }
    let (ax, ay) = (x.abs(), y.abs());
    let swap = ay > ax;
    let t = if swap { ax / ay } else { ay / ax };
    let s = t * t;
    let mut angle = t * (0.999_866 + s * (-0.330_299_5 + s * (0.180_141 + s * (-0.085_133 + s * 0.020_835_1))));
    if swap {
        angle = PI * 0.5 - angle;
    }
    if x < 0.0 {
        angle = PI - angle;
    }
    if y < 0.0 { -angle } else { angle }
}

fn sanitize(sample: f32) -> f32 {
    if sample.is_finite() && sample.abs() <= 8.0 { sample } else { 0.0 }
}

fn finite(sample: f32) -> f32 {
    if sample.is_finite() { sample } else { 0.0 }
}

fn flush(sample: f32) -> f32 {
    let sample = finite(sample);
    if sample.abs() < 1.0e-20 { 0.0 } else { sample }
}
