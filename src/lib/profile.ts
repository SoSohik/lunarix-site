import type { Profile } from './api/types'

/** Same rule as signup and the DB check: 3-16 of A-Z a-z 0-9 _ (unique ignoring case). */
export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/
export const DISPLAY_MAX = 32
export const BIO_MAX = 280
/** Raw file the user picks; it is cropped to a 256x256 PNG before upload (bucket limit 1 MiB). */
export const AVATAR_PICK_MAX = 8 * 1024 * 1024
export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export const AVATAR_SIZE = 256

export const validUsername = (s: string) => USERNAME_RE.test(s.trim())
/** Same loose shape check as the email_available() RPC; Supabase Auth has the final say. */
export const validEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim())

/** Ban text parts: forever, or the until-date for a temporary ban. */
export function banUntil(b: { banned_until: string | null }, locale: string): string | null {
  return b.banned_until === null ? null : new Date(b.banned_until).toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short' })
}

/** Trimmed nickname, or null when empty (falls back to the username). Throws on bad input. */
export function cleanDisplayName(s: string): string | null {
  const v = s.trim()
  if (!v) return null
  // eslint-disable-next-line no-control-regex
  if ([...v].length > DISPLAY_MAX || /[\u0000-\u001f\u007f]/.test(v)) throw new Error('invalid_display_name')
  return v
}

/** Bio keeps line breaks; other control characters are dropped, CRLF becomes LF. */
export function cleanBio(s: string): string {
  // eslint-disable-next-line no-control-regex
  const v = s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim()
  if ([...v].length > BIO_MAX) throw new Error('invalid_bio')
  return v
}

export type NameCheck = 'same' | 'invalid' | 'checking' | 'free' | 'taken' | 'error'

/** What the username field shows before the server answers. */
export function localNameCheck(input: string, current: string | null): NameCheck | null {
  const v = input.trim()
  if (current !== null && v === current) return 'same'
  if (!validUsername(v)) return 'invalid'
  return null
}

export function avatarFileError(f: { type: string; size: number }): 'avatar_type' | 'avatar_size' | null {
  if (!(AVATAR_TYPES as readonly string[]).includes(f.type)) return 'avatar_type'
  if (f.size > AVATAR_PICK_MAX) return 'avatar_size'
  return null
}

/** Centered square crop of a w x h image. */
export function centerSquare(w: number, h: number): { sx: number; sy: number; side: number } {
  const side = Math.min(w, h)
  return { sx: Math.floor((w - side) / 2), sy: Math.floor((h - side) / 2), side }
}

/** Browser only: crop + resize the picked image to a 256x256 PNG, like the launcher does. */
export async function toAvatarPng(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const { sx, sy, side } = centerSquare(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = AVATAR_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
  bmp.close()
  return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'))
}

export const shownName = (p: Pick<Profile, 'display_name' | 'username'> | null, fallback: string) =>
  p?.display_name || p?.username || fallback
