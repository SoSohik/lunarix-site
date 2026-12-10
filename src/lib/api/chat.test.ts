import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { chatMessages, createMockChat, createSupabaseChat, validChatText } from './chat'
import { chatCopy } from '../../i18n/chat'
const row = { id: '9', author: '<b>name</b>', body: '<img src=x onerror=alert(1)>', created_at: '2026-12-10T00:00:00Z' }
describe('chat contract', () => {
 it('bounds Unicode text and rejects controls/empty content', () => {
   expect(validChatText('😀'.repeat(500))).toBe(true)
   expect(validChatText('a'.repeat(501))).toBe(false)
   expect(validChatText('  \n ')).toBe(false)
   expect(validChatText('a' + String.fromCharCode(1))).toBe(false)
 })
 it('projects only public fields, deduplicates and sorts bigint IDs', () => {
   expect(chatMessages([{ ...row, user_id: 'private', nonce: 'private' }, { ...row, id: '10' }, row])).toEqual([row, { ...row, id: '10' }])
   expect(() => chatMessages(Array(101).fill(row))).toThrow()
   expect(() => chatMessages([{ ...row, body: 1 }])).toThrow()
   expect(() => chatMessages([{ ...row, id: 'not-an-id' }])).toThrow()
 })
 it('uses only the authenticated RPC; never author, UID or legacy rows', async () => {
   const rpc = vi.fn().mockResolvedValue({ data: { message: row }, error: null })
   const api = createSupabaseChat({ rpc } as unknown as SupabaseClient)
   expect(await api.chatSend(' hello ', 'nonce')).toEqual(row)
   expect(rpc).toHaveBeenCalledExactlyOnceWith('site_chat', { p_action: 'send', p_body: 'hello', p_nonce: 'nonce' })
 })
 it('fails closed on absent backend, auth failure and malformed history', async () => {
   const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202' } })
   const api = createSupabaseChat({ rpc } as unknown as SupabaseClient)
   await expect(api.chatHistory()).rejects.toThrow('backend_pending')
   rpc.mockResolvedValue({ data: { error: 'second_factor_required' }, error: null })
   await expect(api.chatHistory()).rejects.toThrow('second_factor_required')
   rpc.mockResolvedValue({ data: { messages: [null] }, error: null })
   await expect(api.chatHistory()).rejects.toThrow('generic')
 })
 it('demo is authenticated, isolated and idempotent across uncertain retries', async () => {
   let user: { id: string; username: string } | null = null
   const api = createMockChat(() => user)
   await expect(api.chatHistory()).rejects.toThrow('not_authenticated')
   user = { id: 'a', username: 'Alice' }
   const sent = await api.chatSend(row.body, 'nonce')
   expect(await api.chatSend(row.body, 'nonce')).toEqual(sent)
   await expect(api.chatSend('changed', 'nonce')).rejects.toThrow('nonce_conflict')
   await expect(api.chatSend('fast', 'nonce2')).rejects.toThrow('rate_limited')
   user = { id: 'b', username: 'Bob' }
   expect((await api.chatSend('Bob', 'nonce')).author).toBe('Bob')
   expect(await createMockChat(() => user).chatHistory()).toEqual([])
 })
 it('keeps all three locales complete', () => {
   expect(Object.keys(chatCopy.ua).sort()).toEqual(Object.keys(chatCopy.en).sort())
   expect(Object.keys(chatCopy.ru).sort()).toEqual(Object.keys(chatCopy.en).sort())
 })
})
