-- Adds explicit session revocation support to auth.sessions (Cloud SQL PostgreSQL 15).
-- Used by logout to invalidate active sessions before their not_after expiry.

alter table auth.sessions add column revoked_at timestamptz;
