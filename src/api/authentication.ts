import axiosInstance, {
  isAuthSession,
  type InfinityRequestConfig,
} from '@/api'
import type { AuthSession } from '@/types'

export async function signup({
  name,
  email,
  password,
}: {
  name: string
  email: string
  password: string
}): Promise<AuthSession> {
  const res = await axiosInstance.post<unknown, unknown>('/signup', {
    name,
    email,
    password,
  })
  if (!isAuthSession(res)) throw new Error('Invalid signup response')
  return res
}

export async function login({
  email,
  password,
}: {
  email: string
  password: string
}): Promise<AuthSession> {
  const res = await axiosInstance.post<unknown, unknown>('/login', {
    email,
    password,
  })
  if (!isAuthSession(res)) throw new Error('Invalid login response')
  return res
}

export async function getSession(): Promise<AuthSession | null> {
  const res = await axiosInstance.get<unknown, unknown>('/session', {
    timeout: 4000,
  })
  if (!res || typeof res !== 'object' || !('session' in res)) {
    throw new Error('Invalid session response')
  }
  const { session } = res as { session: unknown }
  if (session === null) return null
  if (!isAuthSession(session)) throw new Error('Invalid session payload')
  return session
}

export async function logout(): Promise<void> {
  const config: InfinityRequestConfig = { idempotent: true }
  await axiosInstance.post('/logout', undefined, config)
}
