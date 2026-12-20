// Petit guide pliable : comment ajouter l'application à l'écran d'accueil
function platform(): 'iphone' | 'android' | 'ordinateur' {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iphone'
  if (/Android/i.test(ua)) return 'android'
  return 'ordinateur'
}

export default function InstallGuide() {
  const me = platform()
  return (
    <details className="guide">
      <summary>Installer l'application</summary>
      <p className="muted">
        Une fois installée, l'application s'ouvre depuis une icône, en plein écran, sans la barre du navigateur.
      </p>

      <details open={me === 'iphone'}>
        <summary>iPhone / iPad</summary>
        <ol>
          <li>Ouvre le site dans <strong>Safari</strong> (les autres navigateurs n'ont pas cette option).</li>
          <li>Appuie sur le bouton <strong>Partager</strong> (le carré avec une flèche vers le haut).</li>
          <li>Choisis <strong>« Sur l'écran d'accueil »</strong>, puis <strong>Ajouter</strong>.</li>
        </ol>
      </details>

      <details open={me === 'android'}>
        <summary>Android</summary>
        <ol>
          <li>Ouvre le site dans <strong>Chrome</strong>.</li>
          <li>Appuie sur le menu <strong>⋮</strong> en haut à droite.</li>
          <li>Choisis <strong>« Installer l'application »</strong> ou <strong>« Ajouter à l'écran d'accueil »</strong>.</li>
        </ol>
      </details>

      <details open={me === 'ordinateur'}>
        <summary>Ordinateur (Chrome ou Edge)</summary>
        <ol>
          <li>Cherche l'icône d'installation à droite de la barre d'adresse.</li>
          <li>
            Sinon, ouvre le menu <strong>⋮</strong> (ou <strong>…</strong>), puis « Enregistrer et partager » et « Installer
            la page en tant qu'application » (Edge : « Applications », puis « Installer ce site »).
          </li>
        </ol>
      </details>
    </details>
  )
}
