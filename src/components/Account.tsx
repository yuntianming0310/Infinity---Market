import { useLanguage } from '@/storefront/preferences'
import { apiErrorCode, errorPair, previewOnly } from '@/api'
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import Link from '@/components/TransitionLink'
import { ArrowRight, LogOut, ReceiptText, X } from 'lucide-react'
import { login, signup, logout } from '@/api/authentication'
import { useAuth } from '@/providers/AuthProvider'

export default function AccountDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
  }, [])

  async function close() {
    const el = dialog.current
    if (!el?.open) return
    // Keep the native focus trap and backdrop until the exit finishes.
    el.dataset.closing = ''
    await Promise.allSettled(
      el.getAnimations().map(animation => animation.finished)
    )
    if (el.open) el.close()
  }

  return (
    <dialog
      className='account-dialog'
      ref={dialog}
      aria-labelledby='account-title'
      onClose={onClose}
      onCancel={event => {
        event.preventDefault()
        void close()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) void close()
      }}
    >
      <Account close={close} />
    </dialog>
  )
}

function Account({ close }: { close: () => Promise<void> }) {
  const { t } = useLanguage()
  const { user, establishSession, clearSession, isLoading } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [register, setRegister] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<[string, string] | null>(null)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (previewOnly || pending || isLoading) return
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '')
    const data = {
      name: value('name').trim(),
      email: value('email').trim(),
      password: value('password'),
      confirmPassword: value('confirm'),
    }
    if (register) {
      if (!data.name)
        return setError(['Please enter your name.', '请输入姓名。'])
      if (data.password.length < 12 || data.password.length > 128)
        return setError([
          'Password must be 12 to 128 characters.',
          '密码长度需为 12 至 128 位。',
        ])
      if (data.password !== data.confirmPassword)
        return setError([
          'Your passwords don’t match.',
          '两次输入的密码不一致。',
        ])
    }
    const wasSignedIn = Boolean(user)
    setError(null)
    setPending(true)
    try {
      if (wasSignedIn) {
        await logout()
        // Immediately wipe session & revealed codes before the dialog exit transition runs.
        setSigningOut(true)
        clearSession()
        await close()
      } else {
        const session = await (register
          ? signup({
              name: data.name,
              email: data.email,
              password: data.password,
            })
          : login({ email: data.email, password: data.password }))
        await close()
        establishSession(session)
      }
    } catch (err) {
      if (wasSignedIn && apiErrorCode(err) === 'UNAUTHORIZED') {
        setSigningOut(true)
        clearSession()
        await close()
        return
      }
      setError(
        errorPair(
          err,
          wasSignedIn
            ? ['Couldn’t sign out. Please try again.', '退出失败，请稍后重试。']
            : [
                'Account services are unavailable. Please try again later.',
                '账户服务暂时不可用，请稍后再试。',
              ]
        )
      )
    } finally {
      setPending(false)
    }
  }
  return (
    <form
      onSubmit={submit}
      className='account'
      data-member={Boolean(user) || signingOut}
    >
      <button
        type='button'
        className='icon close'
        onClick={close}
        aria-label={t('Close', '关闭')}
      >
        <X />
      </button>
      <h2 id='account-title'>
        {user || signingOut
          ? user?.name || '\u00a0'
          : register
            ? t('Create account', '注册账户')
            : t('Sign in', '登录')}
      </h2>
      {previewOnly && (
        <p>
          {t(
            'Account services are off in this preview.',
            '预览模式下暂不支持登录和注册。'
          )}
        </p>
      )}
      {user || signingOut ? (
        <>
          <p className='account-email'>{user?.email || '\u00a0'}</p>
          <Link
            className='account-orders'
            to='/order'
            onClick={event => {
              // A route snapshot should not include the top-layer backdrop.
              const link = event.currentTarget
              if (link.href === window.location.href) void close()
              else link.closest('dialog')?.close()
            }}
          >
            <ReceiptText size={19} aria-hidden='true' />
            {t('My orders', '我的订单')}
            <ArrowRight size={18} aria-hidden='true' />
          </Link>
        </>
      ) : (
        <>
          {register && (
            <label>
              {t('Name', '姓名')}
              <input required name='name' autoComplete='name' maxLength={60} />
            </label>
          )}
          <label>
            {t('Email', '邮箱')}
            <input required name='email' type='email' autoComplete='email' />
          </label>
          <label>
            {t('Password', '密码')}
            <input
              required
              name='password'
              type='password'
              autoComplete={register ? 'new-password' : 'current-password'}
              minLength={register ? 12 : undefined}
              maxLength={128}
            />
          </label>
          {register && (
            <label>
              {t('Confirm password', '确认密码')}
              <input
                required
                name='confirm'
                type='password'
                autoComplete='new-password'
                minLength={12}
                maxLength={128}
              />
            </label>
          )}
        </>
      )}
      {error && <p role='alert'>{t(...error)}</p>}
      <button
        className={user || signingOut ? 'account-signout' : 'button'}
        disabled={previewOnly || pending || isLoading}
      >
        {(user || signingOut) && <LogOut size={18} aria-hidden='true' />}
        {pending || isLoading
          ? t('Please wait…', '请稍候…')
          : user
            ? t('Sign out', '退出登录')
            : register
              ? t('Create account', '注册账户')
              : t('Sign in', '登录')}
      </button>
      {!user && !signingOut && (
        <button
          type='button'
          disabled={pending}
          onClick={() => {
            setRegister(!register)
            setError(null)
          }}
        >
          {register
            ? t('Already registered? Sign in', '已有账户？登录')
            : t('Create an account', '注册新账户')}
        </button>
      )}
    </form>
  )
}
