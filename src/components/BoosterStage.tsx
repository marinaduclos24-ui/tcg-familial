import { useEffect, useMemo, useRef } from 'react'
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

export default function BoosterStage({ opening, rarity, onTrigger, onPeak }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const fx = useRef<HTMLCanvasElement>(null)
  const crackEl = useRef<HTMLCanvasElement>(null)
  const aura = useRef<HTMLDivElement>(null)
  const pack = useRef<HTMLDivElement>(null)
  const gap = useRef<HTMLDivElement>(null)
  const hl = useRef<HTMLDivElement>(null)
  const hr = useRef<HTMLDivElement>(null)
  const flash = useRef<HTMLDivElement>(null)
  const rays = useRef<HTMLDivElement>(null)
  const white = useRef<HTMLDivElement>(null)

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

  useEffect(() => {
    const rootEl = root.current
    const fxEl = fx.current
    const crackC = crackEl.current
    if (!rootEl || !fxEl || !crackC) return
    const ctx = fxEl.getContext('2d')
    const kx = crackC.getContext('2d')
    if (!ctx || !kx) return
    const packEl = pack.current!
    const gapEl = gap.current!
    const halves = [hl.current!, hr.current!]
    const swirls = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-swirl'))
    const cores = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-core2'))
    const shines = Array.from(rootEl.querySelectorAll<HTMLElement>('.bs-shine'))

    let W = 0, H = 0, PW = 0, PH = 0, DPR = 1
    const size = () => {
      DPR = Math.min(2, window.devicePixelRatio || 1)
      W = rootEl.clientWidth
      H = rootEl.clientHeight
      fxEl.width = W * DPR
      fxEl.height = H * DPR
      PH = Math.min(H * 0.6, 640, W * 0.8 * RATIO)
      PW = PH / RATIO
      crackC.width = PW * DPR
      crackC.height = PH * DPR
      rootEl.style.setProperty('--pw', PW + 'px')
      rootEl.style.setProperty('--ph', PH + 'px')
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
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(rootEl)

    const setShine = (p: number) => {
      const a = (0.96 - 0.92 * p) * 100 + '% 0'
      const q = (0.96 - 0.92 * Math.max(0, p - 0.07)) * 100 + '% 0'
      shines.forEach((e, i) => {
        const v = i % 2 ? q : a
        e.style.setProperty('-webkit-mask-position', v)
        e.style.maskPosition = v
      })
    }

    const drawCrack = (g: number, strong: number, rgb: string) => {
      kx.setTransform(DPR, 0, 0, DPR, 0, 0)
      kx.clearRect(0, 0, PW, PH)
      if (g <= 0) return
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
    let burstKey = ''
    let B = makeBurst(IDLE, 0)

    const frame = (now: number) => {
      const t = now
      const dt = Math.min(50, now - last)
      last = now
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
        playCue('charge', null)
      }
      if (!L.opening) {
        ov = -1
        peaked = false
      }
      wasOpening = L.opening
      if (ov >= 0 && !peaked) {
        if (!(ov >= T_HOLD && !L.rarity)) ov += dt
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
      for (const d of DUST) {
        const y = (((d.y - (t / 1000) * d.v) % 1) + 1) % 1
        const a = d.o * (0.55 + 0.45 * Math.sin(t / 900 + d.p))
        ctx.fillStyle = `rgba(255,236,190,${a.toFixed(3)})`
        ctx.beginPath()
        ctx.arc(d.x * W, y * H, d.s, 0, 6.283)
        ctx.fill()
      }

      const bob = Math.sin(t / 900) * 8
      let px = 0, py = bob, pr = Math.sin(t / 1300) * 1.2, ps = 1
      let e = 0, hOp = 1, gapO = 0, gapW = 0, crack = 0, strong = 1
      let auraO = 0.55 + 0.15 * Math.sin(t / 700), auraS = 1
      let fO = 0, fS = 0.05, rO = 0, rRot = 0, wO = 0
      let boost = 0
      let spin = t * 0.022
      let pul = 0.5 + 0.5 * Math.sin(t / 650)
      setShine((t % 4600) / 4600)

      if (o >= 0) {
        const ch = cl(o, 0, 1000)
        const shk = ease.in(ch) * 6.5
        px = Math.sin(t / 16) * shk
        py = bob * (1 - ch) + Math.cos(t / 13) * shk * 0.7
        pr = Math.sin(t / 21) * shk * 0.35
        ps = 1 + ease.in(ch) * 0.06
        auraO = 0.55 + ease.in(ch) * 0.9
        auraS = 1 + ease.in(ch) * 0.25
        setShine(cl(o, 0, 900))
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
        // onde de choc
        const wv = cl(o, T_FLASH, 2000)
        if (wv > 0 && wv < 1) {
          const rad = ease.out(wv) * Math.max(W, H) * 0.95
          ctx.lineWidth = 2 + (1 - wv) * 12
          ctx.strokeStyle = `rgba(${pal.rgb},${((1 - wv) * 0.8).toFixed(3)})`
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, 6.283)
          ctx.stroke()
        }
        // particules
        const bo = o - T_FLASH
        if (bo > 0) {
          for (const p of B.burst) {
            const age = bo / 1000 - p.d
            if (age <= 0 || age > p.l) continue
            const k = age / p.l
            const dist = (1 - Math.pow(1 - Math.min(1, age * 1.6), 2)) * p.sp * Math.max(W, H) * 0.9
            const x = cx + Math.cos(p.a) * dist
            const y = cy + Math.sin(p.a) * dist + age * age * 60
            const al = (1 - k) * (1 - k)
            ctx.fillStyle = `rgba(${p.g > 0.5 ? '255,246,210' : pal.rgb},${al.toFixed(3)})`
            ctx.beginPath()
            ctx.arc(x, y, p.s * (1 - k * 0.5), 0, 6.283)
            ctx.fill()
          }
        }
        // éclats de feuille dorée arrachés à l'emballage
        const so = (o - 1000) / 1000
        if (so > 0) {
          const ox = cx
          const oy = cy - PH * 0.5
          for (const h of B.shards) {
            if (so > h.l) continue
            const kk = so / h.l
            const xx = ox + h.dir * (PW * 0.05 + h.v * so * PW * 1.7)
            const yy = oy + h.y * PH + h.up * so * PH * 0.5 + so * so * PH * 0.55
            ctx.save()
            ctx.translate(xx, yy)
            ctx.rotate(h.r0 + h.rs * so)
            ctx.globalAlpha = Math.max(0, 1 - kk * kk)
            const gr = ctx.createLinearGradient(-h.w / 2, 0, h.w / 2, 0)
            gr.addColorStop(0, '#fff3c0')
            gr.addColorStop(0.5, '#e6a93a')
            gr.addColorStop(1, '#8a5a14')
            ctx.fillStyle = gr
            ctx.fillRect(-h.w / 2, -h.h / 2, h.w, h.h)
            ctx.restore()
          }
        }
      } else {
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

      swirls.forEach((s) => {
        s.style.transform = `rotate(${spin}deg)`
        s.style.filter = `brightness(${1 + 0.18 * pul + boost * 0.7}) saturate(1.15)`
      })
      cores.forEach((c) => {
        c.style.opacity = String(0.25 + 0.35 * pul + boost * 0.5)
        c.style.transform = `scale(${1 + 0.12 * pul})`
      })
      // secousse de l'écran au moment de la déchirure
      const q = o >= 0 ? cl(o, 1000, 1450) : 0
      if (q > 0 && q < 1) {
        const A = (1 - q) * (1 - q) * 14
        rootEl.style.transform = `translate(${Math.sin(t / 23) * A}px,${Math.cos(t / 19) * A * 0.7}px)`
      } else rootEl.style.transform = ''
      packEl.style.transform = `translate(-50%,-50%) translate(${px}px,${py}px) rotate(${pr}deg) scale(${ps})`
      halves[0].style.opacity = halves[1].style.opacity = String(hOp)
      halves[0].style.transform = `translate(${-e * PW * 0.62}px,${e * PH * 0.015}px) rotate(${-e * 15}deg)`
      halves[1].style.transform = `translate(${e * PW * 0.62}px,${e * PH * 0.015}px) rotate(${e * 15}deg)`
      packEl.style.visibility = o >= 0 && hOp <= 0 ? 'hidden' : 'visible'
      gapEl.style.opacity = String(gapO)
      gapEl.style.width = gapW + 'px'
      drawCrack(crack, strong, pal.rgb)
      const au = aura.current!
      au.style.opacity = String(o >= 0 ? Math.min(1, auraO) * (1 - cl(o, 1050, 1500)) : auraO)
      au.style.transform = `translate(-50%,-50%) translateY(${o >= 0 ? 0 : bob}px) scale(${auraS})`
      const fl = flash.current!
      fl.style.opacity = String(fO)
      ;(fl.firstElementChild as HTMLElement).style.transform = `scale(${fS})`
      const ry = rays.current!
      ry.style.opacity = String(rO)
      ry.style.transform = `rotate(${rRot}deg) scale(${0.25 + fS * 0.9})`
      white.current!.style.opacity = String(wO)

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
      <div className="bs-shine" />
      <div className="bs-shine b2" />
    </>
  )

  return (
    <div
      ref={root}
      className={'bs' + (opening ? ' locked' : '')}
      style={rootStyle}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (start.current = null)}
      role="button"
      aria-label="Ouvrir le booster"
    >
      <canvas ref={fx} className="bs-fx" />
      <div ref={aura} className="bs-aura">
        <i />
      </div>
      <div ref={pack} className="bs-pack">
        <div ref={gap} className="bs-gap" />
        <div ref={hl} className="bs-half" style={{ clipPath: CLIP_L }}>
          {half}
        </div>
        <div ref={hr} className="bs-half" style={{ clipPath: CLIP_R }}>
          {half}
        </div>
        <canvas ref={crackEl} className="bs-crack" />
      </div>
      <div ref={flash} className="bs-flash">
        <div className="bs-flash-core" />
        <div ref={rays} className="bs-rays" />
      </div>
      <div ref={white} className="bs-white" />
      {!opening && (
        <p className="bs-hint">
          <span>Touche ou glisse pour ouvrir</span>
        </p>
      )}
    </div>
  )
}
