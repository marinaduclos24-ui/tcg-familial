import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../supabase'
import Card from '../components/Card'
import TiltCard from '../components/TiltCard'
import Splash from '../components/Splash'
import { notifyCardsChanged } from '../newCards'
import { RARITY_LABEL, type CardData, type Rarity } from '../cards'

// Les fenêtres plein écran sont rendues directement dans <body> : elles se placent ainsi
// par-dessus tout l'écran, quelle que soit la position de défilement de la page.
function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}

type Cat = { id: number; name: string }
type CatalogCard = CardData & { category_id: number }
type Owned = { quantity: number; seen: boolean; variantUnseen: boolean; display: number | null }
type Variant = { position: number; image_key: string }

const RARITIES: Rarity[] = ['commune', 'rare', 'epique', 'legendaire']
const RARITY_PLURAL: Record<Rarity, string> = {
  commune: 'Communes',
  rare: 'Rares',
  epique: 'Épiques',
  legendaire: 'Légendaires',
}

// Recherche sans tenir compte des accents ni des majuscules
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

function SearchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </svg>
  )
}

function FilterIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  )
}

export default function Album() {
  const [cats, setCats] = useState<Cat[]>([])
  const [cards, setCards] = useState<CatalogCard[]>([])
  const [owned, setOwned] = useState<Record<string, Owned>>({})
  const [loadState, setLoadState] = useState<'loading' | 'ok' | 'error'>('loading')

  const [catFilter, setCatFilter] = useState<number | null>(null)
  const [rarityFilter, setRarityFilter] = useState<Rarity | null>(null)
  const [newOnly, setNewOnly] = useState<string[] | null>(null) // cartes « Nouvelles » figées à l'activation du filtre
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [raritySheet, setRaritySheet] = useState(false)
  const [statsSheet, setStatsSheet] = useState(false)
  const [zoomId, setZoomId] = useState<string | null>(null)
  const [variants, setVariants] = useState<Record<string, Variant[]>>({})
  const [ownedVariants, setOwnedVariants] = useState<Record<string, number[]>>({})
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    const [c, k, o, vs, ov] = await Promise.all([

      supabase.from('categories').select('id, name').order('sort_order'),
      supabase
        .from('cards')
        .select('id, name, rarity, category_id, image_key')
        .eq('is_active', true)
        .order('id'),
      supabase.from('player_cards').select('card_id, quantity, seen, variant_unseen, display_variant'),
      supabase.from('card_variants').select('card_id, position, image_key').order('position'),
      supabase.from('player_card_variants').select('card_id, position'),
    ])
    if (c.error || k.error || o.error || !c.data || !k.data || !o.data) {
      setLoadState('error')
      return
    }
    const catName = new Map<number, string>(c.data.map((x) => [x.id as number, x.name as string]))
    setCats(c.data as Cat[])
    setCards(
      (k.data as { id: string; name: string; rarity: Rarity; category_id: number; image_key: string | null }[]).map((x) => ({
        ...x,
        category: catName.get(x.category_id) ?? '',
      })),
    )
    const map: Record<string, Owned> = {}
    for (const r of o.data as { card_id: string; quantity: number; seen: boolean; variant_unseen: boolean; display_variant: number | null }[]) {
      map[r.card_id] = { quantity: r.quantity, seen: r.seen, variantUnseen: r.variant_unseen, display: r.display_variant }
    }
    setOwned(map)
    const vm: Record<string, Variant[]> = {}
    for (const r of (vs.data ?? []) as { card_id: string; position: number; image_key: string }[]) {
      ;(vm[r.card_id] ||= []).push({ position: r.position, image_key: r.image_key })
    }
    setVariants(vm)
    const om: Record<string, number[]> = {}
    for (const r of (ov.data ?? []) as { card_id: string; position: number }[]) {
      ;(om[r.card_id] ||= []).push(r.position)
    }
    setOwnedVariants(om)
    setLoadState('ok')
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Touche Échap : ferme la vue agrandie ou les panneaux
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setZoomId(null)
      setRaritySheet(false)
      setStatsSheet(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const showToast = (msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2200)
  }

  const visible = useMemo(() => {
    const q = norm(query)
    return cards.filter((c) => {
      if (newOnly && !newOnly.includes(c.id)) return false
      if (catFilter !== null && c.category_id !== catFilter) return false
      if (rarityFilter && c.rarity !== rarityFilter) return false
      // La recherche ne porte que sur les cartes déjà découvertes
      if (q && !(owned[c.id] && norm(c.name).includes(q))) return false
      return true
    })
  }, [cards, owned, catFilter, rarityFilter, query, newOnly])

  // Même règle que le badge NEW : jamais regardée (et un seul exemplaire)
  const newIds = useMemo(
    () => cards.filter((c) => owned[c.id] && ((owned[c.id].quantity === 1 && !owned[c.id].seen) || owned[c.id].variantUnseen)).map((c) => c.id),
    [cards, owned],
  )

  const stats = useMemo(() => {
    const total = cards.length
    const found = cards.filter((c) => owned[c.id]).length
    const copies = Object.values(owned).reduce((n, o) => n + o.quantity, 0)
    const byRarity = RARITIES.map((r) => ({
      rarity: r,
      total: cards.filter((c) => c.rarity === r).length,
      found: cards.filter((c) => c.rarity === r && owned[c.id]).length,
    }))
    return { total, found, copies, byRarity, pct: total ? Math.round((found / total) * 100) : 0 }
  }, [cards, owned])

  const open = (c: CatalogCard) => {
    const o = owned[c.id]
    if (!o) {
      showToast("La carte n'a pas encore été découverte !")
      return
    }
    setZoomId(c.id)
    if (!o.seen || o.variantUnseen) {
      // Le badge NEW disparaît définitivement dès la consultation
      setOwned((prev) => ({ ...prev, [c.id]: { ...prev[c.id], seen: true, variantUnseen: false } }))
      supabase.rpc('mark_card_seen', { p_card_id: c.id }).then(() => notifyCardsChanged())
    }
  }

  // Image affichée : la tenue choisie (ou la dernière obtenue) pour les cartes à tenues
  const shown = (c: CatalogCard): CatalogCard => {
    const o = owned[c.id]
    const vs = variants[c.id]
    if (!o || !vs || o.display == null) return c
    const v = vs.find((x) => x.position === o.display)
    return v ? { ...c, image_key: v.image_key } : c
  }

  const pickVariant = (cardId: string, position: number) => {
    setOwned((prev) => ({ ...prev, [cardId]: { ...prev[cardId], display: position } }))
    supabase.rpc('set_card_variant', { p_card_id: cardId, p_position: position }).then(() => {})
  }

  if (loadState === 'loading') return <Splash compact />
  if (loadState === 'error') {
    return (
      <div className="page page-center">
        <p className="error">Impossible de charger ton album. Vérifie ta connexion.</p>
        <button className="primary" onClick={() => { setLoadState('loading'); load() }}>
          Réessayer
        </button>
      </div>
    )
  }

  const zoomCard = zoomId ? cards.find((c) => c.id === zoomId) : undefined
  const filtersActive = catFilter !== null || rarityFilter !== null || query !== '' || newOnly !== null

  return (
    <div className="album">
      <header className="album-head">
        <div className="album-progress">
          <div className="album-progress-text">
            <span className="album-found">
              {stats.found} / {stats.total}
            </span>
            <span className="muted">cartes découvertes · {stats.pct} %</span>
          </div>
          <div className="album-bar" aria-hidden>
            <div style={{ width: `${stats.pct}%` }} />
          </div>
          <div className="album-copies muted">{stats.copies} exemplaires possédés</div>
        </div>
        <button className="icon-btn" onClick={() => setStatsSheet(true)} aria-label="Détail par rareté">
          <span className="icon-btn-text">Détail</span>
        </button>
      </header>

      <div className="album-tools">
        <div className="album-cats" role="tablist" aria-label="Catégories">
          <button
            className={'chip' + (catFilter === null && newOnly === null ? ' on' : '')}
            onClick={() => {
              setCatFilter(null)
              setNewOnly(null)
            }}
          >
            Toutes
          </button>
          {(newIds.length > 0 || newOnly !== null) && (
            <button
              className={'chip chip-new' + (newOnly !== null ? ' on' : '')}
              onClick={() => setNewOnly(newOnly !== null ? null : newIds)}
            >
              Nouvelles · {newOnly !== null ? newOnly.length : newIds.length}
            </button>
          )}
          {cats.map((c) => (
            <button key={c.id} className={'chip' + (catFilter === c.id ? ' on' : '')} onClick={() => setCatFilter(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
        <button
          className={'icon-btn' + (rarityFilter ? ' on' : '')}
          onClick={() => setRaritySheet(true)}
          aria-label="Filtrer par rareté"
        >
          <FilterIcon />
        </button>
        <button
          className={'icon-btn' + (searchOpen || query ? ' on' : '')}
          onClick={() => setSearchOpen((v) => !v)}
          aria-label="Rechercher"
        >
          <SearchIcon />
        </button>
      </div>

      {searchOpen && (
        <div className="album-search">
          <input
            autoFocus
            type="search"
            placeholder="Rechercher une carte découverte…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {rarityFilter && (
        <div className="album-active">
          <span>Rareté : {RARITY_LABEL[rarityFilter]}</span>
          <button className="link" onClick={() => setRarityFilter(null)}>
            Retirer
          </button>
        </div>
      )}

      <div className="album-grid">
        {visible.map((c) => {
          const o = owned[c.id]
          return (
            <button key={c.id} className={"album-cell" + (owned[c.id] ? " r-" + c.rarity : "")} onClick={() => open(c)} aria-label={o ? c.name : 'Carte non découverte'}>
              <Card card={shown(c)} back={!o} thumb />
              {o && <span className="album-qty">×{o.quantity}</span>}
              {o && ((o.quantity === 1 && !o.seen) || o.variantUnseen) && <span className="album-new">NEW</span>}
            </button>
          )
        })}
        {visible.length === 0 && (
          <p className="muted album-empty">
            {filtersActive ? 'Aucune carte ne correspond à ces filtres.' : 'Le catalogue est vide.'}
          </p>
        )}
      </div>

      {toast && <div className="album-toast" role="status">{toast}</div>}

      {zoomCard && (
        <Portal><div className="zoom" onClick={() => setZoomId(null)} role="dialog" aria-modal="true" aria-label={zoomCard.name}>
          <button className="zoom-close" onClick={() => setZoomId(null)} aria-label="Fermer">
            ×
          </button>
          <div className="zoom-card" onClick={(e) => e.stopPropagation()}>
            <TiltCard card={shown(zoomCard)} key={shown(zoomCard).image_key ?? zoomCard.id} />
            {(variants[zoomCard.id]?.length ?? 0) > 1 && (
              <div className="variants" aria-label="Tenues">
                <span className="variants-title">
                  Tenues : {(ownedVariants[zoomCard.id] ?? []).length} / {variants[zoomCard.id].length}
                </span>
                <div className="variants-row">
                  {variants[zoomCard.id].map((v) => {
                    const has = (ownedVariants[zoomCard.id] ?? []).includes(v.position)
                    const on = owned[zoomCard.id]?.display === v.position
                    return has ? (
                      <button
                        key={v.position}
                        className={'variant' + (on ? ' on' : '')}
                        onClick={() => pickVariant(zoomCard.id, v.position)}
                        aria-label={`Tenue ${v.position}`}
                      >
                        <Card card={{ ...zoomCard, image_key: v.image_key }} thumb />
                      </button>
                    ) : (
                      <span key={v.position} className="variant locked" aria-label="Tenue non découverte">
                        <Card back thumb />
                      </span>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div></Portal>
      )}

      {raritySheet && (
        <Portal><div className="sheet-back" onClick={() => setRaritySheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Filtrer par rareté</h3>
            {[null, ...RARITIES].map((r) => (
              <button
                key={r ?? 'all'}
                className={'sheet-row' + (rarityFilter === r ? ' on' : '')}
                onClick={() => {
                  setRarityFilter(r)
                  setRaritySheet(false)
                }}
              >
                {r ? RARITY_LABEL[r] : 'Toutes les raretés'}
              </button>
            ))}
          </div>
        </div></Portal>
      )}

      {statsSheet && (
        <Portal><div className="sheet-back" onClick={() => setStatsSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Progression par rareté</h3>
            {stats.byRarity.map((r) => (
              <div key={r.rarity} className="stat-row">
                <span>{RARITY_PLURAL[r.rarity]}</span>
                <strong>
                  {r.found} / {r.total}
                </strong>
              </div>
            ))}
            <div className="stat-row total">
              <span>Cartes différentes</span>
              <strong>
                {stats.found} / {stats.total}
              </strong>
            </div>
            <div className="stat-row">
              <span>Exemplaires possédés (doublons compris)</span>
              <strong>{stats.copies}</strong>
            </div>
            <button className="secondary" onClick={() => setStatsSheet(false)}>
              Fermer
            </button>
          </div>
        </div></Portal>
      )}
    </div>
  )
}
