# Side Hustle Trader: Technical Architecture Report

Repository review date: 2026-12-31

## 1. High-Level Overview & Tech Stack

Side Hustle Trader is a browser-based trading and account-management service. It combines public marketing pages with authenticated user dashboards for simulated or funded market calls, investments, deposits, withdrawals, referrals, notifications, and support. Administrators manage users, deposits, withdrawals, support messages, and announcements.

| Area | Technology |
| --- | --- |
| Runtime | Node.js; `package.json` declares Node `20.x` |
| Backend | JavaScript, CommonJS, Express 5 |
| Frontend | Static HTML, CSS, and browser JavaScript; no frontend framework or bundler |
| Database | SQLite through `sqlite3`; SQL is issued directly from JavaScript |
| Authentication | `express-session` cookie sessions; `bcryptjs` password hashing |
| Uploads | `multer` memory storage, with validated images written to a private directory |
| Email | Resend SDK |
| Other dependencies | `dotenv` for environment loading |
| Browser/vendor libraries | Bootstrap, jQuery, Owl Carousel, Lightbox, WOW, Font Awesome, and Google Fonts; mostly vendored or loaded from CDNs |

The primary process is `server.js`. There is no separate client build step.

## 2. Project Architecture & Directory Structure

The service uses a single-process, monolithic Express architecture rather than MVC, microservices, or a layered clean-architecture layout. `server.js` combines routing, authorization, business rules, and database orchestration. Supporting modules isolate database setup, market-data access, TRON verification, and email delivery.

| Path | Purpose |
| --- | --- |
| `server.js` | Express app, middleware, API routes, auth/session handling, and business workflows |
| `database.js` | SQLite connection, table creation, startup migrations, and optional admin bootstrap |
| `market.js` | Symbol catalog, Yahoo Finance chart requests, in-memory caches, and simulated fallback data |
| `trongrid.js` | USDT TRC-20 transaction validation and TronGrid API client |
| `mailer.js` | Resend client, HTML email layout, and notification/password-reset email templates |
| `index.html`, `about.html`, `service.html` | Public website pages |
| `login.html`, `reset-password.html` | Authentication and password-reset pages |
| `home.html`, `invest.html`, `invite.html`, `profile.html`, `admin.html` | Authenticated dashboard and management pages |
| `legal-documents.html`, `404.html` | Legal content and not-found page |
| `js/` | Browser behavior, page-specific API clients, market terminal, dialogs, and utilities |
| `css/` | Bootstrap distribution and application/authentication styles |
| `scss/` | Bootstrap SCSS source |
| `lib/` | Vendored browser libraries and assets |
| `img/` | Logos, icons, and page imagery |
| `sw.js` | Service worker for notification-click handling |
| `scratch/` | Development utility; blocked from static serving |
| `sx/` | Present but empty in the reviewed worktree |
| `.env.example`, `.gitignore`, `package.json`, `package-lock.json` | Configuration template, ignore rules, and npm manifests |

Express serves files from the repository root. Page files support extensionless URLs; legacy `.html` page URLs redirect to their extensionless paths. `/` serves the landing page, and `/settings` serves the profile page. Unknown API routes return JSON 404s; unknown browser paths return the branded 404 page.

## 3. API Endpoints & Routing

All API paths are under `/api`. Unless noted otherwise, responses are JSON: successful operations return `{ "success": true, ... }`; errors generally return `{ "error": "..." }`. Authentication failures generally use 401, authorization failures 403, validation failures 400, and server failures 500. Admin routes require an authenticated administrator.

| Method and route | Request payload / parameters | Response |
| --- | --- | --- |
| `POST /api/auth/register` | JSON: `name`, `email`, `password`; optional `referrerId` | JSON success/message; validation, duplicate email, or server error |
| `POST /api/auth/forgot-password` | JSON: `email` | Generic JSON success message whether or not an account matches |
| `POST /api/auth/reset-password` | JSON: `token`, `new_password` (minimum 8 characters) | JSON success/message; invalid or expired token error |
| `POST /api/auth/login` | JSON: `email` (also accepts username in this field), `password` | JSON success/message and `is_admin`; login errors are JSON |
| `POST /api/auth/logout` | No body required | JSON `{ success }` |
| `GET /api/auth/me` | Session cookie | JSON user record with payment methods, investments, withdrawals, and deposits |
| `GET /api/fx/usd-ghs` | No parameters | JSON `{ success, rate, fetched_at }`; may include `stale`, or return 503 |
| `GET /api/notifications` | Session cookie | JSON notification list (latest 50) and `unread_count` |
| `POST /api/notifications/read-all` | Session cookie; no body required | JSON `{ success, updated }` |
| `POST /api/notifications/:id/read` | Path `id`; session cookie | JSON `{ success }` |
| `POST /api/support/messages` | JSON: `name`, `email`, `message`; optional `subject`, `category` | JSON success/message; available to guests and signed-in users |
| `GET /api/admin/support` | Admin session | JSON `{ success, messages }` |
| `DELETE /api/admin/support` | Admin session; no body required | JSON `{ success, deleted, message }`; clears all support messages |
| `POST /api/admin/support/:id/reply` | Path `id`; JSON `reply` | JSON success/message; notifies the associated user when available |
| `POST /api/admin/notifications` | Admin session; JSON `recipient` (`all` or `user`), `title`, `message`; `user_id` when recipient is `user` | JSON sent/failed counts and message |
| `POST /api/profile/update` | Session cookie; JSON optional fields `first_name`, `last_name`, `phone`, `dob`, `country`, `nickname` | JSON success/message |
| `POST /api/payment/save` | Session cookie; JSON `method_type`, `provider`, `account_number`, `account_name`; optional `expiry_date`, `cvv` | JSON success, new `id`, and message |
| `POST /api/payment/delete/:id` | Session cookie; path `id` | JSON success/message |
| `POST /api/invest` | Session cookie; JSON `plan_name`, optional `amount` | JSON success/message; plan amount must match the configured plan |
| `POST /api/withdraw` | Session cookie; JSON `amount`; optional `payment_type` (`crypto` or `mobile_money`), `wallet_address`, `recipient_name`, `recipient_phone` | JSON success/message; creates a pending withdrawal |
| `POST /api/earnings/tick` | Session cookie; no body required | JSON amount added/message; requires an eligible investment and real daily market call |
| `GET /api/market/symbols` | No parameters | JSON `{ success, symbols }` |
| `GET /api/market/quotes` | No parameters | JSON `{ success, quotes }` |
| `GET /api/market/candles/:symbol` | Path `symbol`; optional query `interval` (`1m`, `5m`, `15m`, `1h`, `1d`; defaults to `5m`) | JSON quote metadata and candle series; 404 for unknown symbol |
| `GET /api/predictions` | Session cookie | JSON predictions, newly settled calls, and performance/capital stats |
| `POST /api/predictions` | Session cookie; JSON `symbol`, `direction` (`HIGH` or `LOW`) | JSON created prediction/message; practice calls are possible without active capital |
| `POST /api/predictions/:id/settle` | Session cookie; path `id` | JSON settled prediction/message; normally only after maturity |
| `POST /api/deposit/crypto` | Session cookie; multipart fields `amount`, optional `payment_type`, `wallet_address`, `tx_hash`, `mobile_money_number`, `exchange_rate`, `amount_ghs`; optional image file `proof` | JSON success/message, including `auto_verified` and amount for verified on-chain deposits |
| `POST /api/profile/change-password` | Session cookie; JSON `current_password`, `new_password` | JSON success/message |
| `DELETE /api/profile/account` | Session cookie; no body required | JSON success/message; deletes the account and ends the session |
| `GET /api/admin/check` | Admin session | JSON admin-verification success |
| `GET /api/admin/users` | Admin session | JSON `{ success, users }` |
| `GET /api/admin/users/:id` | Admin session; path `id` | JSON user and related payment methods, investments, withdrawals, and deposits |
| `DELETE /api/admin/users/:id` | Admin session; path `id` | JSON success/message |
| `GET /api/admin/deposits` | Admin session | JSON `{ success, deposits }` |
| `GET /api/admin/deposits/:id/proof` | Admin session; path `id` | Image file response; JSON 404 if proof is unavailable |
| `POST /api/admin/deposits/approve/:id` | Admin session; path `id` | JSON success/message; credits the user and may award a referral bonus |
| `POST /api/admin/deposits/reject/:id` | Admin session; path `id`; JSON `reason` | JSON success/message |
| `GET /api/admin/withdrawals` | Admin session | JSON `{ success, withdrawals }` |
| `POST /api/admin/withdrawals/approve/:id` | Admin session; path `id` | JSON success/message |
| `POST /api/admin/withdrawals/reject/:id` | Admin session; path `id`; JSON `reason` | JSON success/message; returns reserved balance |

Mutation routes under `/api/` are subject to the same-origin Origin/Referer check described in the security section. No separate OpenAPI/Swagger specification is present.

## 4. Data Models & Database

The service uses one local SQLite database at `database.sqlite`. `sqlite3` is used directly with SQL strings and parameter binding; there is no ORM or query builder. The database module enables SQLite foreign-key enforcement and runs table creation and compatibility migrations at startup.

| Entity/table | Main data and relationships |
| --- | --- |
| `users` | Identity, bcrypt password hash, contact/profile fields, role flag, balance/earnings, referral counters, and optional `referrer_id` |
| `payment_methods` | User-owned payment destination details; foreign key cascades on user deletion |
| `investments` | User plan, capital, daily return, yield counters, and completion dates; cascades on user deletion |
| `deposits` | User deposit amount, payment details, verification/proof metadata, status, and rejection reason; cascades on user deletion |
| `withdrawals` | User withdrawal request, destination, status, and rejection reason; cascades on user deletion |
| `stock_predictions` | User market call symbol/direction, entry/exit prices, capital, bonus, practice flag, status, and settlement times; cascades on user deletion |
| `notifications` | User notification type/content/read state; cascades on user deletion |
| `support_messages` | Guest or user support ticket, category, status, and optional reply; user deletion sets `user_id` to null |
| `password_reset_tokens` | Unique token hash, expiry, use timestamp, and user relationship; cascades on user deletion |

Balance-changing investment, deposit, withdrawal, earnings, and prediction-settlement operations use explicit SQLite transactions in important flows. A unique partial index prevents reuse of non-null deposit transaction hashes. Referral IDs are stored on `users`, but the schema does not declare a foreign-key constraint for `referrer_id`.

## 5. Authentication, Authorization & Security

- User authentication is cookie-backed server-side sessions, not JWT or OAuth. Login and registration regenerate the session ID.
- Passwords are hashed with bcrypt (`bcryptjs`, cost factor 10). Password reset tokens are generated randomly, stored as SHA-256 hashes, expire after one hour, and are consumed once.
- Sessions have an HTTP-only, `SameSite=Lax` cookie, `Secure` in production, and a two-hour idle timeout. The server tracks last activity and excludes periodic market/notification polling from extending the timeout.
- Admin privileges are represented by `users.is_admin` and checked by `isAdmin` middleware for admin API routes. The admin page itself also checks the user record.
- State-changing `/api/` requests require an Origin or Referer matching the request origin. No CORS middleware or cross-origin API policy is configured.
- Uploaded deposit proofs are restricted to JPEG, PNG, or WebP and a maximum of 5 MB. They are stored outside the public static root with generated filenames; the proof endpoint is admin-only.
- SQL calls generally use parameter binding. Public static serving blocks selected backend, database, development, and source paths.
- No rate-limiting middleware is installed; login, registration, password reset, and other public endpoints have no application-level throttling.
- `express-session` uses its default in-memory store: it is not suitable for multi-process production deployment, does not persist sessions across restarts, and is not shared across instances.

## 6. External Integrations & Background Jobs

| Integration | Use |
| --- | --- |
| Yahoo Finance chart endpoint | Market candles and quote metadata; requests have a short timeout and results are cached in process |
| TronGrid | Confirms incoming, confirmed USDT TRC-20 transfers to the configured deposit wallet; optional API key |
| Open ER API | Fetches USD-to-GHS exchange rates; in-memory cache lasts 10 minutes and stale values can be returned |
| Resend | Sends notification and password-reset emails; email delivery is disabled when the API key or sender address is missing |
| Browser/CDN services | Google Fonts, Bootstrap Icons, Font Awesome, jQuery, and other frontend libraries |

Market quotes/candles, USD/GHS rates, and notification polling use in-memory caches or browser timers. There is no Redis, message queue, webhook receiver, or cron/scheduler. Mature predictions are settled during authenticated read requests (such as account/prediction loads); daily yield is applied by the explicit `POST /api/earnings/tick` call. Yahoo Finance failures fall back to generated simulated candles.

## 7. Configuration & Environment Variables

No actual secret values are included here. `.env.example` documents only a subset of variables; the following names are read by application code.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP listener port; defaults to `3000` |
| `NODE_ENV` | Controls production cookie security and production session-secret validation |
| `SESSION_SECRET` | Signs session cookies; required when `NODE_ENV=production` |
| `RESEND_API_KEY` | Resend API credential; email sending is disabled without it |
| `MAIL_FROM` | Sender identity for Resend email |
| `ADMIN_BOOTSTRAP_PASSWORD` | Optional password used to seed the initial admin account if none exists |
| `TRONGRID_API_KEY` | Optional TronGrid API key |
| `TRONGRID_BASE_URL` | Optional TronGrid base URL; defaults to the public TronGrid API |
| `COMPANY_TRC20_WALLET` | Deposit verification destination; source includes a fallback value |
| `FX_PROVIDER_URL` | Optional exchange-rate endpoint; defaults to Open ER API |
| `ALLOW_REPEAT_CHECKINS` | Enables repeat daily check-ins and instant prediction settlement when set to `true`; should be treated as a non-production/testing switch |

`.env` and `.env.*` are ignored by Git, with `.env.example` explicitly allowed. Avoid committing secrets or real user/database data.

## 8. Deployment & CI/CD

- `package.json` declares Node `20.x` and CommonJS, but defines no `start`, build, or deployment scripts. The app is started directly with `node server.js`.
- There are no tracked Dockerfiles, Compose files, CI workflows, infrastructure-as-code manifests, or platform deployment descriptors.
- Production requires `SESSION_SECRET` and HTTPS because session cookies are marked secure in production. Express trusts one reverse-proxy hop.
- SQLite and in-memory caches/session state are local to the process. A deployment platform must provide persistent storage for the database and private proof uploads; multiple instances require shared persistent database/session infrastructure.
- `database.sqlite` is ignored, but a tracked `database.sqlite.bak` file exists in the repository; verify whether it contains real user data before distributing the repository.

## 9. Testing & Observability

- No test files or test framework are present. The npm `test` script is a placeholder that exits with “no test specified.”
- There are no configured lint, type-check, build, or coverage commands.
- Logging uses `console.log`, `console.warn`, and `console.error`; database initialization, external API failures, email failures, and selected workflow errors are logged.
- Route handlers return explicit JSON error messages for many expected failures, but error handling is implemented locally across callbacks and promises. There is no centralized Express error middleware, structured logger, metrics, tracing, or health-check endpoint.

## 10. Technical Debt & Potential Risks

1. **Sensitive payment data:** `payment_methods` stores `cvv` alongside account details, and user/admin profile responses include payment-method rows. Storing CVV is a serious payment-data compliance and breach risk; remove CVV collection/storage and review existing database copies.
2. **Tracked database backup:** `database.sqlite.bak` is tracked. Determine whether it contains personal, financial, or authentication data; remove it from the repository/history if it does.
3. **Production session storage:** The default in-memory session store is not durable or horizontally scalable. Use a shared production session store before running multiple instances.
4. **No rate limiting:** Authentication and password-reset endpoints are exposed without throttling, increasing brute-force and email-abuse risk.
5. **Admin self-delete guard:** The admin user-delete handler compares `Number(userId)` with the session user ID, while user IDs are text values generated as hex strings. The comparison may not prevent an administrator from deleting their own account.
6. **Financial/product correctness:** Returns and prediction bonuses are calculated and credited by application rules; deposits and withdrawals mix automated on-chain confirmation with manual administrator review. These flows need reconciliation, audit trails, and independent operational validation.
7. **Simulated market fallback:** If Yahoo Finance fails, generated values are returned as fallback data. Clients and operators must preserve and prominently communicate the `source` field so simulated prices are not mistaken for live market data.
8. **Migrations and startup:** Schema evolution is implemented as ad hoc startup `ALTER TABLE` operations rather than versioned migrations. Startup migrations/backfills may be difficult to coordinate across instances and should be tested against production-sized backups.
9. **Configuration drift:** `.env.example` omits several variables used by the code, including `NODE_ENV`, TronGrid settings, FX provider settings, admin bootstrap password, and the repeat-check-in flag.
10. **Automated quality gates:** There are no tests, lint rules, type checks, CI workflows, or deployment manifests. The placeholder test command can give contributors no meaningful validation.
11. **Error/observability gaps:** Nested database callbacks sometimes do not check every intermediate error, and there is no centralized error boundary, structured logging, alerting, or monitoring.
