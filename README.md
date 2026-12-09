# BookNest — e-library search demo

A front-end demo of an e-library where you can find a book by **book title, chapter title, section heading, or anything that happens in the story**.

## Try it
```
git clone https://github.com/cheamenglyzz-spec/AI-Library.git
cd AI-Library
python -m http.server 8765
```
Then open http://localhost:8765 in Chrome or Edge.
No Python? Just double-click `index.html`. (No git? Use the green **Code → Download ZIP** button, unzip, and do the same.)

## What to test
- Search box + filters (search in: everything / book titles / chapter titles / section headings / story text; category; years)
- Example searches: `rabbit hole`, `the fox and the grapes`, `know the enemy`, `never miss twice`, `natural selection`
- Click any result to open the reader at that passage. In the reader, hover a paragraph to ★ save it, 💬 comment, or ▶ listen (browser text-to-speech).
- Sidebar: Home, Discover, Categories, My Books, Favorites, Settings. Top bar: category tabs, 🔔 notifications, ☾ dark mode, profile menu.
- Your activity is stored in your own browser only. *Settings → Reset demo data* restores the sample data.

## Books
- *Transform Your Habits* by James Clear — free guide (`habits-v2.pdf`)
- 8 public-domain books from [Project Gutenberg](https://www.gutenberg.org/) (`sources/gutenberg/`): Alice's Adventures in Wonderland, The Adventures of Sherlock Holmes, The Art of War, The Prince, Meditations, On the Origin of Species, Aesop's Fables, Autobiography of Benjamin Franklin

## Files
| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | the app (plain HTML/CSS/JS, no build step) |
| `library-data.js` | all books split into chapters, sections and passages (generated) |
| `tools/build_library.py` | rebuilds `library-data.js` (`pip install pymupdf`, then `python tools/build_library.py`) |
| `PLAN.md` | project notes |

Search is keyword search in the browser (with light word stemming and related words), not AI search.
