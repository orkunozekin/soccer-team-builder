import { afterEach, describe, expect, it } from 'vitest'
import { consumeFlashNotice, setFlashNotice } from './flashNotice'

describe('flashNotice', () => {
  afterEach(() => window.sessionStorage.clear())

  it('returns the message once', () => {
    setFlashNotice('Gone')
    expect(consumeFlashNotice()).toBe('Gone')
    expect(consumeFlashNotice()).toBeNull()
  })
})
