/**
 * Service layer for database access.
 *
 * Pages and components consume these services instead of
 * talking directly to Supabase.
 */

export * from './auth';
export * from './books';
export * from './members';
export * from './loans';
export * from './labManuals';
export * from './reports';
export * from './reservations';
export * from './auditLogs';
export * from './fines';
export * from './notifications';