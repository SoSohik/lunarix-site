const env = import.meta.env

export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? ''
export const SUPABASE_ANON_KEY: string = env.VITE_SUPABASE_ANON_KEY ?? ''

/** Demo mode: no Supabase env (previews) or forced with VITE_MOCK=1. */
export const MOCK_MODE: boolean = env.VITE_MOCK === '1' || !SUPABASE_URL || !SUPABASE_ANON_KEY

export const LAUNCHER_URL: string =
  env.VITE_LAUNCHER_URL ??
  'https://github.com/SoSohik/lunarix-client/releases/latest/download/Lunarix.Launcher.exe'
export const RELEASES_URL = 'https://github.com/SoSohik/lunarix-client/releases/latest'
