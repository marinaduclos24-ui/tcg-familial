import { APP_VERSION } from '../version'
import { useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import PasswordInput from '../components/PasswordInput'

function frenchError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-mail ou mot de passe incorrect.'
  if (/email not confirmed/i.test(message)) return "Ce compte n'est pas encore confirmé. Contacte l'administratrice."
  if (/rate limit|too many/i.test(message)) return 'Trop de tentatives. Attends un moment puis réessaie.'
  if (/failed to fetch|network/i.test(message)) return 'Connexion impossible. Vérifie ta connexion internet.'
  return 'Connexion impossible. Réessaie dans un instant.'
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setError(frenchError(error.message))
    setBusy(false)
  }

  return (
    <div className="screen screen-center">
      <form className="login" onSubmit={onSubmit}>
        <div className="login-emblem" aria-hidden />
        <h1 className="brand">TCG Familial</h1>
        <div className="divider" aria-hidden />
        <label>
          <span>Adresse e-mail</span>
          <input
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          <span>Mot de passe</span>
          <PasswordInput
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <button type="button" className="link" onClick={() => setForgot((v) => !v)}>
          Mot de passe oublié ?
        </button>
        {forgot && (
          <p className="muted">
            Demande à Marina de te donner un nouveau mot de passe provisoire. Tu pourras ensuite le changer toi-même
            dans l'onglet Compte.
          </p>
        )}
      </form>
      <p className="version version-fixed">v{APP_VERSION}</p>
    </div>
  )
}
