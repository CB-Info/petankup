import { describe, expect, it } from 'vitest'
import type { InvitationErrorCode } from '../../app/types'
import { invitationErrorMessage, parseInvitationErrorCode } from '../../app/utils/invitation-errors'

describe('parseInvitationErrorCode', () => {
  it.each(['not_authenticated', 'invitation_not_found'])('recognizes "%s"', (code) => {
    expect(parseInvitationErrorCode(` ${code}\n`)).toBe(code)
  })

  it.each(['', 'error: invitation_not_found', undefined, null])('maps %j to unknown', (message) => {
    expect(parseInvitationErrorCode(message)).toBe('unknown')
  })
})

describe('invitationErrorMessage', () => {
  it('never shows a raw code', () => {
    const codes: InvitationErrorCode[] = ['not_authenticated', 'invitation_not_found', 'unknown']
    for (const code of codes) {
      expect(invitationErrorMessage(code)).not.toContain('_')
    }
  })
})
