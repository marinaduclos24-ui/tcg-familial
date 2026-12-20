import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import Card from '../components/Card'
import { cardImageUrl, type CardData } from '../cards'

// --- Types des réponses du serveur (fonctions de 005_ouverture.sql) ---
type Status = {
  stock: number
  stock_max: number
  seconds_to_next: number | null
}

type OpeningCard = Omit<CardData, 'id'> & { card_id: string; position: number; is_new: boolean }

type Opening = {
  opening_id: string
  revealed_count: number
  completed: boolean
  cards: OpeningCard[]
  resumed?: boolean
  status?: Status
}

type Phase = 'loading' | 'idle' | 'opening' | 'reveal' | 'error'

const base = import.meta.env.BASE_URL
const VIDEO_FLOAT = `${base}anim/booster_flottant.mp4`
const VIDEO_OPEN = `${base}anim/booster_ouverture.mp4`
const POSTER = `${base}anim/booster_poster.jpg`
const FOND = `${base}anim/fond.jpg`

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  // Repli pour les très vieux navigateurs
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 3) | 8).toString(16)
  })
}

function fmt(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export default function Boosters() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [status, setStatus] = useState<Status | null>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [opening, setOpening] = useState<Opening | null>(null)
  const [startIndex, setStartIndex] = useState(0)
  const [message, setMessage] = useState<string | null>(null)

  const deadline = useRef<number | null>(null)
  const requestId = useRef<string | null>(null)
  const busy = useRef(false)
  const floatRef = useRef<HTMLVideoElement>(null)
  const openRef = useRef<HTMLVideoElement>(null)

  // --- Stock et compte à rebours (heure du serveur, affichage local) ---
  const applyStatus = useCallback((s: Status) => {
    setStatus(s)
    deadline.current = s.seconds_to_next == null ? null : performance.now() + s.seconds_to_next * 1000
    setRemaining(s.seconds_to_next)
  }, [])

  const refreshStatus = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_booster_status')
    if (error || !data) return false
    applyStatus(data as Status)
    return true
  }, [applyStatus])

  // Chargement initial : état du stock + ouverture éventuellement interrompue
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [st, pend] = await Promise.all([
        supabase.rpc('get_booster_status'),
        supabase.rpc('get_pending_opening'),
      ])
      if (cancelled) return
      if (st.error || !st.data || pend.error) {
        setPhase('error')
        return
      }
      applyStatus(st.data as Status)
      const p = pend.data as Opening | null
      if (p && !p.completed && p.cards.length > 0) {
        setOpening(p)
        setStartIndex(Math.min(p.revealed_count, p.cards.length - 1))
        setPhase('reveal')
      } else {
        setPhase('idle')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [applyStatus])

  // Tic-tac du compte à rebours ; à zéro on redemande le stock au serveur
  useEffect(() => {
    const t = window.setInterval(() => {
      if (deadline.current == null) return
      const left = (deadline.current - performance.now()) / 1000
      if (left <= 0) {
        deadline.current = null
        refreshStatus()
      } else {
        setRemaining(left)
      }
    }, 250)
    return () => window.clearInterval(t)
  }, [refreshStatus])

  // Retour sur l'application (téléphone sorti de veille, autre onglet…)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !busy.current) refreshStatus()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshStatus])

  // --- Ouverture d'un booster ---
  const startOpening = useCallback(async () => {
    if (busy.current || phase !== 'idle' || !status || status.stock < 1) return
    busy.current = true
    setMessage(null)
    setPhase('opening')
    if (!requestId.current) requestId.current = newRequestId()

    const video = openRef.current
    const videoDone = new Promise<void>((resolve) => {
      if (!video) return resolve()
      let finished = false
      const done = () => {
        if (finished) return
        finished = true
        resolve()
      }
      video.onended = done
      video.onerror = done
      window.setTimeout(done, 6000) // sécurité si la vidéo ne démarre pas
      video.currentTime = 0
      video.play().catch(done)
    })

    const result = supabase.rpc('open_booster', { p_request_id: requestId.current })
    const [res] = await Promise.all([result, videoDone])

    if (res.error || !res.data) {
      const code = res.error?.message ?? ''
      if (code.includes('no_booster')) {
        requestId.current = null
        setMessage("Plus de booster pour l'instant.")
      } else if (code.includes('no_active_card')) {
        requestId.current = null
        setMessage("Le catalogue est incomplet : contacte l'administratrice.")
      } else {
        // Problème réseau : on garde la même demande, la réessayer est sans risque
        setMessage('Connexion instable. Réessaie dans un instant.')
      }
      openRef.current?.pause()
      await refreshStatus()
      setPhase('idle')
      busy.current = false
      return
    }

    requestId.current = null
    const o = res.data as Opening
    if (o.status) applyStatus(o.status)
    setOpening(o)
    setStartIndex(o.resumed ? Math.min(o.revealed_count, o.cards.length - 1) : 0)
    setPhase('reveal')
    busy.current = false
  }, [phase, status, applyStatus, refreshStatus])

  const finishReveal = useCallback(async () => {
    setOpening(null)
    await refreshStatus()
    openRef.current?.pause()
    setPhase('idle')
  }, [refreshStatus])

  // Lecture de la boucle uniquement quand le booster est visible
  useEffect(() => {
    const v = floatRef.current
    if (!v) return
    if (phase === 'idle') v.play().catch(() => {})
    else v.pause()
  }, [phase, status?.stock])

  if (phase === 'loading') {
    return <div className="bz" style={{ backgroundImage: `url(${FOND})` }} aria-busy="true" />
  }

  if (phase === 'error') {
    return (
      <div className="bz" style={{ backgroundImage: `url(${FOND})` }}>
        <div className="bz-center">
          <p className="error">Impossible de charger tes boosters. Vérifie ta connexion.</p>
          <button className="primary" onClick={() => window.location.reload()}>
            Réessayer
          </button>
        </div>
      </div>
    )
  }

  const hasBooster = !!status && status.stock >= 1
  const showBooster = phase === 'idle' || phase === 'opening'

  return (
    <div className="bz" style={{ backgroundImage: `url(${FOND})` }}>
      {phase !== 'reveal' && status && (
        <header className="bz-head">
          <div className="bz-pill">
            <span className="bz-label">Boosters</span>
            <span className="bz-value">
              {status.stock}/{status.stock_max}
            </span>
          </div>
          {remaining != null && (
            <div className="bz-pill">
              <span className="bz-label">Prochain</span>
              <span className="bz-value">{fmt(remaining)}</span>
            </div>
          )}
        </header>
      )}

      {showBooster && hasBooster && (
        <Booster
          locked={phase === 'opening'}
          onTrigger={startOpening}
          floatRef={floatRef}
          openRef={openRef}
          opening={phase === 'opening'}
        />
      )}
      {/* La vidéo d'ouverture reste montée même sans stock pour terminer l'animation du dernier booster */}
      {showBooster && !hasBooster && phase === 'opening' && (
        <Booster locked onTrigger={() => {}} floatRef={floatRef} openRef={openRef} opening />
      )}

      {message && phase === 'idle' && <p className="bz-msg">{message}</p>}

      {phase === 'reveal' && opening && (
        <Reveal opening={opening} startIndex={startIndex} onDone={finishReveal} />
      )}
    </div>
  )
}

// --- Le booster : clic (ordinateur) ou glissement du doigt (téléphone) ---
function Booster(props: {
  locked: boolean
  opening: boolean
  onTrigger: () => void
  floatRef: React.RefObject<HTMLVideoElement>
  openRef: React.RefObject<HTMLVideoElement>
}) {
  const { locked, opening, onTrigger, floatRef, openRef } = props
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)

  const down = (e: React.PointerEvent) => {
    if (locked) return
    start.current = { x: e.clientX, y: e.clientY }
    fired.current = false
  }
  const move = (e: React.PointerEvent) => {
    if (locked || !start.current || fired.current) return
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 30) {
      fired.current = true
      onTrigger()
    }
  }
  const up = (e: React.PointerEvent) => {
    if (!locked && !fired.current && e.pointerType === 'mouse') onTrigger()
    start.current = null
  }

  return (
    <div
      className={'bz-booster' + (locked ? ' locked' : '')}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (start.current = null)}
      role="button"
      aria-label="Ouvrir le booster"
    >
      <video
        ref={floatRef}
        className={'bz-video' + (opening ? ' hidden' : '')}
        src={VIDEO_FLOAT}
        poster={POSTER}
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
      />
      <video
        ref={openRef}
        className={'bz-video' + (opening ? '' : ' hidden')}
        src={VIDEO_OPEN}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
      />
    </div>
  )
}

// --- Révélation des cinq cartes : on fait glisser la carte du dessus ---
function Reveal(props: { opening: Opening; startIndex: number; onDone: () => void }) {
  const { opening, startIndex, onDone } = props
  const cards = opening.cards
  const [index, setIndex] = useState(startIndex)
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false })
  const [leaving, setLeaving] = useState<{ x: number; y: number } | null>(null)
  const origin = useRef<{ x: number; y: number; t: number } | null>(null)
  const moved = useRef(false)

  // Précharger les images pour que les cartes apparaissent sans attente
  useEffect(() => {
    cards.forEach((c) => {
      if (c.image_key) new Image().src = cardImageUrl(c.image_key, false)
    })
  }, [cards])

  const advance = (dx: number, dy: number) => {
    if (leaving) return
    const norm = Math.hypot(dx, dy) || 1
    const far = Math.max(window.innerWidth, window.innerHeight) * 1.3
    setLeaving({ x: (dx / norm) * far, y: (dy / norm) * far })
    const next = index + 1
    // On enregistre la progression côté serveur (cumulative : sans risque si rejouée)
    supabase.rpc('mark_revealed', { p_opening_id: opening.opening_id, p_count: next }).then(() => {})
    window.setTimeout(() => {
      setLeaving(null)
      setDrag({ x: 0, y: 0, active: false })
      if (next >= cards.length) onDone()
      else setIndex(next)
    }, 260)
  }

  const down = (e: React.PointerEvent) => {
    if (leaving) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    origin.current = { x: e.clientX, y: e.clientY, t: performance.now() }
    moved.current = false
    setDrag({ x: 0, y: 0, active: true })
  }
  const move = (e: React.PointerEvent) => {
    if (!origin.current || leaving) return
    const x = e.clientX - origin.current.x
    const y = e.clientY - origin.current.y
    if (Math.hypot(x, y) > 6) moved.current = true
    setDrag({ x, y, active: true })
  }
  const up = (e: React.PointerEvent) => {
    const o = origin.current
    origin.current = null
    if (!o || leaving) return
    const dx = e.clientX - o.x
    const dy = e.clientY - o.y
    const dist = Math.hypot(dx, dy)
    const speed = dist / Math.max(1, performance.now() - o.t) // px/ms
    if (dist > 90 || (dist > 30 && speed > 0.5)) {
      advance(dx, dy)
    } else if (!moved.current && e.pointerType === 'mouse') {
      advance(1, -0.3) // simple clic (ordinateur) : la carte part vers la droite
    } else {
      setDrag({ x: 0, y: 0, active: false })
    }
  }

  const card = cards[index]
  const next = cards[index + 1]
  const pos = leaving ?? drag
  const style: React.CSSProperties = {
    transform: `translate(${pos.x}px, ${pos.y}px) rotate(${pos.x * 0.04}deg)`,
    transition: leaving ? 'transform 0.26s ease-in, opacity 0.26s ease-in' : drag.active ? 'none' : 'transform 0.2s ease-out',
    opacity: leaving ? 0 : 1,
  }

  return (
    <div className="bz-reveal">
      <div className="bz-flash" aria-hidden />
      <div className="bz-stack">
        {next && (
          <div className="bz-card behind" key={next.card_id + (index + 1)}>
            <Card card={{ ...next, id: next.card_id }} />
          </div>
        )}
        <div
          className={`bz-card top r-${card.rarity}`}
          key={card.card_id + index}
          style={style}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            origin.current = null
            setDrag({ x: 0, y: 0, active: false })
          }}
        >
          <Card card={{ ...card, id: card.card_id }} />
          {card.is_new && <span className="bz-new">NEW</span>}
        </div>
      </div>
      <div className="bz-dots" aria-label={`Carte ${index + 1} sur ${cards.length}`}>
        {cards.map((c, i) => (
          <span key={c.position} className={i < index ? 'done' : i === index ? 'now' : ''} />
        ))}
      </div>
    </div>
  )
}
