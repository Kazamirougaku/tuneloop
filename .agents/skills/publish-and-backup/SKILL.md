---
name: publish-and-backup
description: >-
  Use this skill when starting work on another computer, or when the user asks to
  test, build, publish updates to GitHub, or sync the clean handover archive
  (core source files plus runnable dist output) to Dropbox.
---

# TuneLoop Publish & Dropbox Handover Backup Skill

Follow this runbook to keep `C:\Projects\tuneloop` (active dev workspace), GitHub (`origin/main`), and the Dropbox handover archive cleanly synchronized across Desktop and Laptop.

## Part A — Starting Work on a Machine (Pull Latest)

1. Verify you are operating inside `C:\Projects\tuneloop` (never develop inside Dropbox).
2. Run `git pull origin main`.
3. If `package-lock.json` changed in the pull (or `node_modules/` does not exist yet), run `npm install`.

## Part B — Publishing & Updating the Dropbox Handover Archive

1. **Run unit tests**:
   ```powershell
   npm.cmd test
   ```
   Ensure all Vitest suites pass with zero failures.

2. **Type-check and build portable runnable output (`dist/`)**:
   ```powershell
   npx.cmd tsc -b
   npx.cmd vite build
   ```
   Confirm `dist/` builds cleanly with zero TypeScript or bundler errors.

3. **Commit and push to GitHub** (auto-deploys GitHub Pages at `/tuneloop/`):
   ```powershell
   git status --short
   git add -A
   git commit -m "<concise conventional commit message>"
   git push origin main
   ```

4. **Mirror clean handover snapshot to Dropbox** (core source files + runnable `dist/`, excluding `node_modules`, `.git`, and caches):
   Run [sync-to-dropbox.ps1](./scripts/sync-to-dropbox.ps1):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .agents\skills\publish-and-backup\scripts\sync-to-dropbox.ps1
   ```
   - Optional custom Dropbox path: pass `-DropboxDir "<path>"` if Dropbox is stored outside `$env:USERPROFILE\Dropbox`.

5. **Verify Handover Integrity**:
   Confirm the script reports `0` errors and that the Dropbox destination contains NO `node_modules` and NO `.git` directories.
