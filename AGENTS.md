# TuneLoop Project Rules (`AGENTS.md`)

## Workspace & Multi-PC Architecture

- **Active Development & Build Directory**: Always develop, install packages, run tests, build, and use Git inside **`C:\Projects\tuneloop`** (outside Dropbox).
- **Dropbox Handover Archive**: `Dropbox\資料分類\Project\音樂 - 簡易樂器練習工具` is strictly a **clean handover archive** containing ONLY core source files and the compiled runnable `dist/` output (~60 files total).
  - **NEVER** run `npm install`, `git init`, or create `node_modules/` or `.git/` inside the Dropbox folder.
- **Cross-PC Synchronization**:
  - Sync code between Desktop and Laptop via **GitHub** (`https://github.com/Kazamirougaku/tuneloop`).
  - Before starting work on any machine, run `git pull` (and `npm install` if `package-lock.json` changed).
  - After finishing edits, activate the `publish-and-backup` skill (`.agents/skills/publish-and-backup/SKILL.md`) to test, build, push to GitHub, and refresh the clean Dropbox handover archive.

## Project Conventions

- **Stack**: Vite + React + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa` (Offline-First PWA).
- **PowerShell on Windows**: Prefer `npm.cmd` / `npx.cmd` when PowerShell script execution policy restricts `.ps1` shims.
- **Verification**: Always run `npm test` and `npm run build` before committing and pushing to `main`.
- **GitHub Pages Deployment**: Pushing to `main` triggers `.github/workflows/deploy.yml`, which builds with `VITE_BASE_PATH=/tuneloop/` and deploys to `https://kazamirougaku.github.io/tuneloop/`.
- **Core UX Invariants**:
  - Tab 1 (`練習播放`) must remain compact / zero-scroll on standard mobile viewports (`390x844`).
  - When AB Loop is enabled and cursor mode is `OFF`, pressing outside `[A, B]` must not move the playhead.
  - All offline assets (including `public/worklets/soundtouch-processor.js` and `public/wasm/libflac.min.wasm.*`) must remain precached via Workbox.
