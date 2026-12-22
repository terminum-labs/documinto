# Documinto

**One-click deployable open-source DocuSign & Documenso clone — purpose-built for Terminum Cloud.**

**Zero required secrets, zero external setup, zero vulnerable dependencies, and post-quantum ML-DSA-65 PDF sealing.** Connect `terminum-labs/documinto` in Terminum Cloud and start signing real PDFs in under 30 seconds.

---

## Why Documinto vs. Full Documenso?

Full [Documenso](https://github.com/terminum-labs/documenso) is a large enterprise monorepo that requires provisioning PostgreSQL, setting `NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`, `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, `NEXT_PUBLIC_WEBAPP_URL`, mounting a `.p12` signing certificate, and configuring an SMTP provider before your first envelope works.

**Documinto** delivers the full DocuSign / Documenso experience in a single lightweight container built for **Terminum Cloud**:

| Requirement | Documenso | Documinto |
| --- | --- | --- |
| Required secrets / env vars | 8+ mandatory secrets | **0** (session & signing keys auto-generated in DB) |
| Database | Mandatory Postgres + Prisma CLI migrations | **Auto-adapts**: uses **PostgreSQL / Cloud SQL** when `DATABASE_URL` is set (including `/cloudsql/...` sockets), or **embedded SQLite** (`node:sqlite`) when unset |
| Container statefulness | Requires DB + cert mount / S3 | **100% stateless** when backed by Postgres (PDFs & keys stored in DB) |
| Signing cryptography | Manual `.p12` RSA certificate | **Auto-generated NIST FIPS 204 `ML-DSA-65`** post-quantum signatures + SHA-384 |
| Email / SMTP | Required for invites & verification | **Built-in Email Outbox UI + instant links** (SMTP optional) |
| App URL & Port | Required `NEXT_PUBLIC_WEBAPP_URL` | **Auto-detected** from `X-Forwarded-*` headers; listens on `$PORT` (default `8080`) |
| Health checks | `/api/health` | `/health`, `/healthz`, and `/api/health` |
| Supply-chain security | Heavy monorepo | **0 `npm audit` vulnerabilities**, zero native build addons |

---

## Key Features

- **Drag-and-Drop PDF Preparation Studio** — Upload any multi-page PDF (up to 20 MB) or launch 3 built-in sample agreements (*Mutual NDA*, *Consulting Services Agreement*, *Employment Offer Letter*) in one click.
- **Multi-Signer Envelopes** — Add color-coded signers & CC recipients, configure sequential signing orders, and drag/resize **Signature**, **Initials**, **Full Name**, **Email**, **Date Signed**, **Text**, and **Checkbox** fields directly on the PDF canvas.
- **Interactive Signing Room (`/sign/:token`)** — Distraction-free public signing page with progress indicator, *Next Field* auto-scroll, **Draw / Type / Upload** signature pad, and Decline flow.
- **Real PDF Flattening & Post-Quantum Sealing** — Flattens drawn/typed signatures and field values directly onto exact PDF coordinates, appends an official **Post-Quantum Certificate of Completion & Chronological Audit Trail** page, digests with SHA-384, and signs with **ML-DSA-65 (NIST FIPS 204)**.
- **Public Verification Portal (`/verify`)** — Upload any sealed PDF or enter an Envelope ID / SHA-384 digest to verify authenticity and cryptographic seal integrity.
- **Reusable Templates & Direct Signing Links (`/t/:token`)** — Save any prepared envelope as a template, reuse it for new signers, or share a public self-serve Direct Signing Link.
- **Built-in Email Outbox (`/outbox`)** — View every invitation, reminder, and completion notice right in the app with 1-click *Open Signing Link* and *Copy URL* actions — no SMTP setup needed.
- **1-Click Demo Workspace** — Try the full end-to-end flow immediately after deploy without creating an account first (disable via `DISABLE_DEMO_LOGIN=true`).

---

## One-Click Deploy to Terminum Cloud

1. Connect `terminum-labs/documinto` in **Terminum Cloud**.
2. Deploy with **zero required secrets** — Documinto listens on `$PORT` (`8080` by default) and passes `/healthz` immediately.
3. *(Optional)* Attach a PostgreSQL / Cloud SQL database (`DATABASE_URL`) — Documinto automatically detects it (including Cloud SQL Unix sockets `?host=/cloudsql/...`), creates its schema on first boot, and runs 100% statelessly across replicas.

### Local Docker

```bash
docker compose up -d --build
```

Or run the container directly:

```bash
docker build -t documinto .
docker run -p 8080:8080 documinto
```

Open `http://localhost:8080`, click **Launch Demo Workspace** (or register your own account), and send & sign your first PDF immediately.

### Optional Environment Variables

Everything works out of the box with zero configuration. Override any of these only if needed:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | HTTP port to listen on (automatically respects Terminum Cloud / Cloud Run `$PORT`) |
| `DATABASE_URL` | *(unset → SQLite)* | PostgreSQL or Cloud SQL Unix socket URL (`postgresql://user:pass@/db?host=/cloudsql/...`) |
| `DATA_DIR` | `./data` (`/data` in Docker) | SQLite directory when `DATABASE_URL` is unset |
| `APP_URL` | Auto-detected from headers | Explicit public URL for signing links (e.g. `https://sign.example.com`) |
| `SESSION_SECRET` | Auto-generated in DB | Custom secret for signing session cookies |
| `DISABLE_DEMO_LOGIN` | `false` | Set to `true` to hide the 1-click Demo Workspace button |
| `DISABLE_SIGNUP` | `false` | Set to `true` to disable new account registrations |
| `SMTP_HOST` | *(unset)* | Set to enable real SMTP email delivery alongside the built-in Outbox |
| `SMTP_PORT` | `587` | SMTP server port |
| `SMTP_SECURE` | `false` | Use implicit TLS (`true` for port 465) |
| `SMTP_USER` / `SMTP_PASS` | *(unset)* | Optional SMTP authentication credentials |
| `SMTP_FROM` | `Documinto <noreply@documinto.local>` | Sender header for outgoing emails |

---

## Local Development

Requires **Node.js 22.13+**.

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://localhost:8080`
- Health checks: `GET /health`, `GET /healthz`, `GET /api/health`

Production build & run:

```bash
npm run build
npm start
```

---

## Tech Stack

- **Runtime**: Node.js 22 + TypeScript
- **Server**: [Hono](https://hono.dev/) + `@hono/node-server`
- **Database**: Dual **PostgreSQL** (`pg`, Cloud SQL socket compatible) & embedded **`node:sqlite`**
- **Cryptography**: NIST FIPS 204 **ML-DSA-65** (`@noble/post-quantum`) + SHA-384 + HMAC-SHA384
- **PDF Engine**: [pdf-lib](https://pdf-lib.js.org/) + self-hosted [pdf.js](https://mozilla.github.io/pdf.js/)
- **Frontend**: React 19 + Vite + Tailwind CSS v4 + Lucide Icons
- **Email**: Built-in Outbox + optional [Nodemailer](https://nodemailer.com/)

## License

MIT — Terminum Labs
