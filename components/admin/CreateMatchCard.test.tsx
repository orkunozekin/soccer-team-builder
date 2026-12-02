import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CreateMatchCard } from '@/components/admin/CreateMatchCard'

vi.mock('@/lib/hooks/useAuth', () => ({
  useAuth: () => ({ userData: { activeClubId: 'club-1' } }),
}))
const createMatchAPIMock = vi.fn()
vi.mock('@/lib/api/client', () => ({
  createMatchAPI: (...args: unknown[]) => createMatchAPIMock(...args),
}))
const getMatchMock = vi.fn().mockResolvedValue(null)
vi.mock('@/lib/services/matchService', () => ({
  getMatch: (...args: unknown[]) => getMatchMock(...args),
}))
vi.mock('@/store/matchStore', () => ({
  useMatchStore: () => ({ addMatch: vi.fn() }),
}))
vi.mock('@/components/admin/LocationPicker', () => ({
  LocationPicker: () => null,
}))

const originalTz = process.env.TZ

beforeEach(() => {
  // Evening in a US time zone, when the UTC date has already rolled over.
  process.env.TZ = 'America/Los_Angeles'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 17, 21, 0))
})

afterEach(() => {
  vi.useRealTimers()
  process.env.TZ = originalTz
})

test('allows picking today in the evening when UTC is already tomorrow', async () => {
  expect(new Date().toISOString().startsWith('2026-11-18')).toBe(true)

  const user = userEvent.setup()
  render(<CreateMatchCard clubId="club-1" />)

  await user.click(screen.getByRole('button', { name: 'Add match' }))
  await user.click(screen.getByRole('button', { name: 'Date' }))

  const today = screen.getByRole('button', { name: /november 17th, 2026/i })
  expect(today).toBeEnabled()
  expect(
    screen.getByRole('button', { name: /november 16th, 2026/i })
  ).toBeDisabled()
})

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Add match' }))
  await user.click(screen.getByRole('button', { name: 'Date' }))
  await user.click(screen.getByRole('button', { name: /november 20th, 2026/i }))
  await user.click(screen.getByRole('button', { name: 'Create Match' }))
}

test('shows the server message when the create fails', async () => {
  createMatchAPIMock.mockRejectedValueOnce(
    new Error('You can only create matches for your club')
  )
  const user = userEvent.setup()
  render(<CreateMatchCard clubId="club-1" />)

  await fillAndSubmit(user)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'You can only create matches for your club'
  )
})

test('links to the new match and offers Create another', async () => {
  createMatchAPIMock.mockResolvedValueOnce({ success: true, matchId: 'new-1' })
  const onMatchCreated = vi.fn()
  const user = userEvent.setup()
  render(
    <CreateMatchCard
      clubId="club-1"
      onMatchCreated={onMatchCreated}
      hrefFor={id => `/c/alpha/matches/${id}`}
    />
  )

  await fillAndSubmit(user)

  expect(
    await screen.findByRole('link', { name: 'View match' })
  ).toHaveAttribute('href', '/c/alpha/matches/new-1')
  expect(onMatchCreated).toHaveBeenCalledTimes(1)

  await user.click(screen.getByRole('button', { name: 'Create another' }))
  expect(
    screen.getByRole('button', { name: 'Create Match' })
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('link', { name: 'View match' })
  ).not.toBeInTheDocument()
})

test('still reports success when reading the new match back fails', async () => {
  createMatchAPIMock.mockResolvedValueOnce({ success: true, matchId: 'new-2' })
  getMatchMock.mockRejectedValueOnce(
    new Error('FirebaseError: [code=unavailable] raw internals')
  )
  const user = userEvent.setup()
  render(
    <CreateMatchCard clubId="club-1" hrefFor={id => `/c/alpha/matches/${id}`} />
  )

  await fillAndSubmit(user)

  expect(
    await screen.findByRole('link', { name: 'View match' })
  ).toHaveAttribute('href', '/c/alpha/matches/new-2')
  expect(screen.queryByText(/raw internals/)).not.toBeInTheDocument()
})
