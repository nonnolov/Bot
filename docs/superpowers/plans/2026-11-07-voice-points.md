# Voice points implementation plan

**Goal:** Track observed voice time and points per member and guild, with an administrator-controlled hourly rate.

**Architecture:** A serialized in-memory tracker observes voice state and checkpoints exact integer credit increments atomically; PostgreSQL persists balances and rates. A fresh process starts new observed sessions, never crediting offline time. Extend versioned backups without invalidating earlier backups.

**Tech Stack:** TypeScript, discord.js, PostgreSQL, PGlite, Node.js.

**Spec:** `docs/superpowers/specs/2026-11-07-voice-points.md`

1. Test and implement exact point arithmetic, idempotent persistence and per-guild rate changes.
2. Test and implement observed session transitions, checkpointing, disconnect handling and prospective rate changes.
3. Test and implement Discord commands, approved embed and voice-state wiring.
4. Test and implement administrator-granted per-guild bot configuration roles without changing Discord permissions.
5. Extend versioned backup/restore and prove old backups still restore without losing existing data.
6. Run the full test suite, review the result, and push only after verification.
