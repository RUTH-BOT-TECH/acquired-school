# Deployment — Vercel + Supabase, and a custom domain

The app deploys as a single Vercel project: `api/index.js` is the Express app
(API + built front end + logo), the database is Supabase PostgreSQL.

## 1. Database (Supabase) — already provisioned for this project

| | |
|---|---|
| Project | `acquired-school` (ref `tkwafeotcgbkxakutopu`, region eu-west-1) |
| Owner connection string (for migrations / seed / backup) | `postgresql://postgres.<ref>:<db-password>@aws-0-eu-west-1.pooler.supabase.com:6543/postgres` |
| Schema | everything lives in the `app` schema |

> **Use the pooler host, not `db.<ref>.supabase.co`.** The direct host is
> IPv6-only on Supabase and is unreachable from most sandboxes, CI runners and
> some corporate networks. The pooler on port 6543 (transaction mode) works
> everywhere. Port 5432 (session mode) also works if you have it enabled.

Run the migrations and seed once (from your machine, with the owner URL):

```bash
export DATABASE_URL='postgresql://postgres.tkwafeotcgbkxakutopu:<db-password>@aws-0-eu-west-1.pooler.supabase.com:6543/postgres'
npm run migrate
ADMIN_PASSWORD='<a strong password>' SEED_DEMO=1 npm run seed
```

The app connects with the same owner URL, so no extra grants are needed.

### Row-level security

`001_schema.sql` enables RLS on every table **with no policies** and revokes
schema access from `PUBLIC`, `anon` and `authenticated`. Nothing can be read
through Supabase's auto-generated REST API; only the Express API (which
connects as the owner and enforces RBAC itself) can reach the data.

### Backups

- Supabase → *Database → Backups* gives daily automatic backups (7 days on
  the free plan; point-in-time on paid plans).
- Portable logical dump: `npm run backup` → `backups/aec-backup-*.json`.
- Restore steps are in `docs/DATABASE.md`.

## 2. Vercel

### First deployment

1. Push the repository to GitHub (already at `RUTH-BOT-TECH/acquired-school`).
2. In Vercel → **Add New → Project** → import the repository.
3. Framework preset: **Other** (no build needed — `dist/` is committed; if you
   prefer, set Build Command `npm run build` and Output Directory `dist`).
   The repo already contains `vercel.json`:

   ```json
   {
     "version": 2,
     "buildCommand": "npm run build",
     "outputDirectory": "dist",
     "functions": {
       "api/index.js": { "includeFiles": ["dist/index.html"], "memory": 1024, "maxDuration": 30 }
     },
     "rewrites": [{ "source": "/(.*)", "destination": "/api/index.js" }]
   }
   ```

   Vercel builds the Vite app, serves `dist/` as static CDN files, and sends
   only the remaining paths (the `/api/*` routes and the SPA fallback) to the
   Node function. **Do not put `dist/**` in the function's `includeFiles`** —
   Vercel transpiles ESM files inside a Node function to CommonJS, which
   breaks the browser bundle (blank page).

4. **Environment variables** (Production, Preview and Development):

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the pooler URL above (owner user) |
   | `ADMIN_PASSWORD` | only needed if you re-run the seed from Vercel; optional in prod |

5. Deploy. The first build takes about 30 seconds.

### After deploying, verify

```bash
curl -s https://<your-project>.vercel.app/api/health
# {"ok":true,"db":"up","at":"…"}
```

Then open the site → `/login` → sign in with `admin`.

### Updating the front end

The front end is prebuilt into `dist/`. After changing anything in `src/`:

```bash
npm run build          # rewrites dist/
git add -A && git commit -m "…" && git push
```

Vercel redeploys automatically on push to `main` (Git integration), or run
`vercel --prod` if you deploy from the CLI.

### CLI alternative

```bash
npm i -g vercel
vercel login
vercel link            # link this folder to the project
vercel env add DATABASE_URL production
vercel --prod
```

## 3. Custom domain

1. In Vercel → the project → **Settings → Domains → Add**, e.g.
   `results.acquirededucationalconsult.com` (or any domain you own).
2. Vercel will show what to add at your DNS provider — either
   - a **CNAME** `results` → `cname.vercel-dns.com`, or
   - an **A** record to the IP Vercel shows for a root/apex domain.
3. At your registrar (for `acquiredprep.com.ng` the DNS is at go54 —
   nameservers `nsc.go54.com` / `nsd.go54.com`), add the record exactly as
   Vercel shows it. TTL: any value (3600 secs is fine).
4. HTTPS is automatic — Vercel issues a Let's Encrypt certificate as soon as
   DNS resolves.

> Cookies use the `Secure` flag automatically when the request arrives over
> HTTPS, so sign-in works the same on the domain and on `*.vercel.app`.

## 4. Environment checklist for go-live

- [ ] `DATABASE_URL` set on Vercel (pooler URL, owner role)
- [ ] Migrations 001–004 applied (`app._migrations` has all four)
- [ ] Staff accounts created — **change the default passwords** or let each
      person change theirs at first sign-in (`must_change_password` is set)
- [ ] Demo data removed if going live for real:
      `DELETE FROM app.students WHERE is_demo;` (cascades to scores,
      attendance, behaviour, approvals, PINs)
- [ ] Real students imported (Students → Import, or add one by one)
- [ ] Assessment maxima and grading scale confirmed (Admin → Grading)
- [ ] Current session/term dates confirmed (Admin → Sessions)
- [ ] School name/motto/address in Settings (Admin → Settings)
- [ ] A backup taken and tested
