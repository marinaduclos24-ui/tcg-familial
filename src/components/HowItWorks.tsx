// Petite explication du jeu, pliable (onglet Compte)
export default function HowItWorks() {
  return (
    <details className="guide">
      <summary>Comment ça marche ?</summary>
      <ul className="howto">
        <li>
          <strong>Le but</strong> : retrouver toutes les cartes de la famille et remplir ton album.
        </li>
        <li>
          <strong>Les boosters</strong> : tu en reçois un toutes les 10 minutes, et tu peux en garder 10 en réserve.
          Quand la réserve est pleine, ça s'arrête : pense à les ouvrir !
        </li>
        <li>
          <strong>L'ouverture</strong> : touche le booster (ou fais-le glisser). Il contient 5 cartes ; touche ou fais
          glisser chaque carte pour voir la suivante.
        </li>
        <li>
          <strong>Les raretés</strong> : commune, rare, épique, légendaire. Plus une carte est rare, plus elle brille.
          Pas de panique si la chance se fait attendre : une rare est garantie au moins toutes les 10 cartes, une épique
          toutes les 30 et une légendaire toutes les 80.
        </li>
        <li>
          <strong>Les doubles</strong> : tu peux avoir plusieurs fois la même carte, le nombre s'affiche sur la carte
          dans l'album (×2, ×3…).
        </li>
        <li>
          <strong>L'album</strong> : « NEW » marque les cartes que tu n'as pas encore regardées. Touche une carte pour
          l'agrandir.
        </li>
      </ul>
    </details>
  )
}
