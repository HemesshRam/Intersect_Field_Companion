import {
  useEffect,
  useRef,
  useState,
} from 'react'

import { AuthContext } from './AuthContext'
import { supabase } from '../lib/supabase'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState(null)

  const sessionRef = useRef(null)
  const profileRef = useRef(null)

  useEffect(() => {
    let mounted = true

    async function loadProfile(userId) {
      const { data, error } = await supabase
        .from('profiles')
        .select('user_id, full_name, role, bdm_code')
        .eq('user_id', userId)
        .maybeSingle()

      if (error) throw error

      if (!data) {
        throw new Error('No application profile is linked to this account.')
      }

      if (!['ADMIN', 'BDM'].includes(data.role)) {
        throw new Error('Your account has an invalid application role.')
      }

      if (data.role === 'BDM' && !data.bdm_code) {
        throw new Error('Your BDM account has no linked BDM record.')
      }

      return data
    }

    function updateSession(newSession) {
      sessionRef.current = newSession
      setSession(newSession)
    }

    function updateProfile(newProfile) {
      profileRef.current = newProfile
      setProfile(newProfile)
    }

    async function initializeAuth() {
      try {
        const {
          data: { session: currentSession },
          error,
        } = await supabase.auth.getSession()

        if (error) throw error
        if (!mounted) return

        updateSession(currentSession)

        if (currentSession?.user) {
          const userProfile = await loadProfile(currentSession.user.id)

          if (mounted) {
            updateProfile(userProfile)
            setAuthError(null)
          }
        }
      } catch (error) {
        if (mounted) {
          if (!profileRef.current) {
            setAuthError(error.message)
          }
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    initializeAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return

      updateSession(newSession)

      if (event === 'SIGNED_OUT' || !newSession) {
        updateProfile(null)
        setAuthError(null)
        setLoading(false)
        return
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        const sameUser =
          profileRef.current?.user_id === newSession.user.id

        if (!sameUser) setLoading(true)

        setTimeout(async () => {
          if (!mounted) return

          try {
            const userProfile = await loadProfile(newSession.user.id)

            if (mounted) {
              updateProfile(userProfile)
              setAuthError(null)
            }
          } catch (error) {
            if (mounted && !sameUser) {
              updateProfile(null)
              setAuthError(error.message)
            }
          } finally {
            if (mounted) setLoading(false)
          }
        }, 0)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  async function signIn(email, password) {
    setAuthError(null)

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setAuthError(error.message)
      throw error
    }

    return data
  }

  async function signOut() {
    setAuthError(null)

    const { error } = await supabase.auth.signOut()

    if (error) {
      setAuthError(error.message)
      throw error
    }
  }

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    role: profile?.role ?? null,
    bdmCode: profile?.bdm_code ?? null,
    loading,
    authError,
    signIn,
    signOut,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
