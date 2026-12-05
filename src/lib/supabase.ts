import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Wired but off. It turns on when both variables are set. Nothing imports it until an idea needs stored data.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;
