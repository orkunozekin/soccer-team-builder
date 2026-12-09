import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'
import { updateProfileAPI } from '@/lib/api/client'
import { logoutUser } from '@/lib/firebase/auth'
import type { ClubMembershipWithClub } from '@/types/club'

const pushMock = vi.fn()
const replaceMock = vi.fn()
const setUserDataMock = vi.fn()
const mergeUserDataMock = vi.fn()
const useAuthMock = vi.fn()
const useAdminMock = vi.fn()
const useClubMembershipsMock = vi.fn()
const useFeatureFlagMock = vi.fn()
const usePathnameMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => usePathnameMock(),
}))

// jsdom cannot follow real anchor navigation; keep Link clicks in-page.
vi.mock('next/link', async () => {
  const { forwardRef } = await import('react')
  const Link = forwardRef<
    HTMLAnchorElement,
    React.AnchorHTMLAttributes<HTMLAnchorElement>
  >(({ onClick, ...rest }, ref) => (
    <a
      ref={ref}
      onClick={event => {
        event.preventDefault()
        onClick?.(event)
      }}
      {...rest}
    />
  ))
  Link.displayName = 'Link'
  return { default: Link }
})

vi.mock('@/lib/hooks/useAuth', () => ({
  useAuth: () => useAuthMock(),
}))

vi.mock('@/lib/hooks/useAdmin', () => ({
  useAdmin: () => useAdminMock(),
}))

vi.mock('@/lib/hooks/useClubMemberships', () => ({
  useClubMemberships: () => useClubMembershipsMock(),
}))

vi.mock('@/lib/hooks/useClubSlugAccess', () => ({
  useClubSlugAccess: () => ({ status: 'forbidden' }),
}))

vi.mock('@/lib/flags/useFeatureFlag', () => ({
  useFeatureFlag: (key: string) => useFeatureFlagMock(key),
  useFeatureFlagReady: () => true,
}))

vi.mock('@/store/authStore', () => ({
  useAuthStore: (
    selector: (s: {
      setUserData: typeof setUserDataMock
      mergeUserData: typeof mergeUserDataMock
    }) => unknown
  ) =>
    selector({
      setUserData: setUserDataMock,
      mergeUserData: mergeUserDataMock,
    }),
}))

vi.mock('@/lib/api/client', () => ({
  updateProfileAPI: vi.fn(),
}))

vi.mock('@/lib/firebase/auth', () => ({
  logoutUser: vi.fn(),
}))

function membership(
  clubId: string,
  name: string,
  role: ClubMembershipWithClub['role'] = 'player'
): ClubMembershipWithClub {
  return {
    id: `${clubId}_u1`,
    clubId,
    userId: 'u1',
    role,
    status: 'active',
    joinedAt: new Date(),
    updatedAt: new Date(),
    club: {
      id: clubId,
      name,
      slug: clubId,
      settings: { allowPlayerInvites: false },
    },
  }
}

/** Desktop rail (`aside`). jsdom renders both rail and mobile header. */
function rail() {
  return within(screen.getByRole('complementary'))
}

describe('AppShell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    usePathnameMock.mockReturnValue('/c/alpha/matches')
    useAuthMock.mockReturnValue({
      user: { uid: 'u1', email: 'u1@example.com' },
      userData: { uid: 'u1', displayName: 'Pat Player', activeClubId: 'alpha' },
      loading: false,
    })
    useAdminMock.mockReturnValue({ isSuperUser: false, isAdmin: false })
    useFeatureFlagMock.mockReturnValue(false)
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        membership('alpha', 'Alpha FC'),
        membership('beta', 'Beta United', 'club_admin'),
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
  })

  it('shows only the centered brand when signed out', () => {
    useAuthMock.mockReturnValue({ user: null, userData: null, loading: false })
    render(
      <AppShell>
        <p>page</p>
      </AppShell>
    )
    expect(screen.getByText('Soccerville')).toBeInTheDocument()
    expect(screen.getByText('page')).toBeInTheDocument()
    expect(screen.queryByLabelText('Switch club')).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('renders page content next to the club rail', () => {
    render(
      <AppShell>
        <p>page</p>
      </AppShell>
    )
    expect(screen.getByText('page')).toBeInTheDocument()
    expect(rail().getByLabelText('Switch club')).toHaveTextContent('Alpha FC')
    expect(rail().getByRole('link', { name: 'Matches' })).toHaveAttribute(
      'href',
      '/c/alpha/matches'
    )
  })

  it('highlights the active club section', () => {
    render(<AppShell />)
    expect(rail().getByRole('link', { name: 'Matches' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('shows roster, invites, and settings for club admins', () => {
    usePathnameMock.mockReturnValue('/c/beta/roster')
    render(<AppShell />)
    expect(rail().getByLabelText('Switch club')).toHaveTextContent(
      'Beta United'
    )
    expect(rail().getByRole('link', { name: 'Roster' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(rail().getByRole('link', { name: 'Invites' })).toHaveAttribute(
      'href',
      '/c/beta/invites'
    )
    expect(rail().getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/c/beta/settings'
    )
  })

  it('hides admin sections for players without invite permission', () => {
    render(<AppShell />)
    expect(
      rail().queryByRole('link', { name: 'Roster' })
    ).not.toBeInTheDocument()
    expect(
      rail().queryByRole('link', { name: 'Invites' })
    ).not.toBeInTheDocument()
  })

  it('keeps account links out of club sections and in the account nav', () => {
    useAdminMock.mockReturnValue({ isSuperUser: true, isAdmin: true })
    usePathnameMock.mockReturnValue('/profile')
    render(<AppShell />)
    const clubNav = rail().getByRole('navigation', { name: 'Club sections' })
    expect(
      within(clubNav).queryByRole('link', { name: 'Profile' })
    ).not.toBeInTheDocument()
    const adminNav = rail().getByRole('navigation', { name: 'Admin sections' })
    expect(
      within(adminNav).getByRole('link', { name: 'All matches' })
    ).toHaveAttribute('href', '/admin/matches')
    expect(
      within(adminNav).getByRole('link', { name: 'Analytics' })
    ).toHaveAttribute('href', '/admin/analytics')
    expect(
      within(adminNav).getByRole('link', { name: 'Users' })
    ).toHaveAttribute('href', '/admin/users')
    expect(within(adminNav).queryByText('Admin')).not.toBeInTheDocument()
    expect(
      within(clubNav).queryByRole('link', { name: 'Analytics' })
    ).not.toBeInTheDocument()

    const accountNav = rail().getByRole('navigation', {
      name: 'Account sections',
    })
    expect(
      within(accountNav).getByRole('link', { name: 'Profile' })
    ).toHaveAttribute('href', '/profile')
    expect(
      within(accountNav).getByRole('link', { name: 'Profile' })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      within(accountNav).getByRole('link', { name: 'My clubs' })
    ).toHaveAttribute('href', '/clubs')
    expect(
      within(accountNav).queryByRole('link', { name: 'Analytics' })
    ).not.toBeInTheDocument()
    expect(rail().getByRole('button', { name: 'Sign out' })).toBeInTheDocument()

    for (const nav of [clubNav, adminNav, accountNav]) {
      for (const link of within(nav).getAllByRole('link')) {
        expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
      }
    }
  })

  it('groups account links with the user name and sign out', async () => {
    const user = userEvent.setup()
    render(<AppShell />)

    const railFooter = rail().getByRole('navigation', {
      name: 'Account sections',
    }).parentElement as HTMLElement
    expect(
      within(railFooter).getByRole('button', { name: 'Sign out' })
    ).toBeInTheDocument()
    expect(
      within(railFooter).queryByRole('navigation', { name: 'Club sections' })
    ).not.toBeInTheDocument()
    const railScroll = railFooter.closest('.overflow-y-auto') as HTMLElement
    expect(
      within(railScroll).getByRole('navigation', { name: 'Club sections' })
    ).toBeInTheDocument()

    await user.click(screen.getByLabelText('Open club menu'))
    const sheetFooter = within(screen.getByRole('dialog')).getByRole(
      'navigation',
      { name: 'Account sections' }
    ).parentElement as HTMLElement
    expect(
      within(sheetFooter).getByRole('button', { name: 'Sign out' })
    ).toBeInTheDocument()
    expect(
      within(sheetFooter).queryByRole('navigation', { name: 'Club sections' })
    ).not.toBeInTheDocument()
    const sheetScroll = sheetFooter.closest('.overflow-y-auto') as HTMLElement
    expect(
      within(sheetScroll).getByRole('navigation', { name: 'Club sections' })
    ).toBeInTheDocument()
  })

  it('shows the theme toggle by the user name in the rail and the sheet when the flag is on', async () => {
    const user = userEvent.setup()
    useFeatureFlagMock.mockImplementation(key => key === 'light-theme')
    render(<AppShell />)

    const railGroup = rail().getByRole('group', { name: 'Theme' })
    expect(railGroup.parentElement).toHaveTextContent('Pat Player')
    expect(
      within(railGroup).getByRole('button', { name: 'Dark theme' })
    ).toBeInTheDocument()
    expect(
      within(railGroup).getByRole('button', { name: 'Light theme' })
    ).toBeInTheDocument()

    await user.click(screen.getByLabelText('Open club menu'))
    const sheetGroup = within(screen.getByRole('dialog')).getByRole('group', {
      name: 'Theme',
    })
    expect(sheetGroup.parentElement).toHaveTextContent('Pat Player')
    expect(
      within(sheetGroup).getByRole('button', { name: 'Light theme' })
    ).toBeInTheDocument()
  })

  it('hides the theme toggle when the flag is off', () => {
    render(<AppShell />)
    expect(
      screen.queryByRole('group', { name: 'Theme' })
    ).not.toBeInTheDocument()
  })

  it('hides admin sections for non super users', () => {
    render(<AppShell />)
    expect(
      rail().queryByRole('navigation', { name: 'Admin sections' })
    ).not.toBeInTheDocument()
    expect(
      rail().getByRole('navigation', { name: 'Account sections' })
    ).toBeInTheDocument()
    expect(
      rail().queryByRole('link', { name: 'Analytics' })
    ).not.toBeInTheDocument()
  })

  it('opens club sections in a mobile sheet', async () => {
    const user = userEvent.setup()
    usePathnameMock.mockReturnValue('/c/beta/matches')
    render(<AppShell />)
    await user.click(screen.getByLabelText('Open club menu'))
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.getByRole('link', { name: 'Roster' })).toHaveAttribute(
      'href',
      '/c/beta/roster'
    )
    expect(
      sheet.getByRole('navigation', { name: 'Account sections' })
    ).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    await user.click(sheet.getByRole('link', { name: 'Roster' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('closes the mobile sheet on sign-out and clears its page lock', async () => {
    const user = userEvent.setup()
    let releaseLogout: () => void = () => {}
    vi.mocked(logoutUser).mockImplementation(
      () =>
        new Promise<void>(resolve => {
          releaseLogout = resolve
        })
    )
    render(<AppShell />)
    await user.click(screen.getByLabelText('Open club menu'))
    const sheet = within(screen.getByRole('dialog'))

    const signOut = user.click(sheet.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // The sheet (a Radix dialog) locks the page while open. Closing it from
    // sign-out must not leave that lock after logout finishes.
    document.body.style.pointerEvents = 'none'
    document.body.setAttribute('data-scroll-locked', '1')
    document.body.classList.add('block-interactivity-1')

    releaseLogout()
    await signOut

    await waitFor(() => {
      expect(logoutUser).toHaveBeenCalledOnce()
      expect(replaceMock).toHaveBeenCalledWith('/login')
    })
    expect(document.body.style.pointerEvents).toBe('')
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false)
    expect(document.body.classList.contains('block-interactivity-1')).toBe(
      false
    )
  })

  it('closes the mobile sheet when joining a club from the empty state', async () => {
    const user = userEvent.setup()
    useClubMembershipsMock.mockReturnValue({
      memberships: [],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    render(<AppShell />)
    await user.click(screen.getByLabelText('Open club menu'))
    const sheet = within(screen.getByRole('dialog'))
    await user.click(sheet.getByRole('link', { name: /join a club/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('shows a Join prompt when the user has no memberships', () => {
    useClubMembershipsMock.mockReturnValue({
      memberships: [],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    render(<AppShell />)
    expect(rail().getByText(/not in a club yet/i)).toBeInTheDocument()
    expect(rail().getByRole('link', { name: /join a club/i })).toHaveAttribute(
      'href',
      '/join'
    )
    expect(rail().queryByLabelText('Switch club')).not.toBeInTheDocument()
  })

  it('shows a retryable error instead of Join when memberships fail', async () => {
    const user = userEvent.setup()
    const refresh = vi.fn()
    useClubMembershipsMock.mockReturnValue({
      memberships: [],
      loading: false,
      error: 'Failed to load clubs',
      refresh,
    })
    render(<AppShell />)
    expect(rail().getByText(/could not load clubs/i)).toBeInTheDocument()
    expect(rail().queryByText(/not in a club yet/i)).not.toBeInTheDocument()
    await user.click(rail().getByRole('button', { name: /try again/i }))
    expect(refresh).toHaveBeenCalled()
  })

  it('switches club via PATCH and navigates to the new club matches', async () => {
    const user = userEvent.setup()
    vi.mocked(updateProfileAPI).mockResolvedValue({ success: true })
    render(<AppShell />)
    await user.click(rail().getByLabelText('Switch club'))
    await user.click(screen.getByRole('button', { name: /beta united/i }))

    await waitFor(() => {
      expect(updateProfileAPI).toHaveBeenCalledWith({ activeClubId: 'beta' })
    })
    expect(mergeUserDataMock).toHaveBeenCalledWith('u1', {
      activeClubId: 'beta',
    })
    expect(pushMock).toHaveBeenCalledWith('/c/beta/matches')
  })

  it('lands on matches when the new club role cannot open the section', async () => {
    const user = userEvent.setup()
    usePathnameMock.mockReturnValue('/c/beta/roster')
    vi.mocked(updateProfileAPI).mockResolvedValue({ success: true })
    render(<AppShell />)
    await user.click(rail().getByLabelText('Switch club'))
    await user.click(screen.getByRole('button', { name: /alpha fc/i }))

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith('/c/alpha/matches')
    })
  })

  it('stays on my clubs when switching from that page', async () => {
    const user = userEvent.setup()
    usePathnameMock.mockReturnValue('/clubs')
    vi.mocked(updateProfileAPI).mockResolvedValue({ success: true })
    render(<AppShell />)
    await user.click(rail().getByLabelText('Switch club'))
    await user.click(screen.getByRole('button', { name: /beta united/i }))

    await waitFor(() => {
      expect(updateProfileAPI).toHaveBeenCalledWith({ activeClubId: 'beta' })
    })
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('stays on profile when switching from a platform page', async () => {
    const user = userEvent.setup()
    usePathnameMock.mockReturnValue('/profile')
    vi.mocked(updateProfileAPI).mockResolvedValue({ success: true })
    render(<AppShell />)
    await user.click(rail().getByLabelText('Switch club'))
    await user.click(screen.getByRole('button', { name: /beta united/i }))

    await waitFor(() => {
      expect(updateProfileAPI).toHaveBeenCalledWith({ activeClubId: 'beta' })
    })
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('keeps a failed switch inside the switcher with retry and dismiss', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(updateProfileAPI)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockRejectedValueOnce(new Error('Network down'))
    render(<AppShell />)
    await user.click(rail().getByLabelText('Switch club'))
    await user.click(screen.getByRole('button', { name: /beta united/i }))

    const popover = within(await screen.findByRole('dialog'))
    expect(popover.getByRole('alert')).toHaveTextContent('Network down')
    // Only the switcher the user opened reports the failure.
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(pushMock).not.toHaveBeenCalled()

    await user.click(popover.getByRole('button', { name: 'Dismiss error' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /beta united/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Network down')
    vi.mocked(updateProfileAPI).mockResolvedValue({ success: true })
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith('/c/beta/matches')
    })
    expect(updateProfileAPI).toHaveBeenCalledTimes(3)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('never shows or retries another switcher’s failure', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        membership('alpha', 'Alpha FC'),
        membership('beta', 'Beta United', 'club_admin'),
        membership('gamma', 'Gamma Rovers'),
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    vi.mocked(updateProfileAPI)
      .mockRejectedValueOnce(new Error('Rail failed'))
      .mockRejectedValueOnce(new Error('Header failed'))
    render(<AppShell />)
    const [railTrigger, headerTrigger] = screen.getAllByLabelText('Switch club')

    await user.click(railTrigger)
    await user.click(screen.getByRole('button', { name: /beta united/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Rail failed')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await user.click(headerTrigger)
    await user.click(screen.getByRole('button', { name: /gamma rovers/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Header failed')
    vi.mocked(updateProfileAPI).mockResolvedValue({ success: true })
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(updateProfileAPI).toHaveBeenLastCalledWith({
        activeClubId: 'gamma',
      })
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // The rail's closed failure does not come back.
    await user.click(railTrigger)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('wraps page content in a main landmark behind a skip link', () => {
    render(
      <AppShell>
        <p>page</p>
      </AppShell>
    )
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('id', 'content')
    expect(within(main).getByText('page')).toBeInTheDocument()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(
      screen.getByRole('link', { name: 'Skip to content' })
    ).toHaveAttribute('href', '#content')
  })

  it('keeps the main landmark and skip link when signed out', () => {
    useAuthMock.mockReturnValue({ user: null, userData: null, loading: false })
    render(
      <AppShell>
        <p>page</p>
      </AppShell>
    )
    expect(
      within(screen.getByRole('main')).getByText('page')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Skip to content' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: 'Club tabs' })
    ).not.toBeInTheDocument()
  })

  it('shows club tabs on phones with the active section marked', () => {
    usePathnameMock.mockReturnValue('/c/beta/invites')
    render(<AppShell />)
    const tabs = within(screen.getByRole('navigation', { name: 'Club tabs' }))
    expect(tabs.getAllByRole('link').map(link => link.textContent)).toEqual([
      'Matches',
      'Schedules',
      'Roster',
      'Invites',
      'Settings',
    ])
    expect(tabs.getByRole('link', { name: 'Invites' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(tabs.getByRole('link', { name: 'Matches' })).not.toHaveAttribute(
      'aria-current'
    )
  })

  it('hides club tabs when the club has a single section', () => {
    render(<AppShell />)
    expect(
      screen.queryByRole('navigation', { name: 'Club tabs' })
    ).not.toBeInTheDocument()
  })

  it('hides club tabs on platform admin pages', () => {
    usePathnameMock.mockReturnValue('/admin/users')
    useClubMembershipsMock.mockReturnValue({
      memberships: [membership('beta', 'Beta United', 'club_admin')],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    render(<AppShell />)
    expect(
      screen.queryByRole('navigation', { name: 'Club tabs' })
    ).not.toBeInTheDocument()
  })
})
