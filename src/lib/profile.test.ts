import { describe, expect, it } from 'vitest'
import { avatarFileError, banUntil, validEmail, centerSquare, cleanBio, cleanDisplayName, localNameCheck, shownName, validUsername } from './profile'

describe('profile rules', () => {
  it('username matches the signup/DB rule', () => {
    expect(validUsername('Steve_99')).toBe(true)
    expect(validUsername('ab')).toBe(false)
    expect(validUsername('a'.repeat(17))).toBe(false)
    expect(validUsername('Стів')).toBe(false)
    expect(validUsername('no space')).toBe(false)
  })
  it('local check: same name, invalid, else ask the server', () => {
    expect(localNameCheck('Steve', 'Steve')).toBe('same')
    expect(localNameCheck('x', 'Steve')).toBe('invalid')
    expect(localNameCheck('steve', 'Steve')).toBeNull()
    expect(localNameCheck('Fresh', null)).toBeNull()
  })
  it('display name: trimmed, empty = null, max 32 chars (Cyrillic counts as one)', () => {
    expect(cleanDisplayName('  Зоряний ')).toBe('Зоряний')
    expect(cleanDisplayName('   ')).toBeNull()
    expect(cleanDisplayName('я'.repeat(32))).toHaveLength(32)
    expect(() => cleanDisplayName('я'.repeat(33))).toThrow()
    expect(() => cleanDisplayName('a\u0007b')).toThrow()
  })
  it('bio keeps newlines, drops control chars, max 280', () => {
    expect(cleanBio('PvP\r\nlover\t!')).toBe('PvP\nlover!')
    expect(() => cleanBio('a'.repeat(281))).toThrow()
  })
  it('avatar file limits and square crop', () => {
    expect(avatarFileError({ type: 'image/jpeg', size: 1000 })).toBeNull()
    expect(avatarFileError({ type: 'image/svg+xml', size: 10 })).toBe('avatar_type')
    expect(avatarFileError({ type: 'image/png', size: 9 * 1024 * 1024 })).toBe('avatar_size')
    expect(centerSquare(400, 300)).toEqual({ sx: 50, sy: 0, side: 300 })
    expect(centerSquare(300, 401)).toEqual({ sx: 0, sy: 50, side: 300 })
  })
  it('shown name falls back nickname -> username -> email', () => {
    expect(shownName({ display_name: 'Nick', username: 'u' }, 'e')).toBe('Nick')
    expect(shownName({ display_name: null, username: 'u' }, 'e')).toBe('u')
    expect(shownName(null, 'e')).toBe('e')
  })
  it('email shape and ban until-date', () => {
    expect(validEmail('a@b.co')).toBe(true)
    expect(validEmail('a@b')).toBe(false)
    expect(validEmail('a b@c.d')).toBe(false)
    expect(banUntil({ banned_until: null }, 'uk-UA')).toBeNull()
    expect(banUntil({ banned_until: '2026-12-16T00:00:00Z' }, 'en-US')).toMatch(/2026/)
  })
})
