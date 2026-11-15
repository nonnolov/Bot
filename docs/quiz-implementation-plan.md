# Quiz implementation plan
Approved scope: docs/quiz-requirements.md and existing 80-question seed bank.
1. Implement durable quiz store with guild isolation, daily 10-question limit, persistent nonrepeating cycles, atomic answer scoring, weekly rankings, configurable rewards, settlement ledger and safe retry states. Register schema and backup support.
2. Implement Discord integration and admin commands, private answer handlers, leaderboards and selected banner, question CRUD, reward administration.
3. Implement scheduled weekly settlement and role management with durable ownership, idempotent point payments, recoverable Discord failures; test and review all components.
4. Run build/full tests, inspect diffs, commit and push main. Do not start another bot against production credentials in this workspace.
