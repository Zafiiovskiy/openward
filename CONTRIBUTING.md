# Contributing

Thanks for helping. A few rules keep OpenWard safe to run in a hospital.

1. **No real patient data, ever.** Seeds, tests, screenshots and issues use invented names only.
2. **Run `npm run check` before opening a pull request.** Types, lint and tests must pass. `npm run lint:fix` formats the code.
3. **Writes go through `server/services/`.** API routes and MCP tools stay thin and call the same services.
4. **Migrations only add.** Never edit a migration that has shipped; write the next one.
5. **The journal is append-only.** Write-offs and stock movements are never edited or deleted; mistakes get a correction entry. The database enforces this.
6. **Reuse the `app/components/ui/` components** (table, dialog, button, segmented control, search) instead of building one-off versions.
7. **Interface text is Ukrainian**, sentence case, plain verbs. Code, comments and docs are English.

Design decisions are in `docs/DESIGN.md`; the visual language is in `design-system/project/README.md`.
