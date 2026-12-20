import { SUPABASE_URL } from './config'

export type Rarity = 'commune' | 'rare' | 'epique' | 'legendaire'

export const RARITY_LABEL: Record<Rarity, string> = {
  commune: 'Commune',
  rare: 'Rare',
  epique: 'Épique',
  legendaire: 'Légendaire',
}

// Les illustrations sont dans le « bucket » public « cartes » de Supabase Storage
// (jamais dans le dépôt GitHub). Les noms de fichiers ne sont pas devinables.
// Fichiers : <clé>.webp (grande) et t-<clé>.webp (miniature).
const BUCKET_URL = `${SUPABASE_URL}/storage/v1/object/public/cartes`

export function cardImageUrl(imageKey: string, thumb: boolean): string {
  return `${BUCKET_URL}/${thumb ? 't-' : ''}${imageKey}.webp`
}

// Images fournies avec le site (cadres de remplacement et dos de carte)
export function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}cards/${file}`
}

export type CardData = {
  id: string
  name: string
  rarity: Rarity
  category: string
  image_key: string | null
}
