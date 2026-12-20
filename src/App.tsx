import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './AuthContext'
import Shell from './Shell'
import Splash from './components/Splash'
import Login from './pages/Login'
import Boosters from './pages/Boosters'
import Album from './pages/Album'
import Account from './pages/Account'
import Notice from './pages/Notice'
import AdminCatalogue from './pages/AdminCatalogue'
import AdminMembres from './pages/AdminMembres'

export default function App() {
  const { status, signOut, retry } = useAuth()

  if (status === 'loading') return <Splash />
  if (status === 'signedOut') return <Login />
  if (status === 'blocked') {
    return (
      <Notice
        title="Accès non autorisé"
        text="Ce compte n'est pas (ou plus) autorisé à jouer. Contacte l'administratrice."
        actionLabel="Se déconnecter"
        onAction={signOut}
      />
    )
  }
  if (status === 'error') {
    return (
      <Notice
        title="Connexion impossible"
        text="La base de données ne répond pas. Vérifie ta connexion internet."
        actionLabel="Réessayer"
        onAction={retry}
      />
    )
  }

  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Navigate to="/boosters" replace />} />
        <Route path="/boosters" element={<Boosters />} />
        <Route path="/album" element={<Album />} />
        <Route path="/compte" element={<Account />} />
        <Route path="/admin/catalogue" element={<AdminCatalogue />} />
        <Route path="/admin/membres" element={<AdminMembres />} />
        <Route path="*" element={<Navigate to="/boosters" replace />} />
      </Route>
    </Routes>
  )
}
