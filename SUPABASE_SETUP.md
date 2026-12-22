# Supabase setup (login + history database)

RogbaDox now uses Supabase for everything: Auth (login), Storage
(generated files), and Postgres (users + document history). The old
MySQL/Railway database is no longer used.

## 1. Get the Postgres connection string

1. Open your project at https://supabase.com/dashboard (restore it
   first if it is paused).
2. Click the **Connect** button at the top of the project page
   (or go to **Settings > Database**).
3. Choose **Connection string > URI**, and pick the **Transaction
   pooler** option (host like `aws-0-<region>.pooler.supabase.com`,
   port `6543`, user `postgres.<project-ref>`). The pooler is the
   right choice for this app server; the direct connection
   (port `5432`) also works but allows far fewer connections.
4. Copy the string and replace `[YOUR-PASSWORD]` with your database
   password (the one you set when creating the project; reset it
   under **Settings > Database > Reset database password** if you
   have forgotten it). If the password contains special characters
   like `@`, `#` or `/`, URL-encode them or reset to a simpler one.

It looks like:

```
postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:6543/postgres
```

## 2. Put it in .env (and hosting env)

```
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
```

Replace the old `mysql://...` line completely. Add the same value in
your hosting dashboard (Render/Vercel) and redeploy. Never commit
`.env` or share this string in screenshots/chat.

## 3. Create the tables

Any one of these works; all are idempotent:

- **SQL Editor:** Dashboard > **SQL Editor** > New query, paste the
  contents of `supabase/schema.sql`, click **Run**.
- **From your machine:** `npm run db:setup` (uses `DATABASE_URL`).
- **Automatic:** the server creates the tables on boot if missing.

Tables created: `users`, `conversions`, `brandKits`,
`customTemplates`, `docVersions`, plus a `role` enum.

## 4. Storage bucket for history files

Dashboard > **Storage** > New bucket named exactly `conversions`,
set it to **Public**. Also set `SUPABASE_SERVICE_ROLE_KEY` in `.env`
(Settings > API Keys > secret/service_role key, server only).

## 5. Test

1. `npm run dev`, open http://localhost:3000, sign in.
2. Generate/convert a document; the toast should say it saved to
   history.
3. Open **My docs**; the document should be listed.

If history still says the database is unavailable, check the server
terminal: it now logs whether `DATABASE_URL` is missing, not a
Postgres string, or the connection failed (paused project, wrong
password, or un-encoded special characters are the usual causes).
