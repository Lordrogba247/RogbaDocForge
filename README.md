# RogbaDox

Turn rough text into polished documents. Paste or upload content, pick a
layout, and download as **Word, PDF, PowerPoint, Excel, HTML or Markdown**.

Built by Aderogba Adedapo (CodeWithRogba).

## What it does

- **Upload or paste** `.txt`, `.md`, `.html`, `.csv`, `.docx` or `.pdf`
  files (max 10MB); text is extracted into the editor.
- **Starting layouts** for letters, CVs, proposals, reports, theses,
  invoices, meeting minutes, memos, business profiles, PowerPoint slide
  decks, Excel spreadsheets, budgets and timetables. Slide/sheet layouts
  automatically switch the output format to PowerPoint/Excel.
- **Smart formatting**: heading detection (including thesis numbering
  like `1.1` and `2.7.1`), contents page, cover page, academic styles
  (APA/MLA/Harvard), themes and alignment.
- **PowerPoint conversion** builds a real deck from long documents:
  title slide, outline, chapter dividers, one slide per section with
  summarised bullets (never the whole document on one slide), and a
  closing slide.
- **Excel conversion** detects pipe/CSV/tab tables, writes real numbers
  and `=formulas`, freezes and filters the header row, and sizes
  columns sensibly.
- **AI panel** to write or polish documents (works offline with the
  built-in engine; better with a model key configured).
- **Accounts & history**: sign in with Supabase Auth; generated files
  are saved to your history (My docs) when signed in. Conversion also
  works without an account.

## Tech stack

- React + Vite + Tailwind/shadcn (client), Node + tRPC (server)
- Python generators (`server/python_scripts/`) using python-docx,
  python-pptx, openpyxl, WeasyPrint and pypdf
- Supabase: Auth, Postgres (Drizzle ORM) and Storage

## Run locally

Requirements: Node 18+, Python 3.10+.

```bash
npm install --legacy-peer-deps
python -m pip install -r requirements.txt
cp .env.example .env   # fill in your Supabase values, see below
npm run dev            # http://localhost:3000
```

On Windows the server calls `python`; elsewhere `python3`. Override
with `PYTHON_CMD` if needed.

## Environment

See `.env.example` for the full list. In short:

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | Login (browser). Baked in at build time, redeploy after changing. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for uploading generated files to Storage. |
| `DATABASE_URL` | Supabase Postgres connection string (Transaction pooler). History/users. |
| `BUILT_IN_FORGE_API_KEY` (+ `_URL`, `AI_MODEL`) | Optional AI writing model. Without it, the offline engine runs. |

Full Supabase walkthrough: [SUPABASE_SETUP.md](./SUPABASE_SETUP.md).
Never commit `.env` or share secret keys in screenshots/chat.

## Tests & build

```bash
npm test        # vitest suite
npm run build   # client + server bundle into dist/
npm start       # production server
```

## Deploy notes

- Set every env var above in the hosting dashboard and redeploy;
  `VITE_` values only take effect on a fresh build.
- The host must have Python 3 and the packages in `requirements.txt`
  available (the Dockerfile installs them).
- Create the public Supabase Storage bucket named `conversions` and
  add your live URL to Supabase Auth redirect URLs.
