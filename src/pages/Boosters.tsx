import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase'
import Card from '../components/Card'
import BoosterStage from '../components/BoosterStage'
import { playCardChime, playSwipe } from '../sound'
import { isRecapOn } from '../settings'
import Splash from '../components/Splash'
import { notifyCardsChanged } from '../newCards'
import { cardImageUrl, type CardData, type Rarity } from '../cards'

// --- Types des réponses du serveur (fonctions de 005_ouverture.sql) ---
type Status = {
  stock: number
  stock_max: number
  seconds_to_next: number | null
}

type Fusion = Omit<CardData, 'id'> & { card_id: string; is_new: boolean }
type OpeningCard = Omit<CardData, 'id'> & {
  card_id: string
  position: number
  is_new: boolean
  card_new?: boolean
  fusion?: Fusion | null
  isFusion?: boolean // carte ajoutée à l'affichage : résultat d'une fusion
}

// Cartes à montrer : chaque doublon qui fusionne est suivi de la carte obtenue par fusion
function expandCards(cards: OpeningCard[]): OpeningCard[] {
  const out: OpeningCard[] = []
  for (const c of cards) {
    out.push(c)
    if (c.fusion) out.push({ ...c.fusion, position: c.position, isFusion: true, fusion: null })
  }
  return out
}

// Nombre de cartes tirées (sans les fusions) parmi les n premières cartes affichées
function drawnCount(shown: OpeningCard[], n: number): number {
  return shown.slice(0, n).filter((c) => !c.isFusion).length
}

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
const FOND = `${base}anim/fond.jpg`

const RANK: Rarity[] = ['commune', 'rare', 'epique', 'legendaire']

// Meilleure rareté du booster : elle donne sa couleur au flash d'ouverture
function bestRarity(cards: { rarity: Rarity }[]): Rarity {
  let best = 0
  for (const c of cards) best = Math.max(best, RANK.indexOf(c.rarity))
  return RANK[best]
}

// Un booster se recharge toutes les 10 minutes (anneau du compte à rebours)
const BOOSTER_SECONDS = 600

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
  const [best, setBest] = useState<Rarity | null>(null)
  const openingRef = useRef<Opening | null>(null)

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

    setBest(null)
    openingRef.current = null
    const res = await supabase.rpc('open_booster', { p_request_id: requestId.current })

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
      await refreshStatus()
      setPhase('idle')
      busy.current = false
      return
    }

    requestId.current = null
    const o = res.data as Opening
    if (o.status) applyStatus(o.status)
    openingRef.current = o
    setOpening(o)
    if (o.resumed) {
      // reprise : on repart de la première carte affichée non encore révélée
      const shown = expandCards(o.cards)
      let idx = shown.length - 1
      for (let i = 0; i < shown.length; i++) {
        if (drawnCount(shown, i + 1) > o.revealed_count) { idx = i; break }
      }
      setStartIndex(idx)
    } else setStartIndex(0)
    setBest(bestRarity(o.cards))
    // La phase passe à « reveal » quand l'animation atteint son flash blanc (onPeak)
    busy.current = false
  }, [phase, status, applyStatus, refreshStatus])

  const finishReveal = useCallback(async () => {
    setOpening(null)
    openingRef.current = null
    setBest(null)
    notifyCardsChanged()
    await refreshStatus()
    setPhase('idle')
  }, [refreshStatus])

  // L'écran est tout blanc : on passe à la révélation des cartes
  const onPeak = useCallback(() => {
    if (openingRef.current) setPhase('reveal')
  }, [])

  if (phase === 'loading') {
    return (
      <div className="bz" style={{ backgroundImage: `url(${FOND})` }}>
        <Splash compact />
      </div>
    )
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
              <span
                className="bz-ring"
                style={{ ['--p' as string]: Math.max(0, Math.min(100, (1 - remaining / BOOSTER_SECONDS) * 100)) } as React.CSSProperties}
                aria-hidden
              />
              <span className="bz-label">Prochain</span>
              <span className="bz-value">{fmt(remaining)}</span>
            </div>
          )}
        </header>
      )}

      {showBooster && (hasBooster || phase === 'opening') && (
        <BoosterStage opening={phase === 'opening'} rarity={best} onTrigger={startOpening} onPeak={onPeak} />
      )}

      {message && phase === 'idle' && <p className="bz-msg">{message}</p>}

      {phase === 'reveal' && opening && (
        <Reveal opening={opening} startIndex={startIndex} rarity={best ?? bestRarity(opening.cards)} onDone={finishReveal} />
      )}
    </div>
  )
}

// --- Révélation des cinq cartes : on fait glisser la carte du dessus ---
function Reveal(props: { opening: Opening; startIndex: number; rarity: Rarity; onDone: () => void }) {
  const { opening, startIndex, rarity, onDone } = props
  const cards = useMemo(() => expandCards(opening.cards), [opening.cards])
  const [index, setIndex] = useState(startIndex)
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false })
  const [recap, setRecap] = useState(false)
  const [leaving, setLeaving] = useState<{ x: number; y: number } | null>(null)
  const origin = useRef<{ x: number; y: number; t: number } | null>(null)
  const moved = useRef(false)

  // Précharger les images pour que les cartes apparaissent sans attente
  useEffect(() => {
    cards.forEach((c) => {
      if (c.image_key) new Image().src = cardImageUrl(c.image_key, false)
    })
  }, [cards])

  // Petit carillon quand une carte épique ou légendaire apparaît (pas pour la première : le flash l'a déjà annoncée)
  const shown = useRef(startIndex)
  useEffect(() => {
    if (index === shown.current) return
    shown.current = index
    const r = cards[index]?.rarity
    if (r === 'epique' || r === 'legendaire') playCardChime(r)
  }, [index, cards])

  const advance = (dx: number, dy: number) => {
    if (leaving) return
    playSwipe()
    const norm = Math.hypot(dx, dy) || 1
    const far = Math.max(window.innerWidth, window.innerHeight) * 1.3
    setLeaving({ x: (dx / norm) * far, y: (dy / norm) * far })
    const next = index + 1
    // On enregistre la progression côté serveur (cumulative : sans risque si rejouée)
    supabase.rpc('mark_revealed', { p_opening_id: opening.opening_id, p_count: drawnCount(cards, next) }).then(() => {})
    window.setTimeout(() => {
      setLeaving(null)
      setDrag({ x: 0, y: 0, active: false })
      if (next >= cards.length) {
        if (isRecapOn()) setRecap(true)
        else onDone()
      } else setIndex(next)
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
    } else if (!moved.current) {
      advance(1, -0.3) // simple clic ou toucher : la carte part vers la droite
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

  if (recap) return <Recap cards={cards} onDone={onDone} />

  return (
    <div className={`bz-reveal rv-${rarity}`}>
      <div className="bz-flash" aria-hidden />
      <div className="bz-wave" aria-hidden />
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
          {card.isFusion && <span className="bz-fusion">FUSION !</span>}
          {card.is_new && <span className="bz-new">{card.card_new === false ? 'NOUVELLE TENUE' : 'NEW'}</span>}
        </div>
      </div>
      <div className="bz-dots" aria-label={`Carte ${index + 1} sur ${cards.length}`}>
        {cards.map((c, i) => (
          <span key={c.card_id + c.position + i} className={i < index ? 'done' : i === index ? 'now' : ''} />
        ))}
      </div>
    </div>
  )
}

// --- Récapitulatif : les 5 cartes du booster, une dernière fois ---
function Recap(props: { cards: OpeningCard[]; onDone: () => void }) {
  const { cards, onDone } = props
  return (
    <div className="bz-reveal bz-recap">
      <h2 className="brand">Ton tirage</h2>
      <div className="recap-grid">
        {cards.map((c, i) => (
          <div key={c.card_id + c.position} className={`recap-card r-${c.rarity}`} style={{ animationDelay: `${i * 90}ms` }}>
            <Card card={{ ...c, id: c.card_id }} thumb />
            {c.isFusion && <span className="recap-fusion">FUSION</span>}
            {c.is_new && <span className="recap-new">{c.card_new === false ? 'TENUE' : 'NEW'}</span>}
          </div>
        ))}
      </div>
      <button className="primary recap-ok" onClick={onDone}>
        Continuer
      </button>
    </div>
  )
}
