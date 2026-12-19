-- Migration: audit_logs_user_id_nullable
-- Timestamp: 2026-12-19 12:00:00 UTC

-- Make user_id nullable in audit_logs table
ALTER TABLE audit_logs
ALTER COLUMN user_id DROP NOT NULL;

-- Change ON DELETE CASCADE to ON DELETE SET NULL for foreign key constraint
ALTER TABLE audit_logs
DROP CONSTRAINT audit_logs_user_id_fkey;

ALTER TABLE audit_logs
ADD CONSTRAINT audit_logs_user_id_fkey 
FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE SET NULL;