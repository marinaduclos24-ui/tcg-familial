import { useState } from 'react'
import { assetUrl, cardImageUrl, type CardData } from '../cards'

type Props = {
  card?: CardData
  /** 'back' = dos de carte (carte non découverte) */
  back?: boolean
  /** miniature légère pour les grilles */
  thumb?: boolean
  className?: string
}

// Toutes les images de cartes partagent la même toile 877x1280 : le corps de la
// carte (845x1184) est décalé de (16, 48), pour laisser dépasser les ornements.
const BODY_W = 845
const BODY_H = 1184
const CANVAS_W = 877
const CANVAS_H = 1280
const OFF_X = 16
const OFF_Y = 48

const canvasStyle = {
  left: `${(-OFF_X / BODY_W) * 100}%`,
  top: `${(-OFF_Y / BODY_H) * 100}%`,
  width: `${(CANVAS_W / BODY_W) * 100}%`,
  height: `${(CANVAS_H / BODY_H) * 100}%`,
}

function titleSize(name: string): string {
  const n = name.length
  if (n <= 14) return '5.4cqw'
  if (n <= 19) return '4.6cqw'
  if (n <= 25) return '3.9cqw'
  return '3.3cqw'
}

export default function Card({ card, back, thumb, className }: Props) {
  const [failed, setFailed] = useState(false)
  const cls = 'card' + (className ? ' ' + className : '')

  if (back || !card) {
    return (
      <div className={cls}>
        <div className="card-canvas" style={canvasStyle}>
          <img src={assetUrl('dos_de_carte.webp')} alt="Carte non découverte" draggable={false} />
        </div>
      </div>
    )
  }

  const hasImage = !!card.image_key && !failed
  if (hasImage) {
    return (
      <div className={cls}>
        <div className="card-canvas" style={canvasStyle}>
          <img
            src={cardImageUrl(card.image_key!, !!thumb)}
            alt={card.name}
            loading="lazy"
            draggable={false}
            onError={() => setFailed(true)}
          />
        </div>
      </div>
    )
  }

  // Pas d'illustration (ou image introuvable) : cadre de remplacement + textes
  return (
    <div className={cls}>
      <div className={`card-canvas ph ph-${card.rarity}`} style={canvasStyle}>
        <img src={assetUrl(`placeholder_${card.rarity}.webp`)} alt="" draggable={false} />
        <div className="ph-title" style={{ fontSize: titleSize(card.name) }}>
          {card.name}
        </div>
        <div className="ph-pill" style={{ fontSize: card.category.length >= 10 ? '2.5cqw' : '3.1cqw' }}>
          {card.category.toUpperCase()}
        </div>
        <div className="ph-soon">Illustration à venir</div>
      </div>
    </div>
  )
}
