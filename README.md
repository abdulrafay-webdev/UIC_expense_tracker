# Usmania Islamic Center — Financial Management System

Production-ready Financial Management, Income & Expense Tracking System built for **Usmania Islamic Center**.

## Architecture & Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Recharts, Lucide Icons
- **Backend:** Python 3.13, FastAPI, SQLModel, Pydantic, Alembic, `psycopg` v3
- **Database:** Neon PostgreSQL (`NUMERIC(14,2)` monetary columns, UTC timestamps, ledger-derived balances)
- **Receipt Storage:** ImageKit (server-side authenticated & magic-byte validated uploads)
- **Authentication:** JWT in HttpOnly cookies, `bcrypt` password hashing, strict RBAC (`SUPER_ADMIN` and `EXPENSE_OPERATOR`), rate limiting, and full audit logging
- **Exports:** CSV, Excel (`.xlsx`), and PDF (`.pdf`)

## Project Structure

```text
├── backend/
│   ├── alembic/                 # Database migrations
│   ├── api/index.py             # Vercel Python serverless entrypoint
│   ├── app/
│   │   ├── api/routes/          # Auth, Dashboard, Opening Balances, Income, Persons, Expenses, Receipts, Transactions, Reports, Users, Audit Logs, Settings
│   │   ├── core/                # Config, Security (JWT/bcrypt), RBAC dependencies, Rate limiter
│   │   ├── db/                  # Engine, Session, CLI seed (`python -m app.db.seed`)
│   │   ├── models/              # Normalized SQLModel entities
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   └── services/            # Ledger math, Audit logging, ImageKit, Reports, Exports
│   ├── tests/test_api.py        # Pytest integration & security suite
│   ├── .env.example
│   ├── requirements.txt
│   └── vercel.json
└── frontend/
    ├── src/
    │   ├── app/                 # Login, Operator Panel (/operator), Super Admin Suite (/admin/*)
    │   ├── components/          # Charts, Expense Form, Receipt Uploader/Viewer, UI primitives
    │   └── lib/                 # API client, Auth context, Types, PKR formatters
    ├── .env.example
    └── vercel.json
```

## Local Development

### 1. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Edit .env with your Neon DATABASE_URL, JWT_SECRET_KEY, ImageKit keys, and SEED_ADMIN_PASSWORD
```

Run database migrations and seed the initial Super Admin:

```powershell
alembic upgrade head
python -m app.db.seed
```

Start the FastAPI server:

```powershell
uvicorn app.main:app --reload --port 8000
```

Run the backend test suite:

```powershell
pytest -v
```

### 2. Frontend Setup

```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Deployment (Vercel + Neon PostgreSQL)

1. **Neon PostgreSQL**: Create a Neon project and copy the `postgresql://...?sslmode=require` connection string. Run `alembic upgrade head` and `python -m app.db.seed` against it.
2. **Backend (Vercel)**:
   - Deploy `backend/` as a Vercel project (uses `backend/vercel.json` -> `backend/api/index.py`).
   - Set environment variables: `APP_ENV=production`, `DATABASE_URL`, `JWT_SECRET_KEY`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none` (if frontend and backend are on different domains), `CORS_ORIGINS=https://your-frontend.vercel.app`, `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`.
3. **Frontend (Vercel)**:
   - Deploy `frontend/` as a Vercel project.
   - Set `NEXT_PUBLIC_API_BASE_URL=https://your-backend.vercel.app`.

## Security Notes

- Never commit `.env` or `.env.local` files.
- `IMAGEKIT_PRIVATE_KEY` and `JWT_SECRET_KEY` are strictly server-side only.
- Expense Operators are enforced at the API layer (`403 Forbidden` on all admin/read endpoints) and receive only a minimal submission confirmation.
- Posted financial transactions are never hard-deleted; corrections use audited reversals or adjustments.
