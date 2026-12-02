import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RegisterForm } from './RegisterForm'

const registerUserMock = vi.fn()
const getAuthErrorMessageMock = vi.fn(
  (_err: unknown, fallback: string) => fallback
)
const recordAuditEventAPIMock = vi.fn()
const createUserMock = vi.fn()
const pushMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}))

vi.mock('@/lib/firebase/auth', () => ({
  registerUser: (...args: unknown[]) => registerUserMock(...args),
  loginWithGoogle: vi.fn(),
  getAuthErrorMessage: (...args: unknown[]) => getAuthErrorMessageMock(...args),
}))

vi.mock('@/lib/api/client', () => ({
  recordAuditEventAPI: (...args: unknown[]) => recordAuditEventAPIMock(...args),
  redeemInviteAPI: vi.fn(),
}))

vi.mock('@/lib/hooks/useClubMemberships', () => ({
  afterInviteRedeemed: vi.fn(),
}))

vi.mock('@/lib/services/userService', () => ({
  createUser: (...args: unknown[]) => createUserMock(...args),
  getUser: vi.fn(),
}))

vi.mock('@/store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector: (state: { setUser: () => void }) => unknown) =>
      selector({ setUser: vi.fn() }),
    { getState: () => ({ userData: null, setUserData: vi.fn() }) }
  ),
}))

describe('RegisterForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getAuthErrorMessageMock.mockImplementation(
      (_err: unknown, fallback: string) => fallback
    )
  })

  it('shows an explicit message when the email is already registered', async () => {
    const user = userEvent.setup()
    const authError = { code: 'auth/email-already-in-use' }
    registerUserMock.mockRejectedValue(authError)
    getAuthErrorMessageMock.mockReturnValue(
      'An account with this email already exists. Try signing in instead.'
    )

    render(<RegisterForm />)

    await user.type(screen.getByLabelText('Display name'), 'Alex')
    await user.type(screen.getByLabelText('Email'), 'alex@example.com')
    await user.type(
      screen.getByLabelText('Password', { selector: 'input' }),
      'secret1'
    )
    await user.type(screen.getByLabelText('Confirm password'), 'secret1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(getAuthErrorMessageMock).toHaveBeenCalledWith(
      authError,
      'Failed to create account. Please try again.',
      'register'
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists. Try signing in instead.'
    )
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('describes the password rule before anything is typed', () => {
    render(<RegisterForm />)
    const password = screen.getByLabelText('Password', { selector: 'input' })
    expect(password).toHaveAccessibleDescription('At least 6 characters')
    expect(password).not.toHaveAttribute('aria-invalid')
  })

  it('shows field errors on blur and ties them to their inputs', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)

    const email = screen.getByLabelText('Email')
    await user.type(email, 'alex')
    await user.tab()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription(
      'Enter a valid email, like you@club.com'
    )

    const password = screen.getByLabelText('Password', { selector: 'input' })
    await user.type(password, 'abc')
    await user.tab()
    expect(password).toHaveAccessibleDescription('Use at least 6 characters')

    const confirm = screen.getByLabelText('Confirm password')
    await user.type(confirm, 'abcdef')
    await user.tab()
    expect(confirm).toHaveAccessibleDescription("Passwords don't match")

    // Fixing the password re-checks the confirmation.
    await user.clear(password)
    await user.type(password, 'abcdef')
    await user.tab()
    expect(password).toHaveAccessibleDescription('At least 6 characters')
    expect(confirm).not.toHaveAttribute('aria-invalid')
  })

  it('does not submit until every field is valid', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(registerUserMock).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Display name')).toHaveAccessibleDescription(
      'Enter the name teammates know you by'
    )
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute(
      'aria-invalid',
      'true'
    )
  })

  it('focuses the first invalid field on submit, including passwords', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)
    await user.type(screen.getByLabelText('Display name'), 'Alex')
    await user.type(screen.getByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(
      screen.getByLabelText('Password', { selector: 'input' })
    ).toHaveFocus()
  })
})
