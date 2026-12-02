# ChemSAGE

Past papers and notes for the IIT Madras Chemistry Department, filed by semester and course. Built with Next.js 16, Tailwind CSS 4 and Supabase.

ChemSAGE does a few things well instead of many things loosely:

| Section | What it is for |
|---|---|
| **Past Papers** | Every quiz, mid-sem and end-sem students have shared. Search, filter by semester, course, year and exam, sort, and download. Anyone can contribute; duplicates are flagged before upload. |
| **Resource Vault** | Notes, lab manuals, assignments and references, filed by semester and course, with tags and descriptions. |
| **Home** | Your recent downloads, what you have contributed (and how often it was downloaded), and today's classes. |
| **Class Planner** | The batch's weekly timetable of lectures, labs and tutorials. |
| **People** | Everyone in the department: name, roll number, institute email and, if they choose to show it, phone number (call, WhatsApp or copy). |
| **Admin** | Approvals and the roll-number register, users, content moderation, the course catalogue, system repair and the audit log. |

Direct chats, study circles and the task board were removed in December 2026: people use WhatsApp for that, and the app is clearer without them.

## Design

- Neutral greys and the platform's own UI font (SF Pro on Apple devices, Segoe UI on Windows, Roboto on Android), in the manner of Apple's and Google's own products. One blue marks what you can act on.
- A Google Drive–style shell: top search bar, a "New" button, the page on a rounded white sheet; an iOS-style tab bar on phones.
- Quick, springy motion: pages ease in, rows stagger in, panels slide, pressed things shrink slightly. All of it switches off under "reduce motion".
- `Ctrl/⌘ + K` searches papers, notes and people at once.
- Every colour, size and radius is a token in `src/app/app-kit.css`; light and dark are two sets of the same tokens.

## Data model (Supabase)

| Table | Purpose |
|---|---|
| `profiles` | One row per member: roll number, programme, batch, status, role, institute email, bio. |
| `profile_contacts` | A member's phone number and whether the department may see it. |
| `registered_rollnos` | The department roll list; sign-ups on it are approved automatically. Admin-only. |
| `courses` | The course catalogue (code, name, semester) both libraries file under. Members can add a missing course; admins edit and remove. |
| `exam_papers` | Past papers: title, course, exam type, year, semester, instructor, file. |
| `resources` | Vault files: title, type, course, semester, instructor, description, tags, file. |
| `downloads` | One row per person per file. Feeds "Recent downloads" and makes download counts count people, not clicks. |
| `schedule` | The batch timetable. |
| `notifications` | Per-person inbox. New uploads notify only the members currently in that semester. |
| `admin_audit_logs` | What admins did. |

Storage buckets: `past_papers` and `resources` (25 MB per file, documents and images only), `avatars` (2 MB) and `banners` (4 MB).

Sized for the **free plan** (500 MB database, 1 GB storage): download rows are capped at one per person per file, notifications reach one semester rather than everyone, and a nightly `pg_cron` job (`chemsage-prune`) clears read notifications after 30 days, all notifications after 120 days and audit entries after 400 days. Admin → Overview shows storage and database use against those limits.

## Getting started

```bash
npm install
cp .env.local.example .env.local   # then fill it in
npm run dev
```

`.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...    # Settings → API Keys → Publishable key
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...             # Settings → API Keys → Secret key (server only)
```

Without these the app opens in **demo mode** against in-memory sample data (`src/lib/demo`); nothing is saved.

## Database setup

On a new project, run `supabase/schema.sql` first (the base tables), then every file in `supabase/migrations/` in name order, in the Supabase SQL editor. `supabase/seed_registered_rollnos_cy25b.sql` loads the roll list people sign up against. On a project that already ran the earlier migrations, only the newest are needed:

- `20261202_018_focused_library.sql`: removes chats, circles and tasks; adds courses, phone numbers, downloads, facets and admin figures; rebuilds every row-level security policy; adds indexes and nightly pruning.
- `20261202_019_storage_limits.sql`: bucket size and type limits, and one clean set of storage policies.
- `20261202_020_fresh_start.sql`: storage policies without the retired `exam-archive` and `study-vault` buckets.

All three are safe to re-run. Then make the first admin:

```sql
update public.profiles set role = 'admin', status = 'active' where roll_no = 'CY25B013';
```

## Deploying on Vercel

1. Import the repository in Vercel.
2. Add the three variables above under **Settings → Environment Variables** (Production and Preview).
3. In Supabase → **Authentication → URL Configuration**, set the Site URL to the Vercel domain and add it to the redirect URLs (password reset links use it).
4. Deploy. Migrations live in the repository, so the database and the code stay in step: when a change needs one, apply it before or with the deploy.

## Security

- Row-level security on every table, rebuilt from one list in migration 018. Members read the libraries and the directory; only the uploader or an admin edits or removes a file; a phone number is visible only when its owner allows it; the roll list and audit log are admin-only.
- Members cannot change their own role, status, roll number, programme, batch or email (a trigger restores them).
- Rejecting or removing an account goes through `/api/admin/delete-user`, which checks on the server that the caller is an active admin (never themselves, never another admin) before it deletes the person's files and sign-in. The secret key never reaches the browser.
- The sign-up API accepts only `@smail.iitm.ac.in` addresses, derives roll number, programme and batch on the server and throttles repeated attempts.
- Strict Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `nosniff` and a locked-down Permissions-Policy (`next.config.ts`). Pages are `noindex`.

## Sign-up flow

1. The email must end with `@smail.iitm.ac.in`.
2. The roll number comes from the address (`cy25b001@…` → `CY25B001`); `B/S/D` map to BS/MSc/PhD and the batch year follows.
3. If the roll number is in `registered_rollnos` the account is active at once; otherwise it waits for an admin.

## Project structure

```
src/
├── app/
│   ├── (auth)/              login, signup, forgot-password
│   ├── (app)/
│   │   ├── dashboard/       Home
│   │   ├── papers/          Past Papers
│   │   ├── vault/           Resource Vault
│   │   ├── schedule/        Class Planner
│   │   ├── people/          People directory
│   │   ├── profile/[id]/    Profiles and settings
│   │   ├── notifications/   Inbox
│   │   └── admin/           Admin
│   ├── api/auth/signup/     Server-side sign-up
│   ├── api/admin/delete-user/  Admin-only account removal
│   ├── page.tsx             Landing page
│   ├── app-kit.css          Design tokens
│   └── globals.css          Shared primitives, type and motion
├── components/
│   ├── library/             Past Papers and Vault, one engine for both
│   ├── ui/                  Buttons, inputs, menus, dialogs
│   └── …                    Shell, sidebar, tab bar, search
└── lib/
    ├── library.ts           Library vocabulary, file types, downloads
    ├── types.ts             Table types
    └── demo/                Demo-mode database
```

## License

MIT
