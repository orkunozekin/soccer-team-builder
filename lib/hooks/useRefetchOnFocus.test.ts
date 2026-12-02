import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatUpdatedLabel, useRefetchOnFocus } from './useRefetchOnFocus'

describe('formatUpdatedLabel', () => {
  const base = new Date(2026, 11, 2, 15, 40).getTime()

  it('reads "just now" for the first minute', () => {
    expect(formatUpdatedLabel(base, base + 59_000)).toBe('Updated just now')
  })

  it('counts minutes up to an hour', () => {
    expect(formatUpdatedLabel(base, base + 5 * 60_000)).toBe(
      'Updated 5 min ago'
    )
  })

  it('switches to the clock time after an hour', () => {
    expect(formatUpdatedLabel(base, base + 61 * 60_000)).toMatch(
      /^Updated 3:40\s?PM$/
    )
  })
})

describe('useRefetchOnFocus', () => {
  afterEach(() => vi.useRealTimers())

  it('refetches on focus at most once per interval', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 2, 12, 0))
    const onRefetch = vi.fn()
    renderHook(() =>
      useRefetchOnFocus(onRefetch, {
        enabled: true,
        lastUpdatedAt: Date.now() - 60_000,
      })
    )

    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(onRefetch).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(31_000)
    window.dispatchEvent(new Event('focus'))
    expect(onRefetch).toHaveBeenCalledTimes(2)
  })

  it('skips when data was just loaded or when disabled', () => {
    const onRefetch = vi.fn()
    const { rerender } = renderHook(
      ({ enabled }) =>
        useRefetchOnFocus(onRefetch, { enabled, lastUpdatedAt: Date.now() }),
      { initialProps: { enabled: true } }
    )
    window.dispatchEvent(new Event('focus'))
    expect(onRefetch).not.toHaveBeenCalled()

    rerender({ enabled: false })
    window.dispatchEvent(new Event('focus'))
    expect(onRefetch).not.toHaveBeenCalled()
  })
})
