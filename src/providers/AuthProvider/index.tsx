import { usePreferences } from '@/storefront/preferences'
import api, { previewOnly } from '@/api'
import { isAxiosError } from 'axios'
import { useEffect, useLayoutEffect, useState } from 'react'
import { isLoggedIn } from '@/api/authentication'
import { useCartStore } from '@/stores/cartStore'
import { AuthContext, type User } from './context'
import toast from 'react-hot-toast'

// eslint-disable-next-line react-refresh/only-export-components
export { useAuth } from './context'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(!previewOnly)

  useEffect(() => {
    if (previewOnly) return
    let active = true
    isLoggedIn()
      .then(session => {
        if (typeof session?.isAuthenticated !== 'boolean')
          throw new Error('Invalid session')
        if (active && session.isAuthenticated) setUser(session.data.user)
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

  useLayoutEffect(() => {
    if (!user) return
    // Axios captures the interceptor at request time. Ignore late 401s from older sessions.
    const { load, clear } = useCartStore.getState()
    const responses = api.interceptors.response
    const id = responses.use(undefined, error => {
      if (
        isAxiosError(error) &&
        error.response?.status === 401 &&
        useCartStore.getState().owner === user
      ) {
        clear()
        setUser(null)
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
    <AuthContext.Provider value={{ user, setUser, isLoading }}>
      {children}
    </AuthContext.Provider>
  )
}
