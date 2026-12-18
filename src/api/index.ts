import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'
import type { AuthSession, User } from '@/types'

export const previewOnly = import.meta.env.MODE === 'showcase'
const baseURL = import.meta.env.VITE_BASE_URL || '/api/v2'

export interface InfinityRequestConfig extends AxiosRequestConfig {
  idempotent?: boolean
}

interface TrackedRequestConfig extends InternalAxiosRequestConfig {
  idempotent?: boolean
  __csrfRetried?: boolean
  __sessionGen?: number
  __sessionUserId?: string
}

type SessionAuth = {
  userId: string
  csrfToken: string
  generation: number
}

let sessionGeneration = 0
let activeSession: SessionAuth | null = null

export function setSessionAuth(
  userId: string,
  csrfToken: string,
  rotate = true
) {
  if (rotate || !activeSession || activeSession.userId !== userId) {
    sessionGeneration += 1
  }
  activeSession = { userId, csrfToken, generation: sessionGeneration }
  return sessionGeneration
}

export function clearSessionAuth() {
  sessionGeneration += 1
  activeSession = null
  return sessionGeneration
}

export function getSessionGeneration() {
  return sessionGeneration
}

export function isTrackedForGeneration(error: unknown, generation: number) {
  if (!axios.isAxiosError(error)) return false
  const config = error.config as TrackedRequestConfig | undefined
  return config?.__sessionGen === generation
}

export function isUser(value: unknown): value is User {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const u = value as Partial<User>
  return (
    typeof u.id === 'string' &&
    u.id.length > 0 &&
    typeof u.name === 'string' &&
    typeof u.email === 'string'
  )
}

export function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const s = value as Partial<AuthSession>
  return (
    isUser(s.user) &&
    typeof s.csrfToken === 'string' &&
    s.csrfToken.length > 0
  )
}

export function apiErrorCode(error: unknown): string | undefined {
  if (!axios.isAxiosError(error) || !error.response) return undefined
  const data = error.response.data
  if (
    data &&
    typeof data === 'object' &&
    'code' in data &&
    typeof (data as { code?: unknown }).code === 'string'
  ) {
    return (data as { code: string }).code
  }
  return undefined
}

const errorCopy: Record<string, [string, string]> = {
  INVALID_CREDENTIALS: [
    'Incorrect email or password.',
    '邮箱或密码不正确。',
  ],
  ACCOUNT_UNAVAILABLE: [
    'Unable to create an account with this email.',
    '该邮箱无法完成注册。',
  ],
  UNAUTHORIZED: [
    'Your session expired. Please sign in again.',
    '登录已过期，请重新登录。',
  ],
  CSRF_INVALID: [
    'Security check expired. Please refresh and try again.',
    '安全校验已失效，请刷新页面后重试。',
  ],
  ORIGIN_INVALID: [
    'Request origin is not allowed by the store server.',
    '当前访问来源未通过服务端校验。',
  ],
  RATE_LIMIT: [
    'Too many attempts. Please wait a moment and try again.',
    '操作过于频繁，请稍后再试。',
  ],
  BAG_CHANGED: [
    'Your bag changed in another tab. We refreshed it—please review and try again.',
    '购物袋已在其他标签页更新，已为你刷新，请核对后重试。',
  ],
  SKU_UNAVAILABLE: [
    'This item is currently unavailable.',
    '该规格当前暂不可售。',
  ],
  INVALID_SELECTION: [
    'Check item quantities (up to 10 items per order) and try again.',
    '请检查商品数量（每笔订单最多 10 件）后重试。',
  ],
  CHECKOUT_DISABLED: [
    'Checkout is not enabled yet.',
    '结算功能暂未开放。',
  ],
  IDEMPOTENCY_CONFLICT: [
    'This checkout request conflicted with an earlier order. Please refresh and try again.',
    '本次下单与先前的提交冲突，请刷新后重试。',
  ],
  QUOTE_USED: [
    'An order has already been created. Check your orders before trying again.',
    '已创建订单，请先查看订单记录，避免重复下单。',
  ],
  QUOTE_UNAVAILABLE: [
    'These prices are no longer valid. Review the order again.',
    '上次核对已失效，请重新核对订单。',
  ],
  OPEN_ORDER_LIMIT: [
    'You have two unsettled orders. Check your orders first. If you’ve paid, don’t pay again. Contact support if verification takes too long.',
    '有两笔订单尚未结清，请先查看订单。若已付款请勿重复付款，长期待核实请联系客服。',
  ],
  PRICE_CHANGED: [
    'Prices have changed. Review the order again to continue.',
    '商品价格已变动，请重新核对订单。',
  ],
  OUT_OF_STOCK: [
    'Not enough redemption codes are available right now.',
    '当前可用兑换码库存不足，请稍后重试或调整数量。',
  ],
  ORDER_NOT_CANCELLABLE: [
    'This order can no longer be cancelled. Check its status.',
    '订单已无法取消，请查看最新状态。',
  ],
  ORDER_NOT_PAYABLE: [
    'This order can no longer be paid.',
    '该订单当前不可发起支付。',
  ],
  PAYMENT_PENDING: [
    'Payment status is unconfirmed. Do not pay again.',
    '支付结果待核实，请勿重复付款。',
  ],
  PAYMENT_STARTING: [
    'Payment is being prepared. Please wait a moment and try again.',
    '正在发起支付，请稍候重试。',
  ],
  PAYMENT_CHANGED: [
    'Payment status changed. Please refresh order details.',
    '支付状态已变更，请刷新订单状态。',
  ],
  PAYMENT_CHANNEL_LOCKED: [
    'This order already has an active payment attempt on another channel. Continue with the original channel or wait until it closes.',
    '该订单已绑定另一支付方式且尝试仍在进行中，请使用原方式继续支付或等待关闭后再试。',
  ],
  INVALID_CHANNEL: [
    'Selected payment method is not available. Please choose another option.',
    '所选支付方式当前不可用，请重新选择。',
  ],
  INVALID_REQUEST: [
    'Please check your input and try again.',
    '请检查填写内容后重试。',
  ],
}

export function errorPair(
  error: unknown,
  fallback: [string, string]
): [string, string] {
  const code = apiErrorCode(error)
  if (code && errorCopy[code]) return errorCopy[code]
  return fallback
}

const axiosInstance = axios.create({
  baseURL,
  timeout: 12000,
  withCredentials: true,
})

const csrfExemptPaths = new Set(['/login', '/signup'])

axiosInstance.interceptors.request.use(config => {
  const tracked = config as TrackedRequestConfig
  const method = (tracked.method || 'get').toLowerCase()
  const isReadOnly = method === 'get' || method === 'head'

  if (tracked.data === undefined && tracked.headers) {
    delete tracked.headers['Content-Type']
    delete tracked.headers['content-type']
  }

  if (activeSession) {
    tracked.__sessionGen = activeSession.generation
    tracked.__sessionUserId = activeSession.userId
    if (!isReadOnly && !csrfExemptPaths.has(tracked.url || '')) {
      tracked.headers.set('X-CSRF-Token', activeSession.csrfToken)
    }
  }

  return tracked
})

async function refreshCsrfForSameUser(
  expectedUserId: string,
  expectedGen: number
): Promise<string | null> {
  const res = await axios.get<{ session?: unknown }>('/session', {
    baseURL,
    withCredentials: true,
    timeout: 4000,
  })
  const next = res.data?.session
  if (!isAuthSession(next)) return null
  if (
    !activeSession ||
    activeSession.generation !== expectedGen ||
    activeSession.userId !== expectedUserId ||
    next.user.id !== expectedUserId
  ) {
    return null
  }
  activeSession = {
    userId: activeSession.userId,
    csrfToken: next.csrfToken,
    generation: activeSession.generation,
  }
  return next.csrfToken
}

axiosInstance.interceptors.response.use(
  response => response.data,
  async (error: AxiosError) => {
    const config = error.config as TrackedRequestConfig | undefined
    if (
      error.response?.status === 403 &&
      apiErrorCode(error) === 'CSRF_INVALID' &&
      config?.idempotent &&
      !config.__csrfRetried &&
      config.__sessionUserId &&
      config.__sessionGen !== undefined
    ) {
      try {
        const refreshed = await refreshCsrfForSameUser(
          config.__sessionUserId,
          config.__sessionGen
        )
        if (refreshed) {
          config.__csrfRetried = true
          config.headers.set('X-CSRF-Token', refreshed)
          return axiosInstance.request(config)
        }
      } catch {
        // Fall through and surface the original 403 error.
      }
    }
    return Promise.reject(error)
  }
)

export default axiosInstance
