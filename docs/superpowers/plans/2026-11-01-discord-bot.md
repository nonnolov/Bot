# Discord moderation implementation plan

Goal: Implement the approved moderation bot design using TypeScript, discord.js, and SQLite.
Spec: docs/superpowers/specs/2026-11-01-discord-moderation-design.md

1. Add persistence for guild configuration, punishment records, active roles and expiry; test restart, multiple overlapping records, and guild isolation.
2. Add editable embed templates with bounded interpolation and test rendering.
3. Implement slash commands, permission checks, rejoin and expiry processing with failure reporting and safe mention handling.
4. Document setup and validate tests and build; a live Discord test requires available credentials, intents and server permissions.
