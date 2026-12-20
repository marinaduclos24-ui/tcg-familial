// Écran de chargement : l'emblème du portail qui tourne doucement
export default function Splash({ compact }: { compact?: boolean }) {
  return (
    <div className={'splash' + (compact ? ' splash-compact' : '')} aria-busy="true" aria-label="Chargement">
      <div className="splash-emblem">
        <div className="splash-swirl" />
      </div>
      {!compact && <div className="brand">TCG Familial</div>}
      <div className="splash-bar">
        <i />
      </div>
    </div>
  )
}
