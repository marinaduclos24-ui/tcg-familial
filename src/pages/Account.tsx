import { APP_VERSION } from '../version'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { supabase } from '../supabase'
import PasswordInput from '../components/PasswordInput'
import InstallGuide from '../components/InstallGuide'
import HowItWorks from '../components/HowItWorks'
import { isRecapOn, setRecapOn } from '../settings'
import { isSoundOn, setSoundOn, playCardChime } from '../sound'

const MIN_LENGTH = 8

function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  function close() {
    setOpen(false)
    setCurrent('')
    setNext('')
    setAgain('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    if (next.length < MIN_LENGTH) {
      setMsg({ ok: false, text: `Le nouveau mot de passe doit faire au moins ${MIN_LENGTH} caractères.` })
      return
    }
    if (next !== again) {
      setMsg({ ok: false, text: 'Les deux nouveaux mots de passe ne sont pas identiques.' })
      return
    }
    if (next === current) {
      setMsg({ ok: false, text: "Le nouveau mot de passe doit être différent de l'ancien." })
      return
    }
    setBusy(true)
    try {
      const { data: u } = await supabase.auth.getUser()
      const email = u.user?.email
      if (!email) throw new Error('no-email')
      // On vérifie l'ancien mot de passe avant de changer (téléphone partagé, par exemple)
      const check = await supabase.auth.signInWithPassword({ email, password: current })
      if (check.error) {
        setMsg({ ok: false, text: "L'ancien mot de passe n'est pas correct." })
        return
      }
      const { error } = await supabase.auth.updateUser({ password: next })
      if (error) {
        setMsg({
          ok: false,
          text: "Le changement n'a pas pu être fait. Déconnecte-toi, reconnecte-toi, puis réessaie.",
        })
        return
      }
      close()
      setMsg({ ok: true, text: 'Mot de passe changé.' })
    } catch {
      setMsg({ ok: false, text: 'Connexion impossible. Vérifie ta connexion internet.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {!open && (
        <button type="button" className="acc-btn" onClick={() => { setMsg(null); setOpen(true) }}>
          Changer mon mot de passe
        </button>
      )}
      {open && (
        <form className="form-card" onSubmit={submit}>
          <label htmlFor="pw-old">Mot de passe actuel</label>
          <PasswordInput id="pw-old" autoComplete="current-password" value={current}
            onChange={(e) => setCurrent(e.target.value)} required />
          <label htmlFor="pw-new">Nouveau mot de passe ({MIN_LENGTH} caractères minimum)</label>
          <PasswordInput id="pw-new" autoComplete="new-password" value={next}
            onChange={(e) => setNext(e.target.value)} required />
          <label htmlFor="pw-again">Nouveau mot de passe, une seconde fois</label>
          <PasswordInput id="pw-again" autoComplete="new-password" value={again}
            onChange={(e) => setAgain(e.target.value)} required />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Un instant…' : 'Valider'}
          </button>
          <button type="button" className="acc-btn" onClick={close} disabled={busy}>
            Annuler
          </button>
        </form>
      )}
      {msg && <p className={msg.ok ? 'msg-ok' : 'msg-err'} role="status">{msg.text}</p>}
    </>
  )
}

export default function Account() {
  const { profile, signOut } = useAuth()
  const [sound, setSound] = useState(isSoundOn())
  const [recap, setRecap] = useState(isRecapOn())
  return (
    <div className="page page-center">
      <h2 className="brand">{profile?.display_name}</h2>
      {profile?.is_admin && <p className="muted">Administratrice</p>}
      <div className="account-actions">
      <button
        type="button"
        className="acc-btn"
        aria-pressed={sound}
        onClick={() => {
          const next = !sound
          setSoundOn(next)
          setSound(next)
          if (next) playCardChime('legendaire')
        }}
      >
        Sons : {sound ? 'activés' : 'désactivés'}
      </button>
      <button
        type="button"
        className="acc-btn"
        aria-pressed={recap}
        onClick={() => {
          setRecapOn(!recap)
          setRecap(!recap)
        }}
      >
        Récapitulatif après ouverture : {recap ? 'activé' : 'désactivé'}
      </button>
      <ChangePassword />
      <HowItWorks />
      <InstallGuide />
      {profile?.is_admin && (
        <>
          <Link to="/admin/membres" className="acc-btn">
            Membres et sauvegarde
          </Link>
          <Link to="/admin/catalogue" className="acc-btn">
            Contrôle du catalogue
          </Link>
        </>
      )}
      <button type="button" className="acc-btn" onClick={signOut}>
        Se déconnecter
      </button>
      </div>
      <p className="version">v{APP_VERSION}</p>
    </div>
  )
}
