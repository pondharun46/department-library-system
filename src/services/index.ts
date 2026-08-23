/**
 * Service layer for database access.
 *
 * Phase 1 only wires up the Supabase client (see @/lib/supabase).
 * Concrete service modules (books, members, loans, fines, reservations)
 * will be added in subsequent phases as each module is implemented.
 *
 * Each service should follow this pattern:
 *
 *   import { supabase } from '@/lib/supabase';
 *
 *   export async function getBooks() {
 *     const { data, error } = await supabase.from('books').select('*');
 *     if (error) throw error;
 *     return data;
 *   }
 *
 * Services are the single place that talks to Supabase — pages and
 * components consume them, never the client directly.
 */

export {};
