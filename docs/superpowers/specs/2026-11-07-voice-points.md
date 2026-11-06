# Voice points

Add `/แต้ม` and an administrator-only rate command to the existing bot. Count human members in any voice or stage channel, including alone, muted, deafened and AFK. Default rate is 0.5 points/hour; rate changes apply prospectively per guild. Display the user's current channel and session duration, counted total, point balance and reserved token balance in the approved embed style. Gacha and exchange are deferred.

Persist exact fractional points and counted milliseconds by guild and user in PostgreSQL. Count while presence is observed and stop when a gateway disconnect is detected. On restart begin new sessions instead of crediting the offline period. Checkpoint periodically and on voice changes; an abrupt stop, delayed identity lookup, long process pause or disconnect detected late can cause a short discrepancy. Persist changes atomically and avoid duplicate credits when an operation is retried.

Add per-guild bot administrator roles that can use bot configuration commands, including the point rate. Only Discord Administrators may add or remove these roles. Delegating bot settings does not grant Discord permissions; moderation actions still require their existing Discord permissions and staff authorization. Existing uncertain-operation review commands remain Discord-Administrator-only.

Keep the existing one-month moderation-history retention independent of points. Extend backups to include points and rates while retaining the ability to restore existing version-1 backups. New tables must be private with row-level security. Validate concurrency, rate changes, bot exclusion, restarts, and backup restoration in tests; do not access or mutate the real database during tests.
