import { useAuth } from '../AuthContext'

export default function Account() {
  const { profile, signOut } = useAuth()
  return (
    <div className="page page-center">
      <h2 className="brand">{profile?.display_name}</h2>
      {profile?.is_admin && <p className="muted">Administratrice</p>}
      <button type="button" className="secondary" onClick={signOut}>
        Se déconnecter
      </button>
    </div>
  )
}
