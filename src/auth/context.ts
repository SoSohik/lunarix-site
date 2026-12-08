import { createContext, useContext } from 'react'
import type { User } from '../lib/api/types'

export interface AuthState { user: User | null; ready: boolean }
export const AuthContext = createContext<AuthState>({ user: null, ready: false })
export const useAuth = () => useContext(AuthContext)
