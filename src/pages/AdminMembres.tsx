import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../AuthContext'

type Member = {
  id: string
  display_name: string
  email: string
  is_active: boolean
  is_admin: boolean
  stock: number
  cards_found: number
  copies: number
  last_sign_in: string | null
}

function fmtDate(iso: string | null): string {
  if (!iso) return 'jamais connecté(e)'
  return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function AdminMembres() {
  const { profile } = useAuth()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_members')
    if (error) setError('Impossible de charger les membres.')
    else setMembers(data as Member[])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (!profile?.is_admin) {
    return (
      <div className="page page-center">
        <p className="muted">Cette page est réservée à l'administratrice.</p>
      </div>
    )
  }

  async function toggle(m: Member) {
    const to = !m.is_active
    if (!window.confirm(to ? `Réautoriser ${m.display_name} ?` : `Suspendre ${m.display_name} ? Il ou elle ne pourra plus jouer.`)) return
    setBusy(true)
    const { error } = await supabase.rpc('admin_set_member_active', { p_id: m.id, p_active: to })
    setBusy(false)
    if (error) setError('Action impossible.')
    else load()
  }

  async function setPassword(m: Member) {
    const pwd = window.prompt(
      `Nouveau mot de passe provisoire pour ${m.display_name} (8 caractères minimum).\nTransmets-le lui : il pourra le changer dans l'onglet Compte.`,
    )
    if (pwd === null) return
    if (pwd.length < 8) {
      setInfo('Mot de passe trop court : 8 caractères minimum. Rien n\'a été modifié.')
      return
    }
    setBusy(true)
    setError(null)
    const { error } = await supabase.rpc('admin_set_member_password', { p_id: m.id, p_password: pwd })
    setBusy(false)
    if (error) setError('Le mot de passe n\'a pas pu être changé.')
    else setInfo(`Mot de passe provisoire défini pour ${m.display_name}.`)
  }

  async function reset(m: Member) {
    const typed = window.prompt(
      `Remise à zéro de ${m.display_name} : toutes ses cartes sont effacées et son stock repart à zéro.\nCette action est définitive.\nPour confirmer, écris exactement : ${m.display_name}`,
    )
    if (typed === null) return
    if (typed.trim() !== m.display_name) {
      setInfo('Remise à zéro annulée : le nom ne correspondait pas.')
      return
    }
    setBusy(true)
    const { error } = await supabase.rpc('admin_reset_member', { p_id: m.id })
    setBusy(false)
    if (error) setError('Action impossible.')
    else {
      setInfo(`${m.display_name} a été remis(e) à zéro.`)
      load()
    }
  }

  async function backup() {
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('admin_export_backup')
    setBusy(false)
    if (error || !data) {
      setError('La sauvegarde a échoué.')
      return
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `sauvegarde_tcg_${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    setInfo('Sauvegarde téléchargée. Garde ce fichier en lieu sûr.')
  }

  return (
    <div className="page admin-members">
      <Link to="/compte" className="muted">
        ← Compte
      </Link>
      <h2 className="brand">Membres</h2>

      {error && <p className="error">{error}</p>}
      {info && <p className="msg-ok">{info}</p>}
      {!members && !error && <p className="muted">Chargement…</p>}

      <ul className="members">
        {members?.map((m) => (
          <li key={m.id} className={'member' + (m.is_active ? '' : ' off')}>
            <div className="member-top">
              <strong>{m.display_name}</strong>
              {m.is_admin && <span className="tag">admin</span>}
              {!m.is_active && <span className="tag warn-tag">suspendu(e)</span>}
            </div>
            <div className="muted member-mail">{m.email}</div>
            <div className="member-stats">
              <span>{m.cards_found} cartes</span>
              <span>{m.copies} exemplaires</span>
              <span>{m.stock} boosters</span>
            </div>
            <div className="muted member-mail">Dernière connexion : {fmtDate(m.last_sign_in)}</div>
            <div className="member-actions">
              {m.id !== profile.id && (
                <button className="secondary" disabled={busy} onClick={() => toggle(m)}>
                  {m.is_active ? 'Suspendre' : 'Réautoriser'}
                </button>
              )}
              <button className="secondary" disabled={busy} onClick={() => setPassword(m)}>
                Nouveau mot de passe
              </button>
              <button className="secondary" disabled={busy} onClick={() => reset(m)}>
                Remettre à zéro
              </button>
            </div>
          </li>
        ))}
      </ul>

      <p className="muted">
        Pour ajouter un membre : Supabase, Authentication, Users, « Add user » (e-mail, mot de passe provisoire, case
        « Auto Confirm User » cochée : aucun e-mail n'est envoyé). Il apparaît ici automatiquement.
      </p>

      <h3 className="brand small">Sauvegarde</h3>
      <p className="muted">
        Télécharge un fichier avec les membres, les collections et le catalogue. À faire de temps en temps (par exemple chaque semaine).
      </p>
      <button className="primary" disabled={busy} onClick={backup}>
        Télécharger une sauvegarde
      </button>
    </div>
  )
}
