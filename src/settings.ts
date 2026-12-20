// Réglages personnels mémorisés sur l'appareil
const KEY_RECAP = 'tcg-recap'

/** Écran récapitulatif des 5 cartes après l'ouverture d'un booster (activé par défaut). */
export function isRecapOn(): boolean {
  try {
    return localStorage.getItem(KEY_RECAP) !== 'off'
  } catch {
    return true
  }
}

export function setRecapOn(on: boolean) {
  try {
    localStorage.setItem(KEY_RECAP, on ? 'on' : 'off')
  } catch {
    /* sans importance */
  }
}
