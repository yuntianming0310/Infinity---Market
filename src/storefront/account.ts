import { createContext, useContext } from 'react'

export const AccountContext = createContext<() => void>(() => {})
export const useAccount = () => useContext(AccountContext)
