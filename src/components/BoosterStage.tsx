import { useEffect, useMemo, useRef, useState } from 'react'
import type { Rarity } from '../cards'
import { playCue, unlockAudio } from '../sound'

// Booster et animation d'ouverture, entièrement dessinés par le navigateur
// (aucune vidéo) : repos flottant, fissure de haut en bas, déchirure en deux
// moitiés, éclats dorés, flash plein écran. L'animation s'arrête au moment où
// l'écran est tout blanc et appelle onPeak() : l'écran de révélation prend le
// relais avec un flash qui s'éteint.


type Pal = { c1: string; c2: string; rgb: string; burst: number; shards: number }
const IDLE: Pal = { c1: '#a99bff', c2: '#5b3fd0', rgb: '188,176,255', burst: 80, shards: 22 }
const PAL: Record<Rarity, Pal> = {
  commune: { c1: '#bcd4ff', c2: '#5c7bd9', rgb: '188,212,255', burst: 80, shards: 22 },
  rare: { c1: '#79b8ff', c2: '#2f6fe0', rgb: '121,184,255', burst: 120, shards: 30 },
  epique: { c1: '#d09bff', c2: '#7b3fe0', rgb: '208,155,255', burst: 180, shards: 40 },
  legendaire: { c1: '#ffe39a', c2: '#e08a1c', rgb: '255,227,154', burst: 280, shards: 60 },
}

const base = import.meta.env.BASE_URL
const SWX = 0.528 // centre du swirl dans l'image du booster
const SWY = 0.502
const RATIO = 1.867 // hauteur / largeur du booster
const N = 28 // segments de la ligne de déchirure
const T_FLASH = 1150 // début du flash (ms depuis le toucher)
const T_PEAK = 1675 // écran tout blanc : on passe à la révélation
const T_HOLD = 950 // si le serveur n'a pas encore répondu, on attend ici

function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

// Ligne de déchirure en dents de scie (même tracé pour la fissure et les deux moitiés)
const ZX: number[] = (() => {
  const R = rng(11)
  let w = 0
  const out: number[] = []
  for (let i = 0; i <= N; i++) {
    w += (R() - 0.5) * 0.03
    w *= 0.8
    out.push(50 + w * 100 + (i % 2 ? 1 : -1) * (0.6 + R() * 0.9))
  }
  return out
})()
const CLIP_L = `polygon(0 0,${ZX.map((x, i) => `${(x + 0.3).toFixed(2)}% ${((i / N) * 100).toFixed(2)}%`).join(',')},0 100%)`
const CLIP_R = `polygon(100% 0,${ZX.map((x, i) => `${x.toFixed(2)}% ${((i / N) * 100).toFixed(2)}%`).join(',')},100% 100%)`

const ease = {
  out: (x: number) => 1 - Math.pow(1 - x, 3),
  in: (x: number) => x * x * x,
  io: (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
}
const cl = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)))

type Burst = { a: number; sp: number; s: number; l: number; d: number; g: number }
type Shard = { y: number; dir: number; v: number; w: number; h: number; rs: number; r0: number; up: number; l: number }

function makeBurst(pal: Pal, seed: number) {
  const R = rng(99 + seed)
  const burst: Burst[] = []
  for (let i = 0; i < pal.burst; i++) {
    burst.push({ a: R() * 6.283, sp: 0.35 + R() * 1.5, s: 1 + R() * 2.6, l: 0.7 + R() * 0.9, d: R() * 0.25, g: R() })
  }
  const shards: Shard[] = []
  for (let i = 0; i < pal.shards; i++) {
    shards.push({
      y: R(), dir: R() < 0.5 ? -1 : 1, v: 0.25 + R() * 0.9, w: 3 + R() * 7, h: 6 + R() * 14,
      rs: (R() - 0.5) * 16, r0: R() * 6.28, up: (R() - 0.55) * 0.8, l: 0.9 + R() * 0.7,
    })
  }
  return { burst, shards }
}

const DUST = (() => {
  const R = rng(5)
  return Array.from({ length: 70 }, () => ({ x: R(), y: R(), s: 0.4 + R() * 1.5, v: 0.01 + R() * 0.03, p: R() * 6.28, o: 0.2 + R() * 0.6 }))
})()

type Props = {
  /** true dès le toucher : l'animation d'ouverture tourne */
  opening: boolean
  /** meilleure rareté du booster, connue quand le serveur a répondu */
  rarity: Rarity | null
  onTrigger: () => void
  onPeak: () => void
}

const LITE_KEY = 'tcg-leger'
const readLite = () => {
  try {
    return localStorage.getItem(LITE_KEY) === '1'
  } catch {
    return false
  }
}

export default function BoosterStage({ opening, rarity, onTrigger, onPeak }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const fxBack = useRef<HTMLCanvasElement>(null)
  const fxFront = useRef<HTMLCanvasElement>(null)
  const crackEl = useRef<HTMLCanvasElement>(null)
  const aura = useRef<HTMLDivElement>(null)
  const pack = useRef<HTMLDivElement>(null)
  const gap = useRef<HTMLDivElement>(null)
  const gapGlow = useRef<HTMLDivElement>(null)
  const hl = useRef<HTMLDivElement>(null)
  const hr = useRef<HTMLDivElement>(null)
  const white = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)

  // Valeurs lues par la boucle d'animation sans la relancer
  const live = useRef({ opening, rarity, onPeak })
  live.current = { opening, rarity, onPeak }

  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)

  const palette = rarity ? PAL[rarity] : IDLE
  const rootStyle = useMemo(
    () => ({ ['--c1' as string]: palette.c1, ['--c2' as string]: palette.c2 }) as React.CSSProperties,
    [palette],
  )

  // On attend que les images du booster soient décodées avant de l'afficher
  useEffect(() => {
    let alive = true
    const load = (src: string) => {
      const im = new Image()
      im.src = src
      return im.decode ? im.decode().catch(() => {}) : Promise.resolve()
    }
    Promise.all([load(`${base}anim/pack.webp`), load(`${base}anim/pack_clair.webp`)]).then(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const rootEl = root.current
    const backC = fxBack.current
    const frontC = fxFront.current
    const crackC = crackEl.current
    if (!rootEl || !backC || !frontC || !crackC) return
    const ctx = backC.getContext('2d')
    const fc = frontC.getContext('2d')
    const kx = crackC.getContext('2d')
    if (!ctx || !fc || !kx) return
    const packEl = pack.current!
    const gapEl = gap.current!
    const glowEl = gapGlow.current!
    const auraEl = aura.current!
    const whiteEl = white.current!
    const halves = [hl.current!, hr.current!]
    const swirls = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-swirl'))
    const cores = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-core2'))
    const bands = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-swband'))
    const bandImgs = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-swimg'))

    let lite = readLite() // mode léger : moins d'effets sur les téléphones modestes
    let W = 0, H = 0, PW = 0, PH = 0, DPR = 1, BW = 0
    const size = () => {
      const dpr = window.devicePixelRatio || 1
      DPR = lite ? 1 : Math.min(1.5, dpr)
      W = rootEl.clientWidth
      H = rootEl.clientHeight
      for (const c of [backC, frontC]) {
        c.width = Math.round(W * DPR)
        c.height = Math.round(H * DPR)
      }
      PH = Math.min(H * 0.6, 640, W * 0.8 * RATIO)
      PW = PH / RATIO
      crackC.width = Math.round(PW * DPR)
      crackC.height = Math.round(PH * DPR)
      rootEl.style.setProperty('--pw', PW + 'px')
      rootEl.style.setProperty('--ph', PH + 'px')
      BW = PW * 0.36
      const D = PW * 0.64
      const C = PW * 0.5
      for (const sw of swirls) {
        sw.style.width = sw.style.height = D + 'px'
        sw.style.left = SWX * PW - D / 2 + 'px'
        sw.style.top = SWY * PH - D / 2 + 'px'
        sw.style.backgroundSize = `${PW}px ${PH}px`
        sw.style.backgroundPosition = `${-(SWX * PW - D / 2)}px ${-(SWY * PH - D / 2)}px`
      }
      for (const co of cores) {
        co.style.width = co.style.height = C + 'px'
        co.style.left = SWX * PW - C / 2 + 'px'
        co.style.top = SWY * PH - C / 2 + 'px'
      }
      for (const b of bands) {
        b.style.width = BW + 'px'
      }
      for (const im of bandImgs) {
        im.style.width = PW + 'px'
        im.style.height = PH + 'px'
      }
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(rootEl)

    // reflet : une fenêtre étroite qui glisse (transform uniquement) et laisse voir la version éclaircie du booster
    const TAN = Math.tan((14 * Math.PI) / 180)
    const setShine = (p: number) => {
      const x = -BW + p * (PW + PH * TAN + BW * 1.2)
      const t1 = `translateX(${x.toFixed(1)}px) skewX(-14deg)`
      const t2 = `skewX(14deg) translateX(${(-x).toFixed(1)}px)`
      for (const b of bands) b.style.transform = t1
      for (const im of bandImgs) im.style.transform = t2
    }

    let crackDrawn = false
    const drawCrack = (g: number, strong: number, rgb: string) => {
      if (g <= 0) {
        if (crackDrawn) {
          kx.setTransform(1, 0, 0, 1, 0, 0)
          kx.clearRect(0, 0, crackC.width, crackC.height)
          crackDrawn = false
        }
        return
      }
      crackDrawn = true
      kx.setTransform(DPR, 0, 0, DPR, 0, 0)
      kx.clearRect(0, 0, PW, PH)
      const n = Math.floor(g * N)
      const f = g * N - n
      const P: number[][] = []
      for (let i = 0; i <= n; i++) P.push([(ZX[i] / 100) * PW, (i / N) * PH])
      if (n < N) {
        const a = P[P.length - 1]
        const x = (ZX[n + 1] / 100) * PW
        const y = ((n + 1) / N) * PH
        P.push([a[0] + (x - a[0]) * f, a[1] + (y - a[1]) * f])
      }
      kx.lineCap = 'round'
      kx.lineJoin = 'round'
      const path = () => {
        kx.beginPath()
        kx.moveTo(P[0][0], P[0][1])
        for (let i = 1; i < P.length; i++) kx.lineTo(P[i][0], P[i][1])
      }
      kx.globalCompositeOperation = 'lighter'
      kx.strokeStyle = `rgba(${rgb},.35)`
      kx.lineWidth = 26 * strong
      path()
      kx.stroke()
      kx.strokeStyle = 'rgba(255,230,160,.6)'
      kx.lineWidth = 11 * strong
      path()
      kx.stroke()
      kx.strokeStyle = '#fff'
      kx.lineWidth = 3.5 * strong
      path()
      kx.stroke()
      const e = P[P.length - 1]
      const gr = kx.createRadialGradient(e[0], e[1], 0, e[0], e[1], 34)
      gr.addColorStop(0, 'rgba(255,255,255,.95)')
      gr.addColorStop(1, 'rgba(255,220,140,0)')
      kx.fillStyle = gr
      kx.beginPath()
      kx.arc(e[0], e[1], 34, 0, 6.283)
      kx.fill()
      kx.globalCompositeOperation = 'source-over'
    }

    let raf = 0
    let last = performance.now()
    let ov = -1 // temps d'animation virtuel depuis le toucher (ms), -1 = repos
    let wasOpening = false
    let peaked = false
    let tearDone = false
    let flashDone = false
    let tensionDone = false
    let burstKey = ''
    let B = makeBurst(IDLE, 0)
    let ema = 16
    let frames = 0
    let slow = 0
    let frontDirty = false
    let lastShake = false

    const frame = (now: number) => {
      const t = now
      const raw = Math.min(100, now - last)
      const dt = Math.min(50, raw)
      last = now
      // détection d'un téléphone qui peine : on passe (définitivement) en mode léger
      frames++
      if (frames > 20) {
        ema = ema * 0.92 + raw * 0.08
        slow = ema > 27 ? slow + 1 : Math.max(0, slow - 2)
        if (!lite && slow > 45) {
          lite = true
          try {
            localStorage.setItem(LITE_KEY, '1')
          } catch {
            /* sans importance */
          }
          size()
        }
      }
      const L = live.current
      const pal = L.rarity ? PAL[L.rarity] : IDLE
      const key = L.rarity ?? 'idle'
      if (key !== burstKey) {
        burstKey = key
        B = makeBurst(pal, L.rarity ? ['commune', 'rare', 'epique', 'legendaire'].indexOf(L.rarity) : 0)
      }
      // horloge de l'ouverture (elle attend la réponse du serveur au point T_HOLD)
      if (L.opening && !wasOpening) {
        ov = 0
        peaked = false
        tearDone = false
        flashDone = false
        tensionDone = false
        playCue('charge', null)
      }
      if (!L.opening) {
        ov = -1
        peaked = false
      }
      wasOpening = L.opening
      if (ov >= 0 && !peaked) {
        // Légendaire : ralenti juste avant le flash, pour faire monter la tension
        let rate = 1
        if (L.rarity === 'legendaire' && ov >= 800 && ov < 1200) {
          rate = 1 - 0.72 * Math.pow(Math.sin(Math.PI * cl(ov, 800, 1200)), 0.5)
          if (!tensionDone && ov >= 850) {
            tensionDone = true
            playCue('tension', L.rarity)
          }
        }
        if (!(ov >= T_HOLD && !L.rarity)) ov += dt * rate
        if (ov >= 1000 && !tearDone) {
          tearDone = true
          playCue('tear', L.rarity)
        }
        if (ov >= T_FLASH && !flashDone) {
          flashDone = true
          playCue('flash', L.rarity)
        }
        if (ov >= T_PEAK) {
          ov = T_PEAK
          peaked = true
          L.onPeak()
        }
      }
      const o = ov

      ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const cx = W / 2
      const cy = H / 2
      const M = Math.max(W, H)
      if (!lite) {
        for (const d of DUST) {
          const y = (((d.y - (t / 1000) * d.v) % 1) + 1) % 1
          const a = d.o * (0.55 + 0.45 * Math.sin(t / 900 + d.p))
          ctx.fillStyle = `rgba(255,236,190,${a.toFixed(3)})`
          ctx.beginPath()
          ctx.arc(d.x * W, y * H, d.s, 0, 6.283)
          ctx.fill()
        }
      }

      const bob = Math.sin(t / 900) * 8
      let px = 0, py = bob, pr = Math.sin(t / 1300) * 1.2, ps = 1
      let e = 0, hOp = 1, gapO = 0, gapW = 0, crack = 0, strong = 1
      let auraO = 0.55 + 0.15 * Math.sin(t / 700), auraS = 1
      let fO = 0, fS = 0.05, rO = 0, rRot = 0, wO = 0
      let boost = 0
      let spin = t * 0.022
      let pul = 0.5 + 0.5 * Math.sin(t / 650)
      let shineP = (t % 4600) / 4600
      let shake = false
      let frontUsed = false

      if (o >= 0) {
        const ch = cl(o, 0, 1000)
        const shk = ease.in(ch) * 6.5
        px = Math.sin(t / 16) * shk
        py = bob * (1 - ch) + Math.cos(t / 13) * shk * 0.7
        pr = Math.sin(t / 21) * shk * 0.35
        ps = 1 + ease.in(ch) * 0.06
        auraO = 0.55 + ease.in(ch) * 0.9
        auraS = 1 + ease.in(ch) * 0.25
        shineP = cl(o, 0, 900)
        spin = t * 0.022 + ease.in(cl(o, 0, 1100)) * 1100
        pul = 1
        boost = ease.in(cl(o, 0, 1000))
        crack = ease.io(cl(o, 250, 1000))
        strong = 1 + cl(o, 700, 1000) * 0.6
        const sp = cl(o, 1000, 1600)
        if (sp > 0) {
          e = ease.out(sp)
          px = 0
          py = 0
          pr = 0
          ps = 1.06 + e * 0.1
          hOp = 1 - ease.in(cl(o, 1250, 1750))
          gapO = Math.min(1, sp * 4) * (1 - cl(o, 1550, 1950))
          gapW = PW * 0.04 + e * PW * 1.25
          crack = 0
        }
        const f1 = cl(o, T_FLASH, 1650)
        fS = 0.05 + ease.out(f1)
        fO = f1 > 0 ? 1 : 0
        rO = Math.min(1, f1 * 1.6)
        rRot = o * 0.012
        const wp = Math.sin(Math.PI * cl(o, T_FLASH + 100, 2100))
        wO = Math.pow(Math.max(0, wp), 1.6)

        // ----- couche du dessus : flash, rayons, onde de choc, particules -----
        fc.setTransform(DPR, 0, 0, DPR, 0, 0)
        fc.clearRect(0, 0, W, H)
        frontUsed = true
        if (fO > 0) {
          const R = fS * M * 1.3
          const g = fc.createRadialGradient(cx, cy, 0, cx, cy, R)
          g.addColorStop(0, '#fff')
          g.addColorStop(0.22, '#fff')
          g.addColorStop(0.48, pal.c1)
          g.addColorStop(0.7, pal.c2)
          g.addColorStop(1, pal.c2 + '00')
          fc.fillStyle = g
          fc.fillRect(0, 0, W, H)
          // rayons
          const R2 = (0.25 + fS * 0.9) * M * 1.1
          const N2 = lite ? 10 : 18
          const gr = fc.createRadialGradient(cx, cy, 0, cx, cy, R2)
          gr.addColorStop(0, `rgba(255,255,255,${(0.85 * rO).toFixed(3)})`)
          gr.addColorStop(0.78, 'rgba(255,255,255,0)')
          fc.globalCompositeOperation = 'lighter'
          fc.fillStyle = gr
          fc.beginPath()
          const step = (Math.PI * 2) / N2
          const hw = step * 0.2
          const a0 = (rRot * Math.PI) / 180
          for (let k = 0; k < N2; k++) {
            const a = a0 + k * step
            fc.moveTo(cx, cy)
            fc.lineTo(cx + Math.cos(a - hw) * R2, cy + Math.sin(a - hw) * R2)
            fc.lineTo(cx + Math.cos(a + hw) * R2, cy + Math.sin(a + hw) * R2)
            fc.closePath()
          }
          fc.fill()
          fc.globalCompositeOperation = 'source-over'
        }
        // onde de choc
        const wv = cl(o, T_FLASH, 2000)
        if (wv > 0 && wv < 1) {
          const rad = ease.out(wv) * M * 0.95
          fc.lineWidth = 2 + (1 - wv) * 12
          fc.strokeStyle = `rgba(${pal.rgb},${((1 - wv) * 0.8).toFixed(3)})`
          fc.beginPath()
          fc.arc(cx, cy, rad, 0, 6.283)
          fc.stroke()
        }
        // particules
        const bo = o - T_FLASH
        if (bo > 0) {
          const pn = lite ? Math.floor(B.burst.length * 0.35) : B.burst.length
          for (let i = 0; i < pn; i++) {
            const p = B.burst[i]
            const age = bo / 1000 - p.d
            if (age <= 0 || age > p.l) continue
            const k = age / p.l
            const dist = (1 - Math.pow(1 - Math.min(1, age * 1.6), 2)) * p.sp * M * 0.9
            const x = cx + Math.cos(p.a) * dist
            const y = cy + Math.sin(p.a) * dist + age * age * 60
            const al = (1 - k) * (1 - k)
            fc.fillStyle = `rgba(${p.g > 0.5 ? '255,246,210' : pal.rgb},${al.toFixed(3)})`
            fc.beginPath()
            fc.arc(x, y, p.s * (1 - k * 0.5), 0, 6.283)
            fc.fill()
            if (!lite && p.s > 2.2) {
              fc.fillStyle = `rgba(${pal.rgb},${(al * 0.35).toFixed(3)})`
              fc.beginPath()
              fc.arc(x, y, p.s * 3, 0, 6.283)
              fc.fill()
            }
          }
        }
        // éclats de feuille dorée arrachés à l'emballage (sous le booster)
        const so = (o - 1000) / 1000
        if (so > 0) {
          const ox = cx
          const oy = cy - PH * 0.5
          const sn = lite ? Math.floor(B.shards.length * 0.5) : B.shards.length
          for (let i = 0; i < sn; i++) {
            const h = B.shards[i]
            if (so > h.l) continue
            const kk = so / h.l
            const xx = ox + h.dir * (PW * 0.05 + h.v * so * PW * 1.7)
            const yy = oy + h.y * PH + h.up * so * PH * 0.5 + so * so * PH * 0.55
            ctx.save()
            ctx.translate(xx, yy)
            ctx.rotate(h.r0 + h.rs * so)
            ctx.globalAlpha = Math.max(0, 1 - kk * kk)
            ctx.fillStyle = '#e6a93a'
            ctx.fillRect(-h.w / 2, -h.h / 2, h.w, h.h)
            ctx.fillStyle = '#fff3c0'
            ctx.fillRect(-h.w / 2, -h.h / 2, h.w * 0.4, h.h)
            ctx.restore()
          }
        }
        const q = cl(o, 1000, 1450)
        shake = q > 0 && q < 1
        if (shake) {
          const A = (1 - q) * (1 - q) * 14
          rootEl.style.transform = `translate(${(Math.sin(t / 23) * A).toFixed(1)}px,${(Math.cos(t / 19) * A * 0.7).toFixed(1)}px)`
        }
      } else if (!lite) {
        // étincelles qui montent le long du booster au repos
        for (let j = 0; j < 14; j++) {
          const ph = (t / 2600 + j * 0.137) % 1
          const x2 = cx + Math.sin(j * 12.9 + ph * 3) * PW * 0.55
          const y2 = cy + PH * 0.5 - ph * PH * 1.05 + bob
          const a2 = Math.sin(Math.PI * ph)
          ctx.fillStyle = `rgba(255,226,150,${(a2 * 0.8).toFixed(3)})`
          ctx.beginPath()
          ctx.arc(x2, y2, 1 + (j % 3) * 0.7, 0, 6.283)
          ctx.fill()
        }
      }
      if (!frontUsed && frontDirty) {
        fc.setTransform(1, 0, 0, 1, 0, 0)
        fc.clearRect(0, 0, frontC.width, frontC.height)
      }
      frontDirty = frontUsed
      if (!shake && lastShake) rootEl.style.transform = ''
      lastShake = shake

      setShine(shineP)
      const rot = `rotate(${spin.toFixed(1)}deg)`
      for (const s2 of swirls) s2.style.transform = rot
      const co = String(0.25 + 0.35 * pul + boost * 0.5)
      const cs = `scale(${(1 + 0.12 * pul).toFixed(3)})`
      for (const c of cores) {
        c.style.opacity = co
        c.style.transform = cs
      }
      packEl.style.transform = `translate(-50%,-50%) translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${pr.toFixed(2)}deg) scale(${ps.toFixed(3)})`
      halves[0].style.opacity = halves[1].style.opacity = String(hOp)
      halves[0].style.transform = `translate(${(-e * PW * 0.62).toFixed(1)}px,${(e * PH * 0.015).toFixed(1)}px) rotate(${(-e * 15).toFixed(2)}deg)`
      halves[1].style.transform = `translate(${(e * PW * 0.62).toFixed(1)}px,${(e * PH * 0.015).toFixed(1)}px) rotate(${(e * 15).toFixed(2)}deg)`
      packEl.style.visibility = o >= 0 && hOp <= 0 ? 'hidden' : 'visible'
      gapEl.style.opacity = String(gapO)
      gapEl.style.transform = `translateX(-50%) scaleX(${(Math.max(gapW, 1) / 100).toFixed(3)})`
      glowEl.style.opacity = String(gapO)
      glowEl.style.transform = `translate(-50%,-50%) scale(${(0.5 + e).toFixed(3)})`
      drawCrack(crack, strong, pal.rgb)
      auraEl.style.opacity = String(o >= 0 ? Math.min(1, auraO) * (1 - cl(o, 1050, 1500)) : auraO)
      auraEl.style.transform = `translate(-50%,-50%) translateY(${(o >= 0 ? 0 : bob).toFixed(1)}px) scale(${auraS.toFixed(3)})`
      whiteEl.style.opacity = String(wO)

      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      rootEl.style.transform = ''
    }
  }, [])

  const down = (e: React.PointerEvent) => {
    unlockAudio()
    if (opening) return
    start.current = { x: e.clientX, y: e.clientY }
    fired.current = false
  }
  const move = (e: React.PointerEvent) => {
    if (opening || !start.current || fired.current) return
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 30) {
      fired.current = true
      onTrigger()
    }
  }
  const up = () => {
    unlockAudio()
    if (!opening && start.current && !fired.current) onTrigger() // clic ou simple toucher
    start.current = null
  }

  const half = (
    <>
      <div className="bs-layer" />
      <div className="bs-swirl" />
      <div className="bs-core2" />
      <div className="bs-sw">
        <div className="bs-swband">
          <div className="bs-swimg" />
        </div>
      </div>
    </>
  )

  return (
    <div
      ref={root}
      className={'bs' + (opening ? ' locked' : '') + (ready ? ' ready' : '')}
      style={rootStyle}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (start.current = null)}
      role="button"
      aria-label="Ouvrir le booster"
    >
      <canvas ref={fxBack} className="bs-fx" />
      <div ref={aura} className="bs-aura">
        <i />
      </div>
      <div ref={pack} className="bs-pack">
        <div ref={gapGlow} className="bs-gapglow" />
        <div ref={gap} className="bs-gap" />
        <div ref={hl} className="bs-half" style={{ clipPath: CLIP_L }}>
          {half}
        </div>
        <div ref={hr} className="bs-half" style={{ clipPath: CLIP_R }}>
          {half}
        </div>
        <canvas ref={crackEl} className="bs-crack" />
      </div>
      <canvas ref={fxFront} className="bs-fx" />
      <div ref={white} className="bs-white" />
      {!opening && (
        <p className="bs-hint">
          <span>Touche ou glisse pour ouvrir</span>
        </p>
      )}
    </div>
  )
}
