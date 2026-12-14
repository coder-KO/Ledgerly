# Ledgerly

Shared expense books with realtime sync and a full change history. React + Vite + Tailwind on the front, Supabase (Postgres, Auth, Realtime, Storage) behind it.

## Features

- **Books** — create as many as you like, each with its own currency.
- **Members & roles** — add people by email as *Editor* (add/edit) or *Viewer* (read & export). People without an account get access automatically when they sign up with that email.
- **Realtime** — entries appear instantly for everyone; a live dot and avatars show who's in the book right now, and you get a toast when someone else adds or edits.
- **Change log** — every create, edit and delete is recorded by a database trigger (who, when, field-by-field before → after). See it per transaction (History tab) or for the whole book (Activity log). Deleted entries stay in the log.
- **Transactions** — Cash in / Cash out, amount (type sums like `120+45`), optional description, party, category, date and a receipt photo/PDF.
- **Filters & search** — date presets or a custom range, type, multiple categories, multiple parties, and search across text and amounts. Totals update with the filters.
- **Running balance** per entry and a daily net, like a paper cash book.
- **Export** — Excel (.xlsx) and PDF, respecting the current filters.
- **Keyboard** — `I` cash in, `O` cash out, `/` search.
- Edit conflict warning if someone changes a transaction while you're editing it.
- **Installable PWA** — add it to your home screen or desktop (Install app button / Safari's Add to Home Screen). The app shell works offline, books you've opened show their last synced data, and you're prompted when a new version is available.

## Setup

1. Create a Supabase project, then link and push the schema:

   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

   (Or paste `supabase/migrations/20261215000000_init.sql` into the SQL editor.)

2. In **Authentication → URL Configuration**, set the Site URL to where the app runs (e.g. `http://localhost:5173`) so email links work. For quick local testing you can turn off "Confirm email" under **Authentication → Providers → Email**.

3. Configure the app:

   ```bash
   cp .env.example .env.local   # fill in project URL and anon/publishable key
   npm install
   npm run dev
   ```

`npm run build` outputs a static site to `dist/` — deploy it anywhere over HTTPS (add an SPA fallback to `index.html`). Serve `sw.js` and `index.html` with `Cache-Control: no-cache` so updates are picked up. `npm run preview` serves the production build locally, including the service worker.

### GitHub Pages

Live at **https://coder-ko.github.io/Ledgerly/**. Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which builds with `VITE_BASE=/Ledgerly/` and publishes `dist/` (plus a `404.html` copy for deep links). The build reads the repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Add the site URL to Supabase **Authentication → URL Configuration → Redirect URLs** so email links work.

App icons are generated from `public/logo.svg` with `npx pwa-assets-generator` (config in `pwa-assets.config.ts`).

## Data model

| Table | Purpose |
|---|---|
| `profiles` | One per auth user (name, email) |
| `books` | Name, currency |
| `book_members` | user ↔ book with role `owner` / `editor` / `viewer` |
| `book_invites` | Pending email invites, converted on sign-up |
| `transactions` | The entries |
| `transaction_logs` | Append-only audit trail written by trigger |

All access is enforced with row-level security; membership changes go through security-definer RPCs (`create_book`, `invite_member`, `set_member_role`, `remove_member`). Receipts live in the private `receipts` bucket under `<book_id>/…`, readable only by members.
