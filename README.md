# ChemSAGE

Past papers and notes for the IIT Madras Chemistry Department, filed by semester and course. Built with Next.js 16, Tailwind CSS 4 and Supabase.

ChemSAGE does a few things well instead of many things loosely:

| Section | What it is for |
|---|---|
| **Past Papers** | Every quiz, mid-sem and end-sem students have shared. Search, filter by semester, course, year and exam, sort, and download. Anyone can contribute; duplicates are flagged before upload. |
| **Resource Vault** | Notes, lab manuals, assignments and references, filed by semester and course, with tags and descriptions. A folder view groups files by course and folder; any member can move a file, and every upload, move and edit is listed under Activity. |
| **Home** | Your recent downloads, what you have contributed (and how often it was downloaded), and today's classes. |
| **Class Planner** | The batch's weekly timetable of lectures, labs and tutorials. |
| **People** | Everyone in the department: name, roll number, institute email and, if they choose to show it, phone number (call, WhatsApp or copy). |
| **Admin** | Approvals and the roll-number register, users, content moderation, the course catalogue, system repair and the audit log. |

Direct chats, study circles and the task board were removed in December 2026: people use WhatsApp for that, and the app is clearer without them.

### Files

- **Preview** opens a file in the page, Drive-style: PDFs render 10 pages at a time as you scroll, with zoom; pictures and text files open too. Word and PowerPoint files download.
- **Fair-use limits.** Downloads, previews and uploads are counted per person per day (and per 10 minutes, against scraping). A meter in the library shows what is left, and a notice warns when little is left. Admins set every number in Admin → System → Limits.
- **Uploads up to 50 MB.** Files over 6 MB go up in 6 MB parts over a resumable connection (the tus protocol, which Supabase Storage speaks), so a dropped connection picks up where it stopped instead of starting again; smaller files go in one request. The form shows the percentage, the speed and the time left, can be cancelled, and warns before the tab is closed mid-upload. A file is checked twice before it leaves the device: its type, and its first bytes, so a renamed file is caught early.
- **Compress before uploading.** When a file is over the size limit, or simply large, the upload form offers to make it smaller. It runs entirely in the browser, in a background worker so the page stays responsive: nothing leaves the device until Upload is pressed. PDFs keep every word, font and drawing exactly as they were. The pictures inside (scans, photos) are scaled to the size they are printed at on the page and re-encoded, and a picture is swapped only if the new one is clearly smaller; screenshots and diagrams with flat colour are kept crisp instead of being turned into JPEGs. Then the file is tidied without loss: repeated pictures are stored once, unused objects and embedded thumbnails are dropped, and everything is packed tightly. Photos, and the pictures inside Word and PowerPoint files, are handled the same way (a photo saved as PNG inside a deck becomes a JPEG). Three levels (Light, Balanced, Strong) show their sizes side by side, and a before/after slider with 2× and 4× zoom shows the difference page by page before you choose. Typical results: a 23 MB scanned PDF comes out at 2 to 4 MB, an 11 MB deck at under 2 MB.
- **Larger files.** The normal limit and the large-file limit are both 50 MB by default, the most the free plan stores in one file. If an admin raises the large-file limit above the normal one (a paid plan), a member whose file still will not fit can ask for it: an admin sees the request, sets how large an upload it allows, and an approval is good for one upload within 7 days.
- **Rules first.** The upload form asks the uploader to confirm two short rules (and that they may share the file) before the file is accepted.

## Design

- The best of a photo-sharing app and a chat app. Light mode is white with thin grey lines: flat boxes with small corners and one line around them, bold labels and grey filled buttons. Dark mode is three layered slate greys (shell, sheet, inset fields) instead of flat black, which is easier on the eyes at night. One blue-violet is the action colour in both, and the page you are on is marked in the sidebar by a small bar at its left edge. The warm gradient (yellow, orange, pink, purple) is the brand and appears in four places only: the logo, the full stop after a page title, the ring around a profile photo, and the molecule on the landing page.
- Type is the device's own interface font (San Francisco, Segoe UI, Roboto), so there is no font to download.
- Top search bar, a "New" button, the page on a bordered white sheet; a tab bar on phones.
- Quick, springy motion: pages ease in, rows stagger in, panels slide, pressed things shrink slightly. All of it switches off under "reduce motion".
- Everything that floats (dialogs, panels, the file viewer, menus, pickers) renders in one top layer (`src/components/ui/Layer.tsx`), so no part of the page can cover or clip it, and Escape always closes the topmost one first.
- The landing page fits one screen, with no scrolling, on desktop and phone.
- `Ctrl/⌘ + K` searches papers, notes and people at once.
- Every colour, size and radius is a token in `src/app/app-kit.css`; light and dark are two sets of the same tokens.

## Data model (Supabase)

| Table | Purpose |
|---|---|
| `profiles` | One row per member: roll number, programme, batch, status, role, institute email, bio. |
| `profile_contacts` | A member's phone number and whether the department may see it. |
| `registered_rollnos` | The department roll list. A sign-up found on it takes its name and batch from the list; admins check new accounts against it. Admin-only. |
| `courses` | The course catalogue (code, name, semester) both libraries file under. Members can add a missing course; admins edit and remove. |
| `exam_papers` | Past papers: title, course, exam type, year, semester, instructor, file. |
| `resources` | Vault files: title, type, course, semester, instructor, description, tags, file. |
| `downloads` | One row per person per file. Feeds "Recent downloads" and makes download counts count people, not clicks. |
| `schedule` | The batch timetable. |
| `notifications` | Per-person inbox. New uploads notify only the members currently in that semester. |
| `admin_audit_logs` | What admins did. |
| `app_limits` | One row: the fair-use limits and the per-file upload sizes. Admin-only to change. |
| `file_events` | Every preview and download, for the limits and the meter. |
| `upload_requests` | Requests to upload a file over the normal size, with the size an admin approved. |
| `library_folders`, `library_activity` | Folders inside each course, and the log of uploads, moves and edits. |

Storage buckets: `past_papers` and `resources` (50 MB per file by default, documents and images only), `large_files` (approved large uploads, when the large-file limit is raised), `avatars` (2 MB) and `banners` (4 MB). The library buckets are private: files are served only through the app's `/api/files` route, which checks the sign-in and the limits, so the storage address never reaches the browser. Avatars and banners are shown under `/media`.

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

Optional: `FILE_TOKEN_SECRET` (any long random string, server only) signs the short-lived file links. Without it they are signed with a key derived from `SUPABASE_SERVICE_ROLE_KEY`.

`npm install`, `npm run dev` and `npm run build` copy the pdf.js worker into `public/pdfjs/` (`scripts/copy-pdfjs.mjs`); that folder is generated and not committed.

## Database setup

The whole database is one file, [`supabase/schema.sql`](supabase/schema.sql): 16 tables, 39 functions, the row-level security policies, the storage buckets and their rules, live notifications and the nightly clean-up job. On a new, empty Supabase project, paste it into the SQL editor and run it once. It runs as a single transaction, so a failure leaves nothing half-made. It holds no data and no secrets, and it is the only Supabase file in this repository: roll lists, backups and one-off upgrade scripts are kept out of git.

The file is generated from a database built from scratch and is checked by loading it into a second empty database and comparing the two, object by object and permission by permission.

The department's roll list is not in the repository. An admin imports it in the app as a CSV (`roll_no,name`, one student per line) under Admin → Approvals.

An existing project is upgraded with one-off scripts rather than this file. The app tolerates a database that is one step behind (files still open, without the fair-use limits), so the app and the database never have to change at the same moment.

Then make the first admin:

```sql
update public.profiles set role = 'admin', status = 'active' where roll_no = 'CY25B013';
```

## Deploying on Vercel

1. Import the repository in Vercel.
2. Add the three variables above under **Settings → Environment Variables** (Production and Preview).
3. In Supabase → **Authentication → URL Configuration**, set the Site URL to the Vercel domain and add it to the redirect URLs (password reset links use it).
4. Deploy.
5. Upload sizes: Supabase also has a project-wide cap on any one upload (Storage → Settings; 50 MB on the free plan), which is why 50 MB is the default here. To allow larger files in Admin → Limits, raise it there too (a paid plan).

## Security

- Row-level security on every table. Members read the libraries and the directory; only the uploader or an admin edits or removes a file; a phone number is visible only when its owner allows it; the roll list and audit log are admin-only.
- Members cannot change their own role, status, roll number, programme, batch or email (a trigger restores them).
- Rejecting or removing an account goes through `/api/admin/delete-user`, which checks on the server that the caller is an active admin (never themselves, never another admin) before it deletes the person's files and sign-in. The secret key never reaches the browser.
- The sign-up API accepts only `@smail.iitm.ac.in` addresses from the app's own pages, derives roll number, programme and batch on the server, throttles repeated attempts and never activates an account by itself: every sign-up waits for an admin. Sign-up does not send a confirmation email, so that approval is what stands between a stranger and the library.
- Uploads are checked by type and by content in the browser, and again by the bucket's own type and size limits; file links are short-lived and signed.
- Strict Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `nosniff` and a locked-down Permissions-Policy (`next.config.ts`). Pages are `noindex`.
- Profile → Security lists the signed-in devices; any of them, or all others at once, can be signed out, and a signed-out session stops reading data at once. Changing the password checks the current one on the server (`/api/auth/password`) and can sign out every other device.
- Uploaded file sizes, uploaders and download counts are set by the database, not the browser.

## Sign-up flow

1. The email must end with `@smail.iitm.ac.in`.
2. The roll number comes from the address (`cy25b001@…` → `CY25B001`); `B/S/D` map to BS/MSc/PhD and the batch year follows.
3. The account is created and waits for an admin, who is notified. If the roll number is in `registered_rollnos`, the name and batch come from that list.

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
│   ├── api/auth/password/   Password change (checks the current one)
│   ├── api/files/           File links and streaming, behind the limits
│   ├── api/admin/delete-user/  Admin-only account removal
│   ├── page.tsx             Landing page
│   ├── app-kit.css          Design tokens
│   └── globals.css          Shared primitives, type and motion
├── components/
│   ├── library/             Past Papers and Vault, one engine for both
│   ├── ui/                  Buttons, inputs, menus, dialogs, the top layer
│   └── …                    Shell, sidebar, tab bar, search
└── lib/
    ├── library.ts           Library vocabulary, file types, downloads
    ├── upload.ts            Uploads: resumable in parts, with progress
    ├── compress.ts          In-browser compression: the page side
    ├── compress-engine.ts   The compressor itself (PDF, pictures, Office)
    ├── compress.worker.ts   Runs the compressor off the main thread
    ├── quota.ts             Fair-use limits
    ├── server/              Server-only helpers (file tokens, Supabase clients)
    ├── types.ts             Table types
    └── demo/                Demo-mode database
supabase/
└── schema.sql               The complete database, in one file
```

## License

MIT
