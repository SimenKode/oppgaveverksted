# AGENTS.md

Rules for anyone (human or agent) working in this repository. They are the
owner's decisions; do not relax them without asking him.

## What this is

A desktop program for Windows 11 where lecturers produce tasks and quizzes
for WISEflow (Learnosity item JSON) and Canvas (QTI 1.2 zip), plus Word
documents for external review. Copilot is the only AI. On Windows the program drives the
lecturer's own Copilot app through UI Automation
(`resources/copilot-auto.ps1`, run by `src/main/copilotAuto.ts`); the manual
copy-and-paste flow stays as a fallback.

The users are lecturers, not developers. Everything they meet must be
understandable without training: plain Norwegian, the same word for the
same thing everywhere (see `TYPE_LABELS` in `src/shared/model.ts`).

The project lives in its own folder with its own git repository. Do not
read, change or describe anything outside this folder here.

## Hard rules

- **All AI goes through Copilot.** The program must never call an AI API or
  send content to any AI service itself. It may only drive the Copilot app
  the lecturer is signed in to, visibly and with a way to cancel. The only
  network access of its own is reading the web pages the lecturer adds as
  sources, and, with the USN setup switched on, searching USN's public
  course plan list when the lecturer searches for a course
  (`src/main/usn.ts`).
- Never use `…` or `...` in button or menu labels, and never let text be cut
  off: long values go in growing fields (`GrowText`), and buttons wrap.
- **No administrator rights at runtime.** Write only to the user's own
  folders (`app.getPath('userData')`, files the lecturer picks). The
  installer is per-user (NSIS `perMachine: false`). No services, no HKLM
  registry, no elevation.
- **No real exam material in git.** Exports from WISEflow or Canvas, the
  owner's tasks, syllabus files and the author manual stay out of the
  repository (`eksempler/` and `private/` are git-ignored). Test fixtures
  are synthetic.
- The scoring rules come from the owner's WISEflow author manual and live
  in `src/shared/scoring.ts`. The answer key goes to WISEflow's author
  comment (`instructor_stimulus`), never to the field candidates see after
  the exam (`stimulus_review`).

## Language

- User interface and owner-facing documents (`README.md`, `docs/`): Norwegian
  bokmål.
- Code, identifiers, comments, commit messages and this file: English.
- Talk to the owner in Norwegian bokmål.

## Licences

- The program is GPL-3.0-or-later (`LICENSE`).
- Only free, open-source dependencies. Record every dependency (name,
  licence, why) in `docs/stakk.md` before adding it to `package.json`.
- Libraries bundled into the window by Vite are `devDependencies`; only
  libraries the main process loads at runtime are `dependencies` (they ship
  in `node_modules` inside the app).

## Code map

- `src/shared/` – pure TypeScript, tested with Vitest:
  `model.ts` (data model), `scoring.ts`, `lint.ts` (local checks),
  `formats/` (WISEflow, QTI, DOCX), `ai/` (prompts, reply parsing, review).
- `src/main/` – Electron main process: files, dialogs, clipboard, reading
  sources (`extract.ts`, `fetch.ts`).
- `src/preload/` – the `window.api` bridge (contract in `src/shared/api.ts`).
- `src/renderer/` – React UI. `devApi.ts` is a stand-in bridge for
  `npm run dev:web` only.

## Before committing

`npm run typecheck` and `npm test` must pass. Formats that are not yet
confirmed against a real WISEflow or Canvas import are listed in
`docs/formater.md`; update that list when the owner confirms one.
