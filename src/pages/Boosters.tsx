import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../AuthContext'

// ÉCRAN PROVISOIRE (étape 1) : il sert uniquement à vérifier que la
// connexion à la base et les règles de sécurité fonctionnent.
// Il sera remplacé par le vrai écran des boosters à l'étape 5.
export default function Boosters() {
  const { profile } = useAuth()
  const [stock, setStock] = useState<number | null | 'error'>(null)

  useEffect(() => {
    supabase
      .from('player_state')
      .select('stock_ref')
      .maybeSingle()
      .then(({ data, error }) => setStock(error || !data ? 'error' : data.stock_ref))
  }, [])

  return (
    <div className="page page-center">
      <p className="muted">Écran des boosters (provisoire)</p>
      <h2 className="brand">Bonjour {profile?.display_name}</h2>
      <p className="check">
        {stock === null && 'Vérification de la base…'}
        {stock === 'error' && 'La base ne répond pas correctement.'}
        {typeof stock === 'number' && `Connexion à la base : OK (stock de départ : ${stock})`}
      </p>
    </div>
  )
}
