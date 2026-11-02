# Render + Supabase Implementation Plan

**Goal:** Run one Discord bot on Render with durable Supabase PostgreSQL and migrate existing SQLite data without losing history.
**Architecture:** Async database adapter, transactional migration, session-bound PostgreSQL advisory lock and read-only health endpoint. Existing SQLite remains local migration source.
**Tech stack:** TypeScript, Node.js, pg, PostgreSQL, node:sqlite.
**Spec:** docs/superpowers/specs/2026-11-02-render-supabase-design.md

- Implement PostgreSQL schema and async storage, exercising role permissions, config, punishments, bans, and audit outbox against a real PostgreSQL-compatible test database.
- Convert every caller to await storage; use an exclusive session lock and stop the process on loss, never fall back to SQLite on connection error.
- Add read-only HTTP health endpoint that reflects database and Discord readiness; verify status and failure paths.
- Build an offline SQLite snapshot and transactional import with checks for nonempty target, full table counts and IDs, safe sequence advancement, and no mutation of source.
- Document setup, secure variables, one-instance cutover, service sleep and database persistence limitations; run tests and build, and report live verification blockers.
