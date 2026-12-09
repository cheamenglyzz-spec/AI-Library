"""Build library-data.js for the BookNest demo from:
  - habits-v2.pdf                        (Transform Your Habits, real page numbers)
  - sources/gutenberg/pg<ID>.txt         (public-domain books, ~300-word virtual pages)

Run from anywhere:  python tools/build_library.py
Output: library-data.js  ->  window.LIBRARY = [ {book}, ... ]
Each book: id, title, author, year, yearLabel, categories, cover, chapters[ {id,title,page,sections[ {title,page,paras[ {page,text} ]} ]} ]
"""
import json, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "sources" / "gutenberg"
WORDS_PER_PAGE = 300
SMALL = {"a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "by", "at", "as", "but", "with", "from", "into", "is"}


def title_case(s):
    s = re.sub(r"\s+", " ", s).strip().rstrip(".").strip()
    words = s.split(" ") if s.upper() != s else s.lower().split(" ")
    out = []
    for i, w in enumerate(words):
        out.append(w.lower() if (i and w.lower() in SMALL) else w[:1].upper() + w[1:])
    return " ".join(out)


def clean(s):
    s = re.sub(r"\[Illustration[^\]]*\]", "", s)
    s = re.sub(r"\[(?:Footnote|\d+)[^\]]*\]", "", s)
    s = s.replace("_", "")
    return re.sub(r"\s+", " ", s).strip()


def body_lines(gid):
    raw = (SRC / f"pg{gid}.txt").read_text(encoding="utf-8").replace("\r", "")
    start = re.search(r"\*\*\* ?START OF.*\*\*\*", raw).end()
    end = re.search(r"\*\*\* ?END OF", raw).start()
    return raw[start:end].split("\n")


def paragraphs(lines):
    """blank-line separated blocks -> cleaned paragraph strings"""
    out, cur = [], []
    for ln in lines + [""]:
        if ln.strip():
            cur.append(ln.strip())
        elif cur:
            t = clean(" ".join(cur))
            cur = []
            if len(t) >= 25 and not re.fullmatch(r"[\W\d_]+", t):
                out.append(t)
    return out


def chap(line):
    """'CHAPTER IV.' -> 'Chapter IV'"""
    return "Chapter " + line.strip().split()[1].rstrip(".")


def heading_block(lines, i):
    """title lines following index i up to the next blank line (skipping leading blanks)"""
    j = i
    while j < len(lines) and not lines[j].strip():
        j += 1
    parts = []
    while j < len(lines) and lines[j].strip():
        parts.append(lines[j].strip())
        j += 1
    return " ".join(parts), j


def last_occurrences(lines, regex, lo=0, hi=None):
    """indices of lines matching regex; if a heading appears twice (TOC + body) keep the last"""
    hi = len(lines) if hi is None else hi
    seen = {}
    for i in range(lo, hi):
        m = re.match(regex, lines[i])
        if m:
            seen[lines[i].strip()] = i
    return sorted(seen.values())


def idx_of(lines, regex, after=0, last=False):
    hits = [i for i in range(after, len(lines)) if re.match(regex, lines[i])]
    if not hits:
        raise ValueError(regex)
    return hits[-1] if last else hits[0]


# ---------- chapter finders: return list of (title, body_line_list, [(section_title, lines), ...]|None)
def alice(L):
    end = idx_of(L, r"^\s*THE END")
    heads = last_occurrences(L, r"^CHAPTER [IVXL]+\.$", 0, end)
    out = []
    for k, h in enumerate(heads):
        title, b = heading_block(L, h + 1)
        stop = heads[k + 1] if k + 1 < len(heads) else end
        out.append((f"{chap(L[h])}: {title}", L[b:stop], None))
    return out


def sherlock(L):
    heads = last_occurrences(L, r"^[IVX]+\. [A-Z][A-Z’' -]+$")
    out = []
    for k, h in enumerate(heads):
        stop = heads[k + 1] if k + 1 < len(heads) else len(L)
        seg = L[h + 1:stop]
        parts = [i for i, ln in enumerate(seg) if re.match(r"^[IVX]+\.$", ln.strip())]
        secs = []
        if parts:
            for p, pi in enumerate(parts):
                ps = parts[p + 1] if p + 1 < len(parts) else len(seg)
                secs.append((f"Part {seg[pi].strip().rstrip('.')}", seg[pi + 1:ps]))
        out.append((title_case(re.sub(r"^[IVX]+\. ", "", L[h])), seg, secs or None))
    return out


def art_of_war(L):
    heads = last_occurrences(L, r"^Chapter [IVX]+\. .+$")
    out = []
    for k, h in enumerate(heads):
        stop = heads[k + 1] if k + 1 < len(heads) else len(L)
        out.append((title_case(re.sub(r"^Chapter [IVX]+\. ", "", L[h])), L[h + 1:stop], None))
    return out


def prince(L):
    end = idx_of(L, r"^DESCRIPTION OF THE METHODS")
    heads = last_occurrences(L, r"^CHAPTER [IVXL]+\.$", 0, end)
    out = []
    for k, h in enumerate(heads):
        title, b = heading_block(L, h + 1)
        stop = heads[k + 1] if k + 1 < len(heads) else end
        out.append((f"{chap(L[h])}: {title_case(title)}", L[b:stop], None))
    return out


def meditations(L):
    end = idx_of(L, r"^APPENDIX$", last=True)
    heads = last_occurrences(L, r"^THE [A-Z]+ BOOK$", 0, end)
    out = []
    for k, h in enumerate(heads):
        stop = heads[k + 1] if k + 1 < len(heads) else end
        out.append((title_case(L[h]), L[h + 1:stop], None))
    return out


def origin(L):
    end = idx_of(L, r"^(GLOSSARY|INDEX)", after=idx_of(L, r"^CHAPTER XIV\.$", last=True))
    heads = last_occurrences(L, r"^CHAPTER [IVX]+\.$", 0, end)
    out = []
    for k, h in enumerate(heads):
        title, b = heading_block(L, h + 1)
        stop = heads[k + 1] if k + 1 < len(heads) else end
        # first block under the title is the chapter's summary line ("Causes of variability -- ...")
        out.append((f"{chap(L[h])}: {title_case(title)}", L[b:stop], None))
    return out


def aesop(L):
    start = idx_of(L, r"^AESOP’S FABLES$", last=True) + 1
    end = idx_of(L, r"^FOOTNOTES$", after=start)
    fables = []
    for i in range(start, end):
        s = L[i].strip()
        if (s and len(s) < 70 and not L[i - 1].strip() and not L[i - 2].strip()
                and i + 2 < end and not L[i + 1].strip() and not L[i + 2].strip()
                and not s.endswith((".", "”", ":", ",", ";")) and s[0].isupper()):
            fables.append(i)
    secs = []
    for k, f in enumerate(fables):
        stop = fables[k + 1] if k + 1 < len(fables) else end
        secs.append((title_case(L[f].strip()), L[f + 1:stop]))
    out, size = [], 30
    for g in range(0, len(secs), size):
        grp = secs[g:g + size]
        out.append((f"Fables {g + 1}–{g + len(grp)}: {grp[0][0]} … {grp[-1][0]}", [], grp))
    return out


FRANKLIN_HEADS = ["ANCESTRY AND EARLY YOUTH IN", "BEGINNING LIFE AS A PRINTER", "ARRIVAL IN PHILADELPHIA",
                  "FIRST VISIT TO BOSTON", "EARLY FRIENDS IN PHILADELPHIA", "FIRST VISIT TO LONDON",
                  "BEGINNING BUSINESS IN", "BUSINESS SUCCESS AND FIRST", "PLAN FOR ATTAINING MORAL",
                  "POOR RICHARD'S ALMANAC AND", "INTEREST IN PUBLIC AFFAIRS", "DEFENSE OF THE PROVINCE",
                  "PUBLIC SERVICES AND DUTIES", "ALBANY PLAN OF UNION", "QUARRELS WITH THE PROPRIETARY",
                  "BRADDOCK'S EXPEDITION", "FRANKLIN'S DEFENSE OF THE", "SCIENTIFIC EXPERIMENTS",
                  "AGENT OF PENNSYLVANIA IN"]


def franklin(L):
    end = idx_of(L, r"^APPENDIX$", last=True)
    heads = [max(i for i in range(end) if L[i].strip() == h) for h in FRANKLIN_HEADS]
    out = []
    for k, h in enumerate(heads):
        title, b = heading_block(L, h)
        stop = heads[k + 1] if k + 1 < len(heads) else end
        out.append((title_case(title), L[b:stop], None))
    return out


GUTENBERG = [
    dict(gid=11, fn=alice, title="Alice's Adventures in Wonderland", author="Lewis Carroll", year=1865,
         categories=["Literature"], cover=["#3a7bd5", "#00d2ff"], tags=["fantasy", "children", "classic"]),
    dict(gid=1661, fn=sherlock, title="The Adventures of Sherlock Holmes", author="Arthur Conan Doyle", year=1892,
         categories=["Literature"], cover=["#232526", "#414345"], tags=["mystery", "detective", "classic"]),
    dict(gid=132, fn=art_of_war, title="The Art of War", author="Sun Tzu", year=-500, yearLabel="c. 500 BC",
         categories=["Business", "History"], cover=["#8e0e00", "#1f1c18"], tags=["strategy", "leadership"]),
    dict(gid=1232, fn=prince, title="The Prince", author="Niccolò Machiavelli", year=1532,
         categories=["History", "Business"], cover=["#5a3f37", "#2c7744"], tags=["politics", "power", "strategy"]),
    dict(gid=2680, fn=meditations, title="Meditations", author="Marcus Aurelius", year=180, yearLabel="c. 180 AD",
         categories=["Self-Help", "History"], cover=["#c79081", "#dfa579"], tags=["philosophy", "stoicism"]),
    dict(gid=1228, fn=origin, title="On the Origin of Species", author="Charles Darwin", year=1859,
         categories=["Science"], cover=["#134e5e", "#71b280"], tags=["evolution", "biology", "nature"]),
    dict(gid=21, fn=aesop, title="Aesop's Fables", author="Aesop", year=-600, yearLabel="c. 600 BC",
         categories=["Literature"], cover=["#f7971e", "#ffd200"], tags=["fables", "morals", "children"]),
    dict(gid=20203, fn=franklin, title="Autobiography of Benjamin Franklin", author="Benjamin Franklin", year=1791,
         categories=["History", "Business"], cover=["#2b5876", "#4e4376"], tags=["biography", "america", "self-improvement"]),
]


def build_gutenberg(meta):
    L = body_lines(meta["gid"])
    chapters, words = [], 0
    page = lambda: words // WORDS_PER_PAGE + 1
    for ci, (title, lines, secs) in enumerate(meta["fn"](L), 1):
        ch = {"id": ci, "title": title, "page": page(), "sections": []}
        groups = secs if secs else [("Introduction", lines)]
        if secs and lines:  # text before the first section (e.g. Sherlock stories with parts)
            first = [i for i, ln in enumerate(lines) if re.match(r"^[IVX]+\.$", ln.strip())]
            pre = lines[:first[0]] if first else []
            if paragraphs(pre):
                groups = [("Introduction", pre)] + list(secs)
        for st, sl in groups:
            sec = {"title": st, "page": page(), "paras": []}
            for t in paragraphs(sl):
                sec["paras"].append({"page": page(), "text": t})
                words += len(t.split())
            if sec["paras"]:
                ch["sections"].append(sec)
        if ch["sections"]:
            chapters.append(ch)
    return {
        "id": f"pg{meta['gid']}", "title": meta["title"], "author": meta["author"], "year": meta["year"],
        "yearLabel": meta.get("yearLabel", str(meta["year"])), "categories": meta["categories"],
        "tags": meta["tags"], "cover": meta["cover"], "pages": page(),
        "source": f"Project Gutenberg eBook #{meta['gid']} (public domain)", "chapters": chapters,
    }


# ---------- Transform Your Habits (PDF) ----------
HABITS_TOC = [
    ("Why Is It So Hard to Stick to Good Habits?", 5), ("The Common Mistake You Want to Avoid", 6),
    ("The Science of How Your Habits Work", 9), ("Identity-Based Habits: How to Actually Stick to Your Goals", 17),
    ("The Best Way to Start Your New Habit", 24), ("How to Fit New Habits Into Your Life", 27),
    ("How to Make Big Changes Without Overwhelming Yourself", 31), ("How to Get Back on Track After Slipping Up", 34),
    ("How to Break a Bad Habit (and Replace it With a Good One)", 39), ("The Next Step: Where to Go From Here", 45),
]


def build_habits():
    import pymupdf
    doc = pymupdf.open(ROOT / "habits-v2.pdf")
    chapters = [{"id": i + 1, "title": t, "page": p, "sections": []} for i, (t, p) in enumerate(HABITS_TOC)]
    for pno in range(5, len(doc) + 1):
        ch = chapters[max(i for i, (_, s) in enumerate(HABITS_TOC) if pno >= s)]
        for b in doc[pno - 1].get_text("dict")["blocks"]:
            lines = b.get("lines", [])
            spans = [s for l in lines for s in l["spans"] if s["text"].strip()]
            if not spans:
                continue
            text = re.sub(r"\s+", " ", " ".join("".join(s["text"] for s in l["spans"]) for l in lines)).strip()
            if not text or text == str(pno):
                continue
            size = max(s["size"] for s in spans)
            bold = all("Bold" in s["font"] for s in spans)
            if size > 13:
                if not ch["sections"]:
                    ch["sections"].append({"title": "Introduction", "page": pno, "paras": []})
                continue
            if bold and len(text) < 90 and not text.endswith("."):
                ch["sections"].append({"title": text, "page": pno, "paras": []})
                continue
            if not ch["sections"]:
                ch["sections"].append({"title": "Introduction", "page": pno, "paras": []})
            ch["sections"][-1]["paras"].append({"page": pno, "text": text})
    for ch in chapters:
        ch["sections"] = [s for s in ch["sections"] if s["paras"]]
    return {
        "id": "habits", "title": "Transform Your Habits", "author": "James Clear", "year": None,
        "yearLabel": "2nd Edition", "categories": ["Self-Help", "Business"], "tags": ["habits", "productivity", "identity"],
        "cover": ["#ffffff", "#e4e4e4"], "pages": len(doc), "source": "Free guide by James Clear (habits-v2.pdf)",
        "chapters": chapters,
    }


if __name__ == "__main__":
    books = [build_habits()] + [build_gutenberg(m) for m in GUTENBERG]
    (ROOT / "library-data.js").write_text(
        "window.LIBRARY = " + json.dumps(books, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    for b in books:
        secs = sum(len(c["sections"]) for c in b["chapters"])
        paras = sum(len(s["paras"]) for c in b["chapters"] for s in c["sections"])
        print(f"{b['title'][:38]:38} ch={len(b['chapters']):3} sec={secs:4} para={paras:5} pages={b['pages']}")
        print("   ", " | ".join(c["title"][:40] for c in b["chapters"][:4]), "...", b["chapters"][-1]["title"][:50])
