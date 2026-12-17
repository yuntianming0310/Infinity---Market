import { createContext, useContext } from 'react'
import type { AuthSession, User } from '@/types'

export type { User }

export const AuthContext = createContext<{
  user: User | null
  establishSession: (session: AuthSession) => void
  clearSession: () => void
  isLoading: boolean
}>({
  user: null,
  establishSession: () => {},
  clearSession: () => {},
  isLoading: true,
})

export const useAuth = () => useContext(AuthContext)
