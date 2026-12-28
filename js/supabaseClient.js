import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const configurado = /^https:\/\/.+/.test(SUPABASE_URL) && SUPABASE_ANON_KEY !== 'TU_SUPABASE_ANON_KEY';
export const supabase = configurado ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

export function exigirConfiguracion() {
  if (!supabase) throw new Error('Configura la URL y la clave pública de Supabase en js/config.js.');
  return supabase;
}
