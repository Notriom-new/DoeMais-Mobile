import { createLocalBackend } from './local';
import { createSupabaseBackend, readSupabaseConfig } from './supabase';
import { Backend } from './types';

export * from './types';

let instance: Backend | null = null;

/**
 * Backend em uso: Supabase quando EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY
 * estão definidas (veja .env.example); caso contrário, modo local/offline.
 */
export function getBackend(): Backend {
  if (!instance) {
    const config = readSupabaseConfig();
    instance = config ? createSupabaseBackend(config) : createLocalBackend();
  }
  return instance;
}
