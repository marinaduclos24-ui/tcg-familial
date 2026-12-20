import { useEffect, useRef } from 'react'
import Card from './Card'
import type { CardData } from '../cards'

// Carte en 3D : on la saisit (souris ou doigt) et on la fait tourner dans toutes les
// directions, recto (la carte) et verso (le dos). Un simple toucher la retourne.
// Relâchée, elle continue sur sa lancée puis se remet à plat, face ou dos.
// Les cartes épiques et légendaires ont un reflet holographique qui suit l'inclinaison.

const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

export default function TiltCard({ card }: { card: CardData }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const holo = useRef<HTMLDivElement>(null)
  const glare = useRef<HTMLDivElement>(null)
  const hint = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const boxEl = box.current
    const innerEl = inner.current
    const holoEl = holo.current
    const glareEl = glare.current
    if (!boxEl || !innerEl || !glareEl) return

    let yaw = 0, pitch = 0, vy = 0, vp = 0
    let flipTo: number | null = null // consigne de lacet pour un retournement au toucher
    let dragging = false
    let moved = false
    let lx = 0, ly = 0, lt = 0
    let sway = 1
    let last = performance.now()
    let raf = 0

    const down = (e: PointerEvent) => {
      boxEl.setPointerCapture(e.pointerId)
      dragging = true
      moved = false
      flipTo = null
      lx = e.clientX
      ly = e.clientY
      lt = performance.now()
      vy = vp = 0
    }
    const move = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - lx
      const dy = e.clientY - ly
      if (!moved && Math.hypot(dx, dy) < 4) return
      moved = true
      const now = performance.now()
      const k = 0.55 // degrés par pixel
      yaw += dx * k
      pitch -= dy * k
      const dtf = Math.max(1, (now - lt) / 16.67)
      vy = (dx * k) / dtf
      vp = (-dy * k) / dtf
      lx = e.clientX
      ly = e.clientY
      lt = now
      hint.current?.classList.add('gone')
    }
    const up = () => {
      if (!dragging) return
      dragging = false
      if (!moved) {
        // simple toucher : on retourne la carte
        flipTo = Math.round(yaw / 180) * 180 + 180
        hint.current?.classList.add('gone')
      } else if (performance.now() - lt > 90) {
        vy = vp = 0 // le doigt s'était arrêté avant de lâcher
      }
    }
    boxEl.addEventListener('pointerdown', down)
    boxEl.addEventListener('pointermove', move)
    boxEl.addEventListener('pointerup', up)
    boxEl.addEventListener('pointercancel', up)

    const epic = card.rarity === 'epique'
    const legend = card.rarity === 'legendaire'

    const frame = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67)
      last = now
      let resting = false
      if (!dragging) {
        if (flipTo !== null) {
          yaw += (flipTo - yaw) * (1 - Math.pow(0.88, dt))
          pitch += (Math.round(pitch / 360) * 360 - pitch) * (1 - Math.pow(0.86, dt))
          if (Math.abs(flipTo - yaw) < 0.3) {
            yaw = flipTo
            flipTo = null
          }
        } else if (Math.abs(vy) > 0.12 || Math.abs(vp) > 0.12) {
          yaw += vy * dt
          pitch += vp * dt
          const f = Math.pow(0.95, dt)
          vy *= f
          vp *= f
        } else {
          vy = vp = 0
          yaw += (Math.round(yaw / 180) * 180 - yaw) * (1 - Math.pow(0.86, dt))
          pitch += (Math.round(pitch / 360) * 360 - pitch) * (1 - Math.pow(0.86, dt))
          resting = Math.abs(yaw - Math.round(yaw / 180) * 180) < 1.5 && Math.abs(pitch - Math.round(pitch / 360) * 360) < 1.5
        }
      }
      // léger balancement au repos : le reflet vit même sans toucher
      sway += ((resting ? 1 : 0) - sway) * 0.04 * dt
      const sx = Math.sin(now / 1400) * 7 * sway
      const sy = Math.cos(now / 1800) * 4.5 * sway
      const rY = yaw + sx
      const rX = pitch + sy
      innerEl.style.transform = `rotateX(${rX.toFixed(2)}deg) rotateY(${rY.toFixed(2)}deg)`

      const yn = wrap180(rY)
      const pn = wrap180(rX)
      const hx = 50 + clamp(yn, -70, 70) * 0.7
      const hy = 50 - clamp(pn, -70, 70) * 0.7
      const mag = clamp(Math.hypot(yn, pn) / 40, 0, 1)
      glareEl.style.setProperty('--gx', hx.toFixed(1) + '%')
      glareEl.style.setProperty('--gy', hy.toFixed(1) + '%')
      glareEl.style.opacity = String((0.18 + mag * 0.45) * (epic || legend ? 1.4 : 0.8))
      if (holoEl) {
        holoEl.style.setProperty('--hx', (100 - hx).toFixed(1) + '%')
        holoEl.style.setProperty('--hy', (100 - hy).toFixed(1) + '%')
        holoEl.style.opacity = String(0.25 + mag * 0.4)
        if (legend) holoEl.style.filter = `hue-rotate(${(yn * 2.2).toFixed(0)}deg)`
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      boxEl.removeEventListener('pointerdown', down)
      boxEl.removeEventListener('pointermove', move)
      boxEl.removeEventListener('pointerup', up)
      boxEl.removeEventListener('pointercancel', up)
    }
  }, [card.rarity])

  const holoClass = card.rarity === 'legendaire' ? 'holo holo-leg' : card.rarity === 'epique' ? 'holo holo-epi' : ''

  return (
    <>
      <div ref={box} className="tilt" aria-label={card.name}>
        <div ref={inner} className="tilt-in">
          <div className="tilt-face tilt-front">
            <Card card={card} />
            {holoClass && <div ref={holo} className={holoClass} aria-hidden />}
            <div ref={glare} className="tilt-glare" aria-hidden />
          </div>
          <div className="tilt-face tilt-back">
            <Card back />
          </div>
        </div>
      </div>
      <p ref={hint} className="zoom-hint">
        Glisse pour la faire tourner · touche pour la retourner
      </p>
    </>
  )
}
