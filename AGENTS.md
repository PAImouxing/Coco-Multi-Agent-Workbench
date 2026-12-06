# Coco Repo Rules (Windows-Only Fork of Orca)

## Isolation & Scope

- All edits, builds, and dev runs stay strictly inside `D:\软件\coco`.
- Never touch installed Orca (`*\Programs\orca`, `%APPDATA%\Orca`, or Orca processes).
- Dev launch MUST pass `--user-data-dir="D:\软件\coco\.coco-dev-profile"`.
- Target platform is **Windows only** (do not add macOS/Linux packaging work).

## Checks & Concurrency

- **Gate**: Run `pnpm check:changed` once when done editing (covers format, lint, typecheck, affected tests, and ratchets). Never use `--no-verify`.
- **While iterating**: Run targeted commands only — `pnpm test <file.test.ts> --maxWorkers=1`, `pnpm tc:node|tc:web|tc:cli`, `pnpm exec oxlint <files>`, `pnpm exec oxfmt --write <files>`. Do not stack concurrent heavy builds/typechecks.
- Run checks in foreground; filter long failure logs instead of dumping full output.

## Tests Policy

- Prove UI/app changes by running them (background CDP screenshot + visual inspection).
- Commit unit tests only for high-value invariants (parsers/codecs, security boundaries, persistence/migrations, concurrency/state machines, Windows paths). Avoid brittle UI/copy/mock-call tests.

## Design System

- Follow [`docs/STYLEGUIDE.md`](./docs/STYLEGUIDE.md) and `oxlint-design-system.json`.
- Use tokens from `src/renderer/src/assets/main.css` and shadcn primitives in `src/renderer/src/components/ui/` (no raw hex/rgb colors, no restyling shadcn primitives).

## Electron UI Validation

- Always launch hidden/background with `ORCA_BACKGROUND_LAUNCH=1`.
- Never steal focus (`show()`, `bringToFront()`, `app.focus()`). Use Playwright CDP screenshots and inspect with `read_file`.

## Code Style

- Extend/reuse existing modules before writing parallel implementations.
- Keep comments concise (1 line explaining _why_, only when non-obvious).
- Name files after concrete domain concepts; avoid vague `helpers`, `utils`, `common`, `misc`.
