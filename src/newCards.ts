import { supabase } from './supabase'

// Cartes « nouvelles » = jamais regardées (même règle que le badge NEW de l'album)
export async function fetchNewCount(): Promise<number> {
  const [k, o] = await Promise.all([
    supabase.from('cards').select('id').eq('is_active', true),
    supabase.from('player_cards').select('card_id, quantity, seen, variant_unseen'),
  ])
  if (k.error || o.error || !k.data || !o.data) return 0
  const active = new Set((k.data as { id: string }[]).map((c) => c.id))
  return (o.data as { card_id: string; quantity: number; seen: boolean; variant_unseen: boolean }[]).filter(
    (r) => active.has(r.card_id) && ((r.quantity === 1 && !r.seen) || r.variant_unseen),
  ).length
}

const EVENT = 'tcg:cartes-modifiees'

/** À appeler quand les cartes du joueur changent (fin d'ouverture, carte regardée). */
export function notifyCardsChanged() {
  window.dispatchEvent(new Event(EVENT))
}

export function onCardsChanged(fn: () => void): () => void {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}
