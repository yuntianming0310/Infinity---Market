import {
  createContext,
  useContext,
  type Dispatch,
  type SetStateAction,
} from 'react'

export type User = { name: string; email: string; _id: string }

export const AuthContext = createContext<{
  user: User | null
  setUser: Dispatch<SetStateAction<User | null>>
  isLoading: boolean
}>({ user: null, setUser: () => {}, isLoading: true })

export const useAuth = () => useContext(AuthContext)
