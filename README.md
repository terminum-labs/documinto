# Documinto

**One-click deployable open-source DocuSign & Documenso clone.**

Built for Terminum and single-container cloud platforms: **zero required secrets, zero external Postgres, zero required SMTP, zero `.p12` certificate setup, and zero native build dependencies.** Deploy the container and start signing real PDFs in under 30 seconds.

---

## Why Documinto vs. Full Documenso?

Full [Documenso](https://github.com/terminum-labs/documenso) is a powerful enterprise monorepo, but deploying it requires provisioning PostgreSQL, setting `NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`, `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, `NEXT_PUBLIC_WEBAPP_URL`, mounting a `.p12` signing certificate, and configuring an SMTP provider before your first envelope works.

**Documinto** delivers the complete DocuSign / Documenso signing experience in a single lightweight container with **zero required environment variables**:

| Requirement | Documenso | Documinto |
| --- | --- | --- |
| Required secrets / env vars | 8+ mandatory secrets | **0** (all auto-generated on first boot) |
| Database | External PostgreSQL 15 + Prisma migrations | **Built-in SQLite** (`node:sqlite`, auto-migrated) |
| Signing certificate | Manual `.p12` mount / base64 secret | **Auto-generated RSA-2048 keypair** on first boot |
| Email / SMTP | Required for invitations & verification | **Built-in Email Outbox UI + instant links** (SMTP optional) |
| File storage | Postgres base64 or S3 credentials | **Local disk storage** (`DATA_DIR/files`) |
| App URL | Required `NEXT_PUBLIC_WEBAPP_URL` | **Auto-detected** from request headers (`APP_URL` optional) |
| Build time | Heavy Turborepo monorepo (~2+ min) | **Single Vite + esbuild bundle (~10s)** |

---

## Key Features

- **Drag-and-Drop PDF Preparation Studio** — Upload any multi-page PDF (up to 20 MB) or launch 3 built-in sample agreements (*Mutual NDA*, *Consulting Services Agreement*, *Employment Offer Letter*) in one click.
- **Multi-Signer Envelopes** — Add color-coded signers & CC recipients, configure sequential signing orders, and drag/resize **Signature**, **Initials**, **Full Name**, **Email**, **Date Signed**, **Text**, and **Checkbox** fields directly on the PDF canvas.
- **Interactive Signing Room (`/sign/:token`)** — Distraction-free public signing page with progress indicator, *Next Field* auto-scroll, **Draw / Type / Upload** signature pad, and Decline flow.
- **Real PDF Flattening & Cryptographic Sealing** — Flattens all drawn/typed signatures and field values directly onto exact PDF coordinates, appends an official **Certificate of Completion & Chronological Audit Trail** page, hashes the sealed PDF (SHA-256), and signs it with the instance's RSA-2048 key.
- **Public Verification Portal (`/verify`)** — Upload any sealed PDF or enter an Envelope ID / SHA-256 hash to verify authenticity and cryptographic seal integrity.
- **Reusable Templates & Direct Signing Links (`/t/:token`)** — Save any prepared envelope as a template, reuse it for new signers, or share a public self-serve Direct Signing Link.
- **Built-in Email Outbox (`/outbox`)** — View every invitation, reminder, and completion notice right in the app with 1-click *Open Signing Link* and *Copy URL* actions — no SMTP setup needed.
- **1-Click Demo Workspace** — Try the full end-to-end flow immediately after deploy without creating an account first (can be disabled via `DISABLE_DEMO_LOGIN=true`).

---

## One-Click Deploy

### Deploy to Terminum / Docker

Point Terminum (or any Docker host, Cloud Run, Render, Railway, or Fly.io) directly at this repository. **No environment variables are required.**

```bash
docker compose up -d --build
```

Or run the container directly:

```bash
docker build -t documinto .
docker run -p 3000:3000 -v documinto_data:/data documinto
```

Open `http://localhost:3000`, click **Launch Demo Workspace** (or register your own account), and send & sign your first PDF immediately.

### Optional Environment Variables

Everything works out of the box with zero configuration. Override any of these only if needed:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port to listen on (automatically respects cloud `$PORT`) |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory for SQLite DB, PDFs, session secret, and RSA signing keys |
| `APP_URL` | Auto-detected from headers | Explicit public URL for signing links (e.g. `https://sign.example.com`) |
| `SESSION_SECRET` | Auto-generated in `DATA_DIR/.secret` | Custom secret for signing session cookies |
| `DISABLE_DEMO_LOGIN` | `false` | Set to `true` to hide the 1-click Demo Workspace button |
| `DISABLE_SIGNUP` | `false` | Set to `true` to disable new account registrations |
| `SMTP_HOST` | *(unset)* | Set to enable real SMTP email delivery alongside the built-in Outbox |
| `SMTP_PORT` | `587` | SMTP server port |
| `SMTP_SECURE` | `false` | Use implicit TLS (`true` for port 465) |
| `SMTP_USER` / `SMTP_PASS` | *(unset)* | Optional SMTP authentication credentials |
| `SMTP_FROM` | `Documinto <noreply@documinto.local>` | Sender header for outgoing emails |

---

## Local Development

Requires **Node.js 22.13+** (uses built-in `node:sqlite`).

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://localhost:3000`
- Health check endpoint: `GET /health` and `GET /api/health`

Production build & run:

```bash
npm run build
npm start
```

---

## Tech Stack

- **Runtime**: Node.js 22 + TypeScript
- **Server**: [Hono](https://hono.dev/) + `@hono/node-server`
- **Database**: Built-in `node:sqlite` (`DatabaseSync`, WAL mode)
- **PDF Engine**: [pdf-lib](https://pdf-lib.js.org/) (sealing & Certificate of Completion) + [pdf.js](https://mozilla.github.io/pdf.js/) (self-hosted canvas renderer)
- **Frontend**: React 19 + Vite + Tailwind CSS v4 + Lucide Icons
- **Email**: Built-in SQLite Outbox + optional [Nodemailer](https://nodemailer.com/)

## License

MIT — Terminum Labs
