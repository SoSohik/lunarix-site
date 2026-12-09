import { MOCK_MODE, SUPABASE_ANON_KEY, SUPABASE_URL } from '../config'
import { createMockBackend } from './mock'
import { createSupabaseBackend } from './supabase'
import type { Backend } from './types'

const siteUrl = typeof window !== 'undefined' ? window.location.origin + import.meta.env.BASE_URL : ''

export const backend: Backend = MOCK_MODE
  ? createMockBackend()
  : createSupabaseBackend(SUPABASE_URL, SUPABASE_ANON_KEY, siteUrl)
