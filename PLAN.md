# BookNest e-library demo — plan

## Goal
Front-end demo of an e-library where users find a book by **book title, chapter title, section heading, or anything in the story text**, styled after the BookNest reference picture. Everything clickable must work so the user can test it.

## Decisions
- Pure static front end (no build step, no backend). Open `index.html` directly or serve with `python -m http.server 8765`.
- Books: *Transform Your Habits* (James Clear, from `habits-v2.pdf`, real page numbers) + 8 public-domain books from Project Gutenberg (`sources/gutenberg/`), ~300-word virtual pages.
- `tools/build_library.py` → `library-data.js` (`window.LIBRARY`). Re-run after adding a book.
- Search = keyword search in the browser (inverted index, light stemming, related-word map, phrase boost). Not AI/semantic.
- User activity (favorites, reading/listening progress, saved passages, comments, notifications, settings) lives in `localStorage`, seeded with sample activity; Settings → "Reset demo data".
- "Listen" uses the browser's built-in text-to-speech (Web Speech API).

## Files
- `index.html` markup · `styles.css` · `app.js` · `library-data.js` (generated)

## Status
- 2026-12-09: v1 single-book search demo done.
- 2026-12-09: v2 done: 9 books (140 chapters, ~6,600 passages), all views/buttons working, tested in browser (desktop + mobile), no console errors.
- Ideas next: meaning-based (AI) search via a small backend; real audiobooks; user accounts.
