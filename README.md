# Paas – multi-vendor local marketplace

React (Vite) frontend · FastAPI backend · PostgreSQL (SQLite for local dev)

Roles: **Super Admin**, **Shop Owner**, **Customer**. One shop per cart/order. Cash on delivery.

## Run locally
```bash
# 1. Backend  (http://localhost:8000/docs)
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env     # optional
uvicorn app.main:app --reload

# 2. Frontend (http://localhost:5173)
cd frontend
cp .env.example .env     # VITE_API_URL=http://localhost:8000
npm install
npm run dev
```
Tables and demo data are created automatically on first start.

## Demo logins
| Role | Email | Password |
|---|---|---|
| Admin | admin@paas.com | Admin@12345 |
| Shop owner (Kiran Store, Sri Fresh Mart) | kiran@paas.com | Owner@123 |
| Shop owner (Spice Garden) | anita@paas.com | Owner@123 |
| Shop owner (HealthPlus Pharmacy) | sameer@paas.com | Owner@123 |
| Customer | customer@paas.com | Customer@123 |

## Test the full workflow (5 minutes)
1. Admin → **Create shop owner** → fill form → note the temporary password.
2. Log in as that owner (private window) → **Products & prices** → add Sugar 1 KG ₹30 → change to ₹32 → Save.
3. Log in as customer → search "sugar" → compare prices → add to cart → place order.
4. Owner → bell shows new order → **Orders** → Accept → Preparing → Ready → Handed to delivery → Delivered.
5. Customer → **My orders** updates live (every 8 s). Admin → Dashboard shows revenue + commission.

Run backend tests: `cd backend && pytest`

## Deploy
**Backend on Render:** push this repo to GitHub → Render → New → Blueprint → pick the repo (uses `render.yaml`, creates Postgres + API).
Set `ADMIN_PASSWORD` when asked. Copy the API URL (e.g. https://paas-api.onrender.com).

**Frontend on Vercel:** New Project → same repo → Root Directory `frontend` → add env var `VITE_API_URL` = your Render URL → Deploy.

**Finally:** in Render set `CORS_ORIGINS` to your Vercel URL, and `SEED_DEMO=false` once you add real shops.
Note: Render free instances sleep after inactivity; first request can take ~30 s.

## Not in v1 (next steps)
Online payments (Razorpay), OTP/Google login, image uploads (use S3/Cloudinary; links work now), WebSockets (polling every 8–10 s now), delivery partners, coupons/banners, reviews, Alembic migrations.
