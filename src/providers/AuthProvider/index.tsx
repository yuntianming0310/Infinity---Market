import { usePreferences } from '@/storefront/preferences'
import api, {
  clearSessionAuth,
  getSessionGeneration,
  isTrackedForGeneration,
  previewOnly,
  setSessionAuth,
} from '@/api'
import { isAxiosError } from 'axios'
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { getSession } from '@/api/authentication'
import { useCartStore } from '@/stores/cartStore'
import type { AuthSession, User } from '@/types'
import { AuthContext } from './context'
import toast from 'react-hot-toast'

// eslint-disable-next-line react-refresh/only-export-components
export { useAuth } from './context'

const authSyncKey = 'infinity.auth.sync'
const tabId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
let authSyncSeq = 0
type AuthSyncKind = 'login' | 'logout'
type AuthSyncMessage = { id: string; kind: AuthSyncKind; sender: string }

function broadcastAuthChange(kind: AuthSyncKind) {
  const id = `${tabId}:${++authSyncSeq}`
  const message: AuthSyncMessage = { id, kind, sender: tabId }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(authSyncKey)
      channel.postMessage(message)
      channel.close()
    }
  } catch {
    // Ignore restricted channel environments.
  }
  try {
    localStorage.setItem(authSyncKey, JSON.stringify(message))
  } catch {
    // Ignore storage quota or privacy restrictions.
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(!previewOnly)

  const establishSession = useCallback((session: AuthSession) => {
    setSessionAuth(session.user.id, session.csrfToken, true)
    setUser(session.user)
    broadcastAuthChange('login')
  }, [])

  const clearSession = useCallback(() => {
    clearSessionAuth()
    useCartStore.getState().clear()
    setUser(null)
    broadcastAuthChange('logout')
  }, [])

  useEffect(() => {
    if (previewOnly) return
    let active = true
    const bootGeneration = getSessionGeneration()
    getSession()
      .then(session => {
        if (!active || getSessionGeneration() !== bootGeneration) return
        if (session) {
          setSessionAuth(session.user.id, session.csrfToken, true)
          setUser(session.user)
        }
      })
      .catch(() => {
        if (active)
          toast.error(
            usePreferences.getState().lang === 'zh'
              ? '暂时无法验证登录状态。'
              : 'Couldn’t check your sign-in status.'
          )
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Immediately wipe session state (and any revealed order codes) when another tab signs out or switches accounts.
  useEffect(() => {
    if (previewOnly) return
    let active = true
    let lastHandledId = ''

    function handlePeerChange(message: Partial<AuthSyncMessage> | null) {
      if (!message || message.sender === tabId) return
      if (message.id && message.id === lastHandledId) return
      if (message.id) lastHandledId = message.id
      const kind: AuthSyncKind = message.kind === 'login' ? 'login' : 'logout'
      const generation = clearSessionAuth()
      useCartStore.getState().clear()
      setUser(null)
      if (kind === 'login') {
        void getSession()
          .then(session => {
            if (!active || getSessionGeneration() !== generation) return
            if (session) {
              setSessionAuth(session.user.id, session.csrfToken, true)
              setUser(session.user)
            }
          })
          .catch(() => {
            // Stay signed out if the follow-up session check fails.
          })
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key !== authSyncKey || !event.newValue) return
      try {
        handlePeerChange(JSON.parse(event.newValue) as Partial<AuthSyncMessage>)
      } catch {
        handlePeerChange({
          kind: event.newValue.endsWith(':login') ? 'login' : 'logout',
        })
      }
    }

    window.addEventListener('storage', onStorage)
    let channel: BroadcastChannel | undefined
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(authSyncKey)
        channel.onmessage = event => {
          handlePeerChange(event.data as Partial<AuthSyncMessage> | null)
        }
      }
    } catch {
      // Fall back to storage events alone.
    }

    return () => {
      active = false
      window.removeEventListener('storage', onStorage)
      channel?.close()
    }
  }, [])

  useLayoutEffect(() => {
    if (!user) return
    // Capture the generation of this exact login so late 401s from older sessions are ignored.
    const generation = getSessionGeneration()
    const { load, clear } = useCartStore.getState()
    const responses = api.interceptors.response
    const id = responses.use(undefined, error => {
      if (
        isAxiosError(error) &&
        error.response?.status === 401 &&
        getSessionGeneration() === generation &&
        isTrackedForGeneration(error, generation) &&
        useCartStore.getState().owner === user
      ) {
        clearSessionAuth()
        clear()
        setUser(null)
        broadcastAuthChange('logout')
        toast.error(
          usePreferences.getState().lang === 'zh'
            ? '登录已过期，请重新登录。'
            : 'Your session expired. Please sign in again.'
        )
      }
      return Promise.reject(error)
    })
    void load(user)
    return () => {
      responses.eject(id)
      clear()
    }
  }, [user])

  return (
    <AuthContext.Provider
      value={{ user, establishSession, clearSession, isLoading }}
    >
      {children}
    </AuthContext.Provider>
  )
}
