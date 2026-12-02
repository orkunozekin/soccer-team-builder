'use client'

import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import { Controller, type FieldErrors, useForm } from 'react-hook-form'
import { z } from 'zod'
import { FieldMessage, FormError } from '@/components/auth/FormError'
import { GoogleIcon } from '@/components/icons/GoogleIcon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'
import { recordAuditEventAPI, redeemInviteAPI } from '@/lib/api/client'
import {
  getAuthErrorMessage,
  loginWithGoogle,
  registerUser,
} from '@/lib/firebase/auth'
import { afterInviteRedeemed } from '@/lib/hooks/useClubMemberships'
import { createUser, getUser } from '@/lib/services/userService'
import { useAuthStore } from '@/store/authStore'

function safeRedirectPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/matches'
  return raw
}

export const MIN_PASSWORD_LENGTH = 6

const registerSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, 'Enter the name teammates know you by'),
    email: z
      .string()
      .trim()
      .min(1, 'Enter your email')
      .email('Enter a valid email, like you@club.com'),
    password: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `Use at least ${MIN_PASSWORD_LENGTH} characters`
      ),
    confirmPassword: z.string().min(1, 'Re-enter your password'),
    inviteCode: z.string(),
  })
  .refine(values => values.password === values.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  })

type RegisterValues = z.infer<typeof registerSchema>

/** Form order; each name is also the input id. */
const FIELD_ORDER = [
  'displayName',
  'email',
  'password',
  'confirmPassword',
] as const satisfies readonly (keyof RegisterValues)[]

/**
 * `PasswordInput` does not forward refs, so react-hook-form cannot focus it;
 * focus the first invalid field by id instead.
 */
function focusFirstError(errors: FieldErrors<RegisterValues>) {
  const first = FIELD_ORDER.find(name => errors[name])
  if (first) document.getElementById(first)?.focus()
}

/** `aria-describedby` / `aria-invalid` for a field and its message. */
function describe(id: string, error?: string, hasHint = false) {
  return {
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hasHint ? `${id}-message` : undefined,
  } as const
}

export type RegisterFormProps = {
  /** Invite code to redeem after account creation */
  inviteCode?: string | null
  /** Post-auth destination (e.g. /join?code=… or /matches) */
  redirectTo?: string | null
}

export function RegisterForm({
  inviteCode = null,
  redirectTo = null,
}: RegisterFormProps) {
  const router = useRouter()
  const setUser = useAuthStore(state => state.setUser)
  const {
    register,
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: {
      displayName: '',
      email: '',
      password: '',
      confirmPassword: '',
      inviteCode: inviteCode?.trim() ?? '',
    },
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  const destination = safeRedirectPath(redirectTo)

  const finishAfterAuth = async (uid: string) => {
    const trimmed = getValues('inviteCode').trim()
    if (trimmed) {
      const res = await redeemInviteAPI(trimmed)
      await afterInviteRedeemed({
        uid,
        clubId: res.clubId,
        alreadyMember: res.alreadyMember,
      })
      // Prefer matches after a successful join; keep explicit non-join redirects.
      if (destination.startsWith('/join')) {
        router.push('/matches')
        return
      }
    }
    router.push(destination)
  }

  const onSubmit = async ({ displayName, email, password }: RegisterValues) => {
    setError('')
    setLoading(true)

    try {
      const userCredential = await registerUser(email, password)
      const user = userCredential.user

      // Create user document in Firestore (jersey number still needed for RSVP)
      await createUser(user.uid, email, displayName || email.split('@')[0])
      recordAuditEventAPI({ action: 'auth.register' })

      await finishAfterAuth(user.uid)
    } catch (err: unknown) {
      const message = getAuthErrorMessage(
        err,
        'Failed to create account. Please try again.',
        'register'
      )
      setError(message)
      recordAuditEventAPI({
        action: 'auth.register_failed',
        metadata: { message },
      })
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError('')
    setGoogleLoading(true)
    try {
      const userCredential = await loginWithGoogle()
      const user = userCredential.user
      const existingUser = await getUser(user.uid)
      if (!existingUser) {
        const displayName =
          user.displayName ?? user.email?.split('@')[0] ?? 'User'
        await createUser(user.uid, user.email ?? '', displayName)
        recordAuditEventAPI({ action: 'auth.register' })
      } else {
        recordAuditEventAPI({ action: 'auth.login' })
      }
      setUser(user)
      await finishAfterAuth(user.uid)
    } catch (err: unknown) {
      const message = getAuthErrorMessage(
        err,
        'Failed to sign in with Google. Please try again.',
        'google'
      )
      setError(message)
      recordAuditEventAPI({
        action: 'auth.register_failed',
        metadata: { message, provider: 'google' },
      })
    } finally {
      setGoogleLoading(false)
    }
  }

  const busy = loading || googleLoading
  const inputClass = 'h-11 text-base sm:h-9 sm:text-sm'

  return (
    <form
      onSubmit={handleSubmit(onSubmit, focusFirstError)}
      noValidate
      className="w-full space-y-4"
    >
      <div className="space-y-2">
        <Label htmlFor="displayName">Display name</Label>
        <Input
          id="displayName"
          type="text"
          {...register('displayName')}
          {...describe('displayName', errors.displayName?.message)}
          required
          disabled={busy}
          className={inputClass}
          autoComplete="name"
        />
        <FieldMessage
          id="displayName-message"
          error={errors.displayName?.message}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          placeholder="you@club.com"
          {...register('email')}
          {...describe('email', errors.email?.message)}
          required
          disabled={busy}
          className={inputClass}
          autoComplete="email"
        />
        <FieldMessage id="email-message" error={errors.email?.message} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Controller
          control={control}
          name="password"
          rules={{ deps: ['confirmPassword'] }}
          render={({ field }) => (
            <PasswordInput
              id="password"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              {...describe('password', errors.password?.message, true)}
              required
              disabled={busy}
              className={inputClass}
              autoComplete="new-password"
            />
          )}
        />
        <FieldMessage
          id="password-message"
          error={errors.password?.message}
          hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <Controller
          control={control}
          name="confirmPassword"
          render={({ field }) => (
            <PasswordInput
              id="confirmPassword"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              {...describe('confirmPassword', errors.confirmPassword?.message)}
              required
              disabled={busy}
              className={inputClass}
              autoComplete="new-password"
            />
          )}
        />
        <FieldMessage
          id="confirmPassword-message"
          error={errors.confirmPassword?.message}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="inviteCode">Club invite code (optional)</Label>
        <Input
          id="inviteCode"
          type="text"
          {...register('inviteCode')}
          disabled={busy}
          className={inputClass}
          autoComplete="off"
        />
      </div>

      <FormError message={error} />

      <Button
        type="submit"
        disabled={googleLoading}
        loading={loading}
        className="h-11 w-full text-base sm:h-9 sm:text-sm"
      >
        Create account
      </Button>

      <div className="my-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-muted" />
        <span className="text-xs uppercase text-muted-foreground">
          Or continue with
        </span>
        <span className="h-px flex-1 bg-muted" />
      </div>

      <Button
        type="button"
        variant="outline"
        disabled={loading}
        loading={googleLoading}
        className="h-11 w-full text-base sm:h-9 sm:text-sm"
        onClick={handleGoogleSignIn}
      >
        <span className="inline-flex items-center justify-center">
          <GoogleIcon className="mr-2" />
          Sign up with Google
        </span>
      </Button>
    </form>
  )
}
