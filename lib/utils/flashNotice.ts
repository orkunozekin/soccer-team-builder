const KEY = 'soccerville:flash-notice'

/**
 * One-shot message carried across a client redirect (e.g. "That match is no
 * longer available" after leaving a deleted match). Storage can be blocked,
 * so both calls fail quietly.
 */
export function setFlashNotice(message: string): void {
  try {
    window.sessionStorage.setItem(KEY, message)
  } catch {
    // Storage unavailable: the redirect still happens, without the message.
  }
}

export function consumeFlashNotice(): string | null {
  try {
    const message = window.sessionStorage.getItem(KEY)
    if (message) window.sessionStorage.removeItem(KEY)
    return message || null
  } catch {
    return null
  }
}
