import axios from 'axios'

export const previewOnly = import.meta.env.MODE === 'showcase'

const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_BASE_URL,
  timeout: 12000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

axiosInstance.interceptors.response.use(response => response.data)

// Only surface client-facing API messages. Transport errors use translated copy.
export function apiMessage(error: unknown): string | undefined {
  if (!axios.isAxiosError(error) || !error.response) return
  const { status, data } = error.response
  if (status >= 400 && status < 500 && typeof data?.message === 'string')
    return data.message
}

export default axiosInstance
