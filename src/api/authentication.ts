import type { User } from '@/providers/AuthProvider/context'
import axiosInstance from '@/api'

export async function signup({
  name,
  email,
  password,
  confirmPassword,
}: {
  name: string
  email: string
  password: string
  confirmPassword: string
}) {
  const res = await axiosInstance.post<unknown, { data: { user: User } }>(
    '/users/signup',
    {
      name,
      email,
      password,
      passwordConfirm: confirmPassword,
    }
  )

  return res
}

export async function login({
  email,
  password,
}: {
  email: string
  password: string
}) {
  const res = await axiosInstance.post<unknown, { data: { user: User } }>(
    '/users/login',
    {
      email,
      password,
    }
  )

  return res
}

export async function isLoggedIn() {
  const res = await axiosInstance.get<
    unknown,
    {
      isAuthenticated: boolean
      data: { user: User }
    }
  >('/users/isLoggedIn', { timeout: 4000 })

  return res
}

export async function logout() {
  const res = await axiosInstance.get<unknown, { status: string }>(
    '/users/logout'
  )

  return res
}
