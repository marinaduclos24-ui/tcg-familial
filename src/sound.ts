// Sons de l'ouverture des boosters, fabriqués directement par le navigateur
// (Web Audio) : aucun fichier audio. Chaque son grandit avec la rareté.

import type { Rarity } from './cards'

export type Cue = 'charge' | 'tear' | 'flash' | 'tension'

const KEY = 'tcg-sons'

export function isSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* sans importance */
  }
}

// ---------- outils ----------

function noiseBuffer(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const buf = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * seconds)), ac.sampleRate)
  const d = buf.getChannelData(0)
  let s = 12345
  for (let i = 0; i < d.length; i++) {
    s = (s * 16807) % 2147483647
    d[i] = (s / 2147483647) * 2 - 1
  }
  return buf
}

function noise(ac: BaseAudioContext, seconds: number): AudioBufferSourceNode {
  const n = ac.createBufferSource()
  n.buffer = noiseBuffer(ac, seconds)
  return n
}

/** Petite réverbération (écho qui s'éteint) : renvoie l'entrée à utiliser. */
function reverb(ac: BaseAudioContext, out: AudioNode, wet = 0.32): AudioNode {
  const input = ac.createGain()
  const delay = ac.createDelay(1)
  delay.delayTime.value = 0.13
  const fb = ac.createGain()
  fb.gain.value = 0.42
  const tone = ac.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 3200
  const w = ac.createGain()
  w.gain.value = wet
  input.connect(out)
  input.connect(delay)
  delay.connect(tone)
  tone.connect(fb)
  fb.connect(delay)
  tone.connect(w)
  w.connect(out)
  return input
}

function tone(
  ac: BaseAudioContext, out: AudioNode, t: number,
  type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.01,
) {
  const o = ac.createOscillator()
  const g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g)
  g.connect(out)
  o.start(t)
  o.stop(t + dur + 0.05)
}

// ---------- les trois temps de l'ouverture ----------

/** Montée en tension pendant le tremblement (~1 s). */
function charge(ac: BaseAudioContext, out: AudioNode, t: number) {
  const dur = 1.05
  const n = noise(ac, dur + 0.2)
  const bp = ac.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 1.4
  bp.frequency.setValueAtTime(250, t)
  bp.frequency.exponentialRampToValueAtTime(3200, t + dur)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.5, t + dur)
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.08)
  n.connect(bp)
  bp.connect(g)
  g.connect(out)
  n.start(t)
  n.stop(t + dur + 0.2)
  tone(ac, out, t, 'sine', 70, 260, dur, 0.34, 0.5)
  const lp = ac.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 900
  lp.connect(out)
  tone(ac, lp, t, 'sawtooth', 140, 520, dur, 0.12, 0.6)
}

/** La fissure s'ouvre : craquements de papier doré. */
function tear(ac: BaseAudioContext, out: AudioNode, t: number) {
  const dur = 0.5
  const n = noise(ac, dur + 0.1)
  const hp = ac.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 1400
  const g = ac.createGain()
  g.gain.setValueAtTime(0, t)
  let s = 7
  for (let x = 0; x < dur; x += 0.011) {
    s = (s * 16807) % 2147483647
    const r = s / 2147483647
    g.gain.setValueAtTime((r > 0.35 ? r : 0.05) * 0.55 * (1 - x / dur), t + x)
  }
  g.gain.setValueAtTime(0, t + dur)
  n.connect(hp)
  hp.connect(g)
  g.connect(out)
  n.start(t)
  n.stop(t + dur + 0.1)
  tone(ac, out, t, 'triangle', 320, 90, 0.35, 0.18, 0.005)
}

/** Ralenti d'une légendaire : battements de cœur et note qui monte, juste avant le flash. */
function tension(ac: BaseAudioContext, out: AudioNode, t: number) {
  const beats = [0, 0.26, 0.62, 0.86]
  beats.forEach((b, i) => {
    const p = 0.55 + i * 0.12
    tone(ac, out, t + b, 'sine', 90, 38, 0.22, p, 0.006)
    tone(ac, out, t + b, 'triangle', 180, 60, 0.12, p * 0.25, 0.004)
  })
  const rv = reverb(ac, out, 0.3)
  tone(ac, rv, t, 'sine', 320, 1900, 1.3, 0.1, 0.9)
  tone(ac, rv, t + 0.1, 'triangle', 640, 3600, 1.2, 0.04, 0.9)
}

const NOTES = [659.25, 783.99, 987.77, 1318.51, 1567.98, 1975.53] // mi sol si mi sol si
const COUNT: Record<Rarity, number> = { commune: 2, rare: 3, epique: 4, legendaire: 6 }

/** Le flash : grondement, souffle, puis carillon dont la richesse dépend de la rareté. */
function flash(ac: BaseAudioContext, out: AudioNode, t: number, rarity: Rarity) {
  const big = rarity === 'epique' || rarity === 'legendaire'
  const power = { commune: 0.7, rare: 0.85, epique: 1, legendaire: 1.15 }[rarity]
  // grondement grave
  tone(ac, out, t, 'sine', 120, 34, 1.3, 0.95 * power, 0.012)
  tone(ac, out, t, 'triangle', 240, 60, 0.6, 0.25 * power, 0.01)
  // souffle de lumière qui retombe
  const n = noise(ac, 1.6)
  const lp = ac.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(7000, t)
  lp.frequency.exponentialRampToValueAtTime(260, t + 1.3)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.55 * power, t + 0.03)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4)
  n.connect(lp)
  lp.connect(g)
  g.connect(out)
  n.start(t)
  n.stop(t + 1.6)
  // carillon dans la réverbération
  const rv = reverb(ac, out, big ? 0.42 : 0.3)
  const count = COUNT[rarity]
  for (let i = 0; i < count; i++) {
    const at = t + 0.12 + i * (rarity === 'legendaire' ? 0.1 : 0.12)
    const f = NOTES[i]
    tone(ac, rv, at, 'sine', f, f, 1.6 + i * 0.1, 0.22, 0.006)
    tone(ac, rv, at, 'triangle', f * 2, f * 2, 0.9, 0.07, 0.006)
  }
  // nappe de voix (épique et légendaire)
  if (big) {
    const root = rarity === 'legendaire' ? [164.81, 207.65, 246.94, 329.63] : [164.81, 196, 246.94]
    const pad = ac.createGain()
    const plp = ac.createBiquadFilter()
    plp.type = 'lowpass'
    plp.frequency.setValueAtTime(500, t)
    plp.frequency.exponentialRampToValueAtTime(2600, t + 0.9)
    pad.gain.setValueAtTime(0.0001, t + 0.05)
    pad.gain.exponentialRampToValueAtTime(rarity === 'legendaire' ? 0.2 : 0.13, t + 0.6)
    pad.gain.exponentialRampToValueAtTime(0.0001, t + 2.6)
    plp.connect(pad)
    pad.connect(rv)
    for (const f of root) {
      for (const det of [-6, 6]) {
        const o = ac.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = f
        o.detune.value = det
        o.connect(plp)
        o.start(t + 0.05)
        o.stop(t + 2.7)
      }
    }
    // étincelles aiguës
    let s = rarity === 'legendaire' ? 31 : 17
    const sparks = rarity === 'legendaire' ? 14 : 7
    for (let i = 0; i < sparks; i++) {
      s = (s * 16807) % 2147483647
      const r = s / 2147483647
      tone(ac, rv, t + 0.5 + i * 0.11 + r * 0.05, 'sine', 2800 + r * 2600, 2800 + r * 2600, 0.5, 0.06, 0.004)
    }
  }
  if (rarity === 'legendaire') tone(ac, out, t + 0.1, 'sine', 55, 55, 1.8, 0.4, 0.15) // fond grave durable
}

/** Petit carillon quand une carte épique ou légendaire apparaît. */
function chime(ac: BaseAudioContext, out: AudioNode, t: number, rarity: Rarity) {
  const rv = reverb(ac, out, 0.35)
  const seq = rarity === 'legendaire' ? [987.77, 1318.51, 1975.53] : [783.99, 1174.66]
  seq.forEach((f, i) => tone(ac, rv, t + i * 0.09, 'sine', f, f, 1.1, 0.16, 0.006))
}

/** Une carte qui glisse puis se pose sur la pile (discret, légèrement différent à chaque fois). */
function swipe(ac: BaseAudioContext, out: AudioNode, t: number, v = 0.5) {
  const k = 0.85 + v * 0.3 // variation de hauteur
  // 1. frottement du carton qui glisse
  const n = noise(ac, 0.3)
  const bp = ac.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 0.9
  bp.frequency.setValueAtTime(1300 * k, t)
  bp.frequency.exponentialRampToValueAtTime(4800 * k, t + 0.16)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.035)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
  n.connect(bp)
  bp.connect(g)
  g.connect(out)
  n.start(t)
  n.stop(t + 0.3)
  // 2. la carte suivante se pose : petit claquement mat
  const at = t + 0.17
  const tap = noise(ac, 0.1)
  const lp = ac.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 2200 * k
  const tg = ac.createGain()
  tg.gain.setValueAtTime(0.0001, at)
  tg.gain.exponentialRampToValueAtTime(0.22, at + 0.004)
  tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.06)
  tap.connect(lp)
  lp.connect(tg)
  tg.connect(out)
  tap.start(at)
  tap.stop(at + 0.1)
  tone(ac, out, at, 'sine', 190 * k, 95 * k, 0.07, 0.16, 0.003)
}

// Exposés pour fabriquer des extraits d'écoute (hors ligne) : voir les essais.
export const synth = { charge, tear, flash, chime, swipe, tension }

// ---------- lecture dans le navigateur ----------

type AC = typeof AudioContext
let ctx: AudioContext | null = null
let master: AudioNode | null = null

function getCtx(): AudioContext | null {
  if (ctx) return ctx
  const Ctor: AC | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext
  if (!Ctor) return null
  ctx = new Ctor()
  const comp = ctx.createDynamicsCompressor()
  const vol = ctx.createGain()
  vol.gain.value = 0.8
  comp.connect(vol)
  vol.connect(ctx.destination)
  master = comp
  return ctx
}

/** À appeler lors d'un toucher : les navigateurs n'autorisent le son qu'après un geste. */
export function unlockAudio() {
  const ac = getCtx()
  if (ac && ac.state !== 'running') ac.resume().catch(() => {})
}

if (typeof window !== 'undefined') {
  const once = () => unlockAudio()
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(ev, once, { passive: true })
  }
}

function withCtx(fn: (ac: AudioContext, out: AudioNode, t: number) => void) {
  if (!isSoundOn()) return
  const ac = getCtx()
  if (!ac || !master) return
  if (ac.state !== 'running') ac.resume().catch(() => {})
  try {
    fn(ac, master, ac.currentTime + 0.02)
  } catch {
    /* un problème de son ne doit jamais gêner le jeu */
  }
}

export function playCue(cue: Cue, rarity: Rarity | null) {
  withCtx((ac, out, t) => {
    if (cue === 'charge') charge(ac, out, t)
    else if (cue === 'tear') tear(ac, out, t)
    else if (cue === 'tension') tension(ac, out, t)
    else flash(ac, out, t, rarity ?? 'commune')
  })
}

export function playCardChime(rarity: Rarity) {
  withCtx((ac, out, t) => chime(ac, out, t, rarity))
}

export function playSwipe() {
  withCtx((ac, out, t) => swipe(ac, out, t, Math.random()))
}
