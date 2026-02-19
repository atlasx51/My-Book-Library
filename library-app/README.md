# 📚 My Library App

A secure, full-stack personal library manager with barcode scanning, genre filtering, book suggestions, and user authentication.

---

## 🗂 Project Structure

```
library-app/
├── server/
│   ├── index.js              # Express app + all security middleware
│   ├── db/
│   │   ├── pool.js           # PostgreSQL connection pool
│   │   └── migrate.js        # DB schema setup (run once)
│   ├── middleware/
│   │   └── auth.js           # JWT verification middleware
│   └── routes/
│       ├── auth.js           # POST /api/auth/register, /login, GET /me
│       └── books.js          # Full CRUD + /stats + /suggest
├── public/
│   └── index.html            # Frontend (served by Express)
├── .env.example              # Copy to .env and fill in values
├── railway.toml              # Railway deployment config
├── render.yaml               # Render.com deployment config
└── package.json
```

---

## 🔒 Security Features

| Feature | Implementation |
|---|---|
| Password hashing | bcryptjs, cost factor 12 |
| Authentication | JWT (HS256), 7-day expiry |
| CSP headers | Helmet.js, strict policy |
| Rate limiting | 200 req/15min global; 10 req/15min on auth |
| Input validation | express-validator on all endpoints |
| SQL injection | Parameterised queries via `pg` |
| CORS | Allowlist-based, credentials-aware |
| Payload limits | 64kb max body size |
| HSTS | Enabled in production (2yr, preload) |
| XSS | CSP + output escaping in frontend |
| User isolation | All book queries scoped to `user_id` |
| Timing attacks | Constant-time bcrypt compare on login |

---

## 🚀 Deploy to Railway (Recommended — free tier available)

1. **Create account** at [railway.app](https://railway.app)

2. **New Project → Deploy from GitHub repo**
   - Push this folder to a GitHub repo first

3. **Add a PostgreSQL database**
   - Click "+ New" → Database → PostgreSQL
   - Railway auto-sets `DATABASE_URL` in your service environment

4. **Set environment variables** in your service settings:
   ```
   NODE_ENV=production
   JWT_SECRET=<run: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))">
   JWT_EXPIRES_IN=7d
   ALLOWED_ORIGIN=https://your-app.up.railway.app
   ```
   > Set `ALLOWED_ORIGIN` to your Railway app URL after first deploy.

5. **Deploy** — Railway runs `npm run db:migrate && npm start` automatically.

---

## 🚀 Deploy to Render (also free tier)

1. **Create account** at [render.com](https://render.com)
2. **New → Blueprint** → point to your repo
3. Render reads `render.yaml` and provisions the web service + PostgreSQL automatically
4. Set `ALLOWED_ORIGIN` and `JWT_SECRET` in Render's environment dashboard

---

## 💻 Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Set up environment
cp .env.example .env
# Edit .env — set DATABASE_URL to a local Postgres instance

# 3. Run migrations
npm run db:migrate

# 4. Start dev server
npm run dev

# 5. Open browser
open http://localhost:3000
```

**Need local Postgres?**
```bash
# macOS
brew install postgresql && brew services start postgresql
createdb library_db

# or use Docker
docker run -d -p 5432:5432 -e POSTGRES_DB=library_db -e POSTGRES_PASSWORD=password postgres:15
```

---

## 📡 API Reference

### Auth
| Method | Path | Body | Description |
|---|---|---|---|
| POST | `/api/auth/register` | `{username, email, password}` | Create account → returns JWT |
| POST | `/api/auth/login` | `{email, password}` | Sign in → returns JWT |
| GET  | `/api/auth/me` | — | Get current user (requires Bearer token) |

### Books (all require `Authorization: Bearer <token>`)
| Method | Path | Description |
|---|---|---|
| GET | `/api/books` | List books. Query: `?genre=&status=&search=&sort=&order=` |
| GET | `/api/books/stats` | Aggregate stats (total, read, genres, avg rating) |
| GET | `/api/books/suggest` | 3 personalised suggestions (unread-first) |
| GET | `/api/books/:id` | Single book |
| POST | `/api/books` | Add book |
| PATCH | `/api/books/:id` | Update fields |
| DELETE | `/api/books/:id` | Remove book |

### Health
| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Returns `{status:"ok"}` — used by deployment platforms |

---

## 🔑 Generating a JWT Secret

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Paste the output as your `JWT_SECRET` environment variable. Never commit it to git.
