import { useRef, useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RSVPPositionModal, type SkillStepMode } from './RSVPPositionModal'
import { SKILL_QUESTIONNAIRE } from '@/lib/skill/scoring'

vi.mock('@/components/profile/PositionSelector', () => ({
  PositionSelector: () => <div>PositionSelector</div>,
}))

function Harness({
  skillStep,
  skillError,
  onConfirm,
  error,
  loading,
  goalkeeperCount,
  defaultPosition = 'ST',
}: {
  skillStep?: SkillStepMode
  skillError?: string | null
  onConfirm: (...args: unknown[]) => void | boolean | Promise<void | boolean>
  error?: string | null
  loading?: boolean
  goalkeeperCount?: number
  defaultPosition?: string | null
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open modal
      </button>
      <RSVPPositionModal
        open={open}
        onOpenChange={setOpen}
        defaultPosition={defaultPosition}
        onConfirm={onConfirm}
        skillStep={skillStep}
        skillError={skillError}
        error={error}
        loading={loading}
        goalkeeperCount={goalkeeperCount}
      />
    </>
  )
}

async function answerAll(user: ReturnType<typeof userEvent.setup>) {
  for (const question of SKILL_QUESTIONNAIRE) {
    await user.click(
      screen.getByRole('radio', { name: question.options[1].label })
    )
  }
}

describe('RSVPPositionModal', () => {
  it('without the skill step, confirms from the position step as before', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    expect(screen.getByText('Select your position')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Next' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: "I'm in · ST" }))
    expect(onConfirm).toHaveBeenCalledWith('ST', undefined)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('with the skill step, Next shows the questionnaire and Confirm needs all answers', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness skillStep="required" onConfirm={onConfirm} />)

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    expect(
      screen.queryByRole('button', { name: "I'm in · ST" })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByText('Your game')).toBeInTheDocument()
    const confirm = screen.getByRole('button', { name: "I'm in · ST" })
    expect(confirm).toBeDisabled()
    await answerAll(user)
    expect(confirm).toBeEnabled()

    await user.click(confirm)
    expect(onConfirm).toHaveBeenCalledWith('ST', {
      firstTouch: 2,
      passing: 2,
      fitness: 2,
      gameSense: 2,
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('has no Skip: Confirm stays disabled until every question is answered; Back returns to position', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness skillStep="required" onConfirm={onConfirm} />)

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
    await user.click(
      screen.getByRole('radio', {
        name: SKILL_QUESTIONNAIRE[0].options[0].label,
      })
    )
    expect(screen.getByRole('button', { name: "I'm in · ST" })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Select your position')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: "I'm in · ST" })
    ).not.toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('while checking, Next is disabled and there is no way to confirm', async () => {
    const user = userEvent.setup()
    render(<Harness skillStep="checking" onConfirm={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: "I'm in · ST" })
    ).not.toBeInTheDocument()
  })

  it('stays open with the error and the answers when onConfirm resolves false', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn().mockResolvedValue(false)
    const { rerender } = render(
      <Harness skillStep="required" onConfirm={onConfirm} />
    )

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await answerAll(user)
    await user.click(screen.getByRole('button', { name: "I'm in · ST" }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    rerender(
      <Harness
        skillStep="required"
        skillError="Couldn’t save your answers"
        onConfirm={onConfirm}
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Couldn’t save your answers'
    )
    expect(
      screen.getByRole('radio', {
        name: SKILL_QUESTIONNAIRE[0].options[1].label,
      })
    ).toBeChecked()
  })

  it('resets the step and answers when reopened', async () => {
    const user = userEvent.setup()
    render(<Harness skillStep="required" onConfirm={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(
      screen.getByRole('radio', {
        name: SKILL_QUESTIONNAIRE[0].options[0].label,
      })
    )
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    expect(screen.getByText('Select your position')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(
      screen.getByRole('radio', {
        name: SKILL_QUESTIONNAIRE[0].options[0].label,
      })
    ).not.toBeChecked()
  })

  describe('keyboard and errors', () => {
    it('focuses the confirm button, which names the preselected position', async () => {
      const user = userEvent.setup()
      render(<Harness onConfirm={vi.fn()} />)

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      expect(screen.getByRole('button', { name: "I'm in · ST" })).toHaveFocus()
    })

    it('confirms with Enter from the focused button', async () => {
      const user = userEvent.setup()
      const onConfirm = vi.fn()
      render(<Harness onConfirm={onConfirm} />)

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      await user.keyboard('{Enter}')
      expect(onConfirm).toHaveBeenCalledWith('ST', undefined)
    })

    it('closes on Escape and returns focus to the trigger', async () => {
      const user = userEvent.setup()
      render(<Harness onConfirm={vi.fn()} />)
      const trigger = screen.getByRole('button', { name: 'Open modal' })

      await user.click(trigger)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(trigger).toHaveFocus())
    })

    it('keeps focus inside the dialog while tabbing', async () => {
      const user = userEvent.setup()
      render(<Harness onConfirm={vi.fn()} />)

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      const dialog = screen.getByRole('dialog')
      for (let i = 0; i < 6; i++) {
        await user.tab()
        expect(dialog).toContainElement(document.activeElement as HTMLElement)
      }
    })

    it('ignores Escape while a request is in flight', async () => {
      const user = userEvent.setup()
      render(<Harness onConfirm={vi.fn()} loading />)

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      await user.keyboard('{Escape}')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('shows the RSVP error inside the dialog as an alert', async () => {
      const user = userEvent.setup()
      render(<Harness onConfirm={vi.fn()} error="RSVP is closed" />)

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      expect(screen.getByRole('dialog')).toContainElement(
        screen.getByRole('alert')
      )
      expect(screen.getByRole('alert')).toHaveTextContent('RSVP is closed')
    })

    it('notes how many goalkeepers are in when GK is chosen', async () => {
      const user = userEvent.setup()
      render(
        <Harness onConfirm={vi.fn()} defaultPosition="GK" goalkeeperCount={2} />
      )

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      expect(
        screen.getByText('2 goalkeepers are already in for this match.')
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: "I'm in · GK" })).toBeEnabled()
    })

    it('disables confirm until a position is chosen', async () => {
      const user = userEvent.setup()
      render(<Harness onConfirm={vi.fn()} defaultPosition={null} />)

      await user.click(screen.getByRole('button', { name: 'Open modal' }))
      expect(screen.getByRole('button', { name: "I'm in" })).toBeDisabled()
    })

    it('returns focus to returnFocusTo when the opener is gone (profile handoff)', async () => {
      const user = userEvent.setup()
      function HandoffHarness() {
        const [open, setOpen] = useState(false)
        const [profileOpen, setProfileOpen] = useState(true)
        const rsvpRef = useRef<HTMLButtonElement>(null)
        return (
          <>
            <button ref={rsvpRef} type="button">
              RSVP button
            </button>
            {profileOpen && (
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false)
                  setOpen(true)
                }}
              >
                Save profile
              </button>
            )}
            <RSVPPositionModal
              open={open}
              onOpenChange={setOpen}
              defaultPosition="ST"
              onConfirm={vi.fn()}
              returnFocusTo={rsvpRef}
            />
          </>
        )
      }
      render(<HandoffHarness />)

      await user.click(screen.getByRole('button', { name: 'Save profile' }))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      await user.keyboard('{Escape}')
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'RSVP button' })
        ).toHaveFocus()
      )
    })
  })
})
