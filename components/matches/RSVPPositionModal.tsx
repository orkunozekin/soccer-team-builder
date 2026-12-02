'use client'

import { type RefObject, useEffect, useRef, useState } from 'react'
import { PositionSelector } from '@/components/profile/PositionSelector'
import {
  type SkillAnswersDraft,
  SkillQuestionnaire,
  isSkillQuestionnaireComplete,
} from '@/components/skill/SkillQuestionnaire'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { isGoalkeeper } from '@/lib/utils/teamGenerator'
import type { SkillAnswers } from '@/types/skill'

interface RSVPPositionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultPosition: string | null
  /**
   * `skillAnswers` is set when the skill step was shown (always complete).
   * Resolve `false` to keep the modal open (e.g. the RSVP failed).
   */
  onConfirm: (
    position: string | null,
    skillAnswers?: SkillAnswers
  ) => void | boolean | Promise<void | boolean>
  loading?: boolean
  /** Team occupancy counts when the user is already on a team */
  occupancy?: Record<string, number>
  /** Confirmed goalkeepers for the whole match (informational only). */
  goalkeeperCount?: number
  /** Shown inside the modal, e.g. when the RSVP request failed. */
  error?: string | null
  /**
   * Skill questionnaire step after position:
   * - `'none'`: no step (already answered, or the feature is off)
   * - `'checking'`: still finding out whether the player has answered
   * - `'required'`: the player must answer before the RSVP is sent
   */
  skillStep?: SkillStepMode
  /** Shown on the skill step, e.g. when saving the answers failed. */
  skillError?: string | null
  /**
   * Where focus goes when the modal closes. Needed when the element that
   * opened it is gone by then (e.g. the profile modal's Save button).
   */
  returnFocusTo?: RefObject<HTMLElement | null>
}

export type SkillStepMode = 'none' | 'checking' | 'required'

type Step = 'position' | 'skill'

/** Confirm label that names the choice, e.g. "I'm in · MID". */
export function confirmLabel(position: string | null): string {
  return position ? `I'm in · ${position}` : "I'm in"
}

function ModalError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-md bg-danger-wash/20 p-3 text-sm text-danger"
    >
      {message}
    </div>
  )
}

export function RSVPPositionModal({
  open,
  onOpenChange,
  defaultPosition,
  onConfirm,
  loading = false,
  occupancy,
  goalkeeperCount = 0,
  error = null,
  skillStep = 'none',
  skillError = null,
  returnFocusTo,
}: RSVPPositionModalProps) {
  const [position, setPosition] = useState<string | null>(defaultPosition)
  const [step, setStep] = useState<Step>('position')
  const [skillAnswers, setSkillAnswers] = useState<SkillAnswersDraft>({})
  const contentRef = useRef<HTMLDivElement>(null)
  const primaryActionRef = useRef<HTMLButtonElement>(null)
  // Opened programmatically (no DialogTrigger), so Radix has nowhere to send
  // focus on close. Remember what had focus and restore it ourselves.
  const returnFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0
  }, [step])
  useEffect(() => {
    if (open) {
      setPosition(defaultPosition)
      setStep('position')
      setSkillAnswers({})
    }
  }, [open, defaultPosition])

  const handleConfirm = async (answers?: SkillAnswers) => {
    const result = await onConfirm(position, answers)
    if (result === false) return
    onOpenChange(false)
  }

  // Keep the modal open while a request is in flight (Escape, overlay, X).
  const handleOpenChange = (next: boolean) => {
    if (!next && loading) return
    onOpenChange(next)
  }

  const onSkillStep = step === 'skill'
  const skillComplete = isSkillQuestionnaireComplete(skillAnswers)
  const showGkNote = isGoalkeeper(position) && goalkeeperCount > 0

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        ref={contentRef}
        className="max-h-[calc(100dvh-2rem)] max-w-[min(calc(100vw-2rem),28rem)] overflow-y-auto overscroll-contain rounded-xl shadow-xl"
        // Land on the primary action: the profile position is preselected,
        // so Enter (or one tap) confirms.
        onOpenAutoFocus={e => {
          e.preventDefault()
          returnFocusRef.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null
          primaryActionRef.current?.focus()
        }}
        onCloseAutoFocus={e => {
          const opener = returnFocusRef.current
          const target =
            returnFocusTo?.current ??
            (opener && opener !== document.body ? opener : null)
          if (target?.isConnected) {
            e.preventDefault()
            target.focus()
          }
        }}
      >
        <div className="pr-8">
          <DialogTitle className="text-foreground">
            {onSkillStep ? 'Your game' : 'Select your position'}
          </DialogTitle>
          <DialogDescription className="mt-1">
            {onSkillStep
              ? 'Answer once to RSVP. It helps admins build even teams, and only club admins see your answers.'
              : 'Choose the position you want to play for this match.'}
          </DialogDescription>
        </div>
        {onSkillStep && skillError && <ModalError message={skillError} />}
        {onSkillStep ? (
          <SkillQuestionnaire
            value={skillAnswers}
            onChange={setSkillAnswers}
            disabled={loading}
          />
        ) : (
          <div className="space-y-2">
            <PositionSelector
              value={position}
              onValueChange={setPosition}
              disabled={loading}
              occupancy={
                occupancy && Object.keys(occupancy).length > 0
                  ? occupancy
                  : undefined
              }
            />
            {showGkNote && (
              <p className="text-xs text-muted-foreground">
                {goalkeeperCount === 1
                  ? '1 goalkeeper is already in for this match.'
                  : `${goalkeeperCount} goalkeepers are already in for this match.`}
              </p>
            )}
          </div>
        )}
        {error && <ModalError message={error} />}
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          {onSkillStep ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="mr-auto"
                onClick={() => setStep('position')}
                disabled={loading}
              >
                Back
              </Button>
              <Button
                ref={primaryActionRef}
                type="button"
                onClick={() =>
                  isSkillQuestionnaireComplete(skillAnswers) &&
                  handleConfirm(skillAnswers)
                }
                loading={loading}
                disabled={!skillComplete}
              >
                {confirmLabel(position)}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              {skillStep !== 'none' ? (
                <Button
                  ref={primaryActionRef}
                  type="button"
                  onClick={() => setStep('skill')}
                  aria-busy={skillStep === 'checking' || undefined}
                  disabled={loading || skillStep === 'checking' || !position}
                >
                  Next
                </Button>
              ) : (
                <Button
                  ref={primaryActionRef}
                  type="button"
                  onClick={() => handleConfirm()}
                  loading={loading}
                  disabled={!position}
                >
                  {confirmLabel(position)}
                </Button>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
