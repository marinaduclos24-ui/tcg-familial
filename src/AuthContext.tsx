import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Profile = {
  id: string
  display_name: string
  is_admin: boolean
  is_active: boolean
}

// loading : vérification en cours · signedOut : pas connecté
// signedIn : connecté et autorisé · blocked : compte inconnu ou désactivé
// error : la base n'a pas répondu
type Status = 'loading' | 'signedOut' | 'signedIn' | 'blocked' | 'error'

type AuthValue = {
  status: Status
  profile: Profile | null
  signOut: () => Promise<void>
  retry: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = on ne sait pas encore, null = pas de session
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileState, setProfileState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id

  useEffect(() => {
    if (!userId) {
      setProfile(null)
      setProfileState('idle')
      return
    }
    let cancelled = false
    setProfileState('loading')
    supabase
      .from('profiles')
      .select('id, display_name, is_admin, is_active')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setProfileState('error')
          return
        }
        setProfile((data as Profile | null) ?? null)
        setProfileState('done')
      })
    return () => {
      cancelled = true
    }
  }, [userId, attempt])

  let status: Status
  if (session === undefined) status = 'loading'
  else if (session === null) status = 'signedOut'
  else if (profileState === 'error') status = 'error'
  else if (profileState !== 'done') status = 'loading'
  else status = profile && profile.is_active ? 'signedIn' : 'blocked'

  const value: AuthValue = {
    status,
    profile,
    signOut: async () => {
      await supabase.auth.signOut()
    },
    retry: () => setAttempt((n) => n + 1),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans un AuthProvider')
  return ctx
}
