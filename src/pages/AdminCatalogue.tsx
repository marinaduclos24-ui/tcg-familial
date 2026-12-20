import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../AuthContext'
import Card from '../components/Card'
import { RARITY_LABEL, type CardData, type Rarity } from '../cards'

type Row = CardData & { is_active: boolean }

const RARITIES: Rarity[] = ['commune', 'rare', 'epique', 'legendaire']

// Page réservée à l'administratrice : contrôle visuel du catalogue
// (toutes les cartes, avec ou sans illustration) et des totaux par rareté.
export default function AdminCatalogue() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState<'toutes' | Rarity | 'sans-image'>('toutes')

  useEffect(() => {
    supabase
      .from('cards')
      .select('id, name, rarity, image_key, is_active, categories(name)')
      .order('id')
      .then(({ data, error }) => {
        if (error || !data) {
          setError(true)
          return
        }
        setRows(
          (data as unknown as Array<Record<string, unknown>>).map((r) => ({
            id: r.id as string,
            name: r.name as string,
            rarity: r.rarity as Rarity,
            image_key: (r.image_key as string | null) ?? null,
            is_active: r.is_active as boolean,
            category: ((r.categories as { name: string } | null)?.name ?? '?') as string,
          })),
        )
      })
  }, [])

  const stats = useMemo(() => {
    const s = Object.fromEntries(RARITIES.map((r) => [r, { total: 0, actives: 0 }])) as Record<
      Rarity,
      { total: number; actives: number }
    >
    for (const r of rows ?? []) {
      s[r.rarity].total++
      if (r.is_active) s[r.rarity].actives++
    }
    return s
  }, [rows])

  if (!profile?.is_admin) return <Navigate to="/compte" replace />

  const shown = (rows ?? []).filter((r) =>
    filter === 'toutes' ? true : filter === 'sans-image' ? !r.image_key : r.rarity === filter,
  )
  const withImage = (rows ?? []).filter((r) => r.image_key).length

  return (
    <div className="admin-page">
      <Link to="/compte" className="muted">
        ← Compte
      </Link>
      <h2 className="brand">Contrôle du catalogue</h2>
      {error && <p className="msg-err">Impossible de lire le catalogue.</p>}
      {!rows && !error && <p className="muted">Chargement…</p>}
      {rows && (
        <>
          <p className="muted">
            {rows.length} cartes · {withImage} avec illustration · {rows.length - withImage} en attente
          </p>
          <div className="stat-row">
            {RARITIES.map((r) => (
              <div key={r} className={'stat' + (stats[r].actives === 0 ? ' bad' : '')}>
                <strong>{stats[r].actives}</strong>
                {RARITY_LABEL[r]}
              </div>
            ))}
          </div>
          {RARITIES.some((r) => stats[r].actives === 0) && (
            <p className="warn">
              Attention : une rareté n'a aucune carte active, les ouvertures seraient annulées.
            </p>
          )}
          <div className="chips">
            {(['toutes', ...RARITIES, 'sans-image'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={'chip' + (filter === f ? ' on' : '')}
                onClick={() => setFilter(f)}
              >
                {f === 'toutes' ? 'Toutes' : f === 'sans-image' ? 'Sans illustration' : RARITY_LABEL[f]}
              </button>
            ))}
          </div>
          <div className="admin-grid">
            {shown.map((c) => (
              <div key={c.id} className="cell">
                <Card card={c} thumb />
                {c.id}
                {!c.is_active && <span className="warn"> · désactivée</span>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
