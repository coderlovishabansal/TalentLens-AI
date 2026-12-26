# ReachInbox — Full-Stack Email Job Scheduler

A full-stack email scheduling application built with **Express.js and TypeScript**, **React and TypeScript**, **PostgreSQL/Prisma**, **BullMQ/Redis**, **Ethereal Email**, **Elasticsearch**, **Google OAuth**, and **Slack OAuth**.

The application schedules emails for future delivery, persists records and queue state across restarts, enforces sender-specific sending limits, and provides a dashboard for composing and tracking emails.

> **Scope:** This is a local development/demo implementation of the ReachInbox hiring assignment, not a production-deployed mailing service. Ethereal captures test messages; it does not deliver mail to real recipients.

## Features and assignment coverage

| Area | Implementation |
| --- | --- |
| Authentication | Real Google OAuth sign-in, user identity, session and logout |
| Compose | Subject, plaintext body, recipient addresses or CSV/TXT upload, start time, interval and hourly limit |
| Dashboard | Scheduled and Sent views, sender selection, basic states |
| API | Express/TypeScript endpoints for scheduling, sender management, listing and searching emails |
| Scheduling | BullMQ delayed jobs backed by Redis; **no cron jobs** |
| Storage | PostgreSQL via Prisma, one email record per recipient |
| SMTP | Ethereal test SMTP with delivery-status tracking |
| Concurrency | Configurable BullMQ worker concurrency |
| Rate limiting | Atomic Redis Lua-based per-sender minimum gap and UTC-hourly quota |
| Limit overflow | Delayed/rescheduled jobs rather than dropped jobs |
| Slack | Real OAuth connection and `chat.postMessage` on hourly limit hit; disconnection supported |
| Search | Email indexing and search API using Elasticsearch |
| Queue visibility | Authenticated Bull Board dashboard |
| Recovery | Existing delayed jobs survive restarts; manual recovery endpoint for missing queued jobs |

## Prerequisites

- Node.js **20.19+** or **22+**
- npm
- Docker Desktop with Docker Compose (for PostgreSQL, Redis and Elasticsearch)
- A Google OAuth web-client ID
- An Ethereal Email test SMTP account
- Optional for Slack alerts: a Slack app with OAuth credentials and a usable channel

## Local setup

Run these commands **from the repository root**.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create environment files. **Do not commit actual secrets.** Copy `.env.example` and adjust values for the backend and frontend. The backend loads `backend/.env`; Vite reads `frontend/.env`.

   **PowerShell (Windows):**

   ```powershell
   Copy-Item .env.example backend/.env
   Copy-Item .env.example frontend/.env
   ```

   **Bash/macOS/Linux:**

   ```bash
   cp .env.example backend/.env
   cp .env.example frontend/.env
   ```

   Set the environment variables documented in `.env.example`. In particular, configure the actual database connection string, Google OAuth client ID, Ethereal credentials, Slack settings if used, and secure signing secrets. For the frontend, configure `VITE_GOOGLE_CLIENT_ID`. Use the exact names defined by the project's `.env.example` and backend config.

3. Start infrastructure:

   ```bash
   docker compose up -d
   ```

4. Apply database migrations:

   ```bash
   npm run db:migrate
   ```

5. Start the development application:

   ```bash
   npm run dev
   ```

   The project README's intended development script starts the **API, worker and frontend** together. Alternatively, the worker can be started independently with:

   ```bash
   npm run worker -w backend
   ```

   Avoid running duplicate worker processes unintentionally while testing. Multiple workers are supported by the queue design, but make concurrency assumptions explicit.

6. Open:

   - Frontend: <http://localhost:5173>
   - API: <http://localhost:4000>
   - Bull Board: <http://localhost:4000/admin/queues> (login/session required)

### Google OAuth

Create a **Web application** OAuth client in Google Cloud Console and add `http://localhost:5173` to its authorized JavaScript origins. Set the same client ID in `GOOGLE_CLIENT_ID` (backend) and `VITE_GOOGLE_CLIENT_ID` (frontend). Configure any additional authorized origins/redirects required by your Google configuration.

### Ethereal Email

Create a test account at <https://ethereal.email/create> and set `ETHEREAL_USER` and `ETHEREAL_PASS` in `backend/.env`.

The worker uses `smtp.ethereal.email`, port `587`. Emails are captured by Ethereal rather than delivered to actual recipient inboxes. View test messages in the Ethereal mailbox or use the preview URL printed in the worker log.

### Slack OAuth and notifications

Create a Slack app, grant the scopes needed for the implementation (including `chat:write` and `channels:read`), and set its redirect URL to:

```text
http://localhost:4000/api/slack/callback
```

Configure the Slack client ID, client secret, redirect URI and state-signing secret using the environment variable names in `.env.example`. Connect Slack from the dashboard and make sure the bot is invited to the target channel. The implementation attempts to select a suitable public channel; channel availability and bot membership affect notifications. Disconnecting removes the stored connection; reconnecting uses the OAuth flow again.

## Architecture and scheduling flow

```text
React dashboard
      |
      v
Express API + Google-authenticated session
      |
      +--> PostgreSQL / Prisma (email, sender, user records)
      |
      +--> BullMQ delayed queue --> Redis persistence
                                   |
                                   v
                             BullMQ worker
                                   |
                      Atomic Redis sender gate
                      /                    \
                quota available        quota reached
                      |                    |
                 Ethereal SMTP         re-delay job
                      |                    +--> Slack rate-limit alert
               PostgreSQL status
                      |
               Elasticsearch index
```

1. The authenticated API validates the sender and request fields, then deduplicates recipient addresses within the scheduling request.
2. It persists one `Email` database row for each recipient.
3. It creates a BullMQ delayed job with `jobId` equal to the email UUID and delay derived from the requested start time plus spacing between recipients.
4. When due, a worker checks the record state and obtains an atomic, sender-specific Redis rate-limit reservation.
5. If throttled, the job is moved to a later time rather than discarded; a Slack alert is attempted once per sender per UTC hour when connected.
6. If allowed, the worker atomically transitions the record from `scheduled` to `sending` before attempting SMTP delivery.
7. Successful sends are marked `sent` with a timestamp and SMTP message ID. Definitive/uncertain failures are currently recorded as `failed`, without automatic SMTP replay.
8. Email records are indexed for search. Elasticsearch indexing failures should not cause a successfully sent email to be marked failed; reindexing is available as a repair path.

## Rate limiting and concurrency

| Setting | Example / behavior |
| --- | --- |
| `WORKER_CONCURRENCY` | `5` concurrent job processors, configurable |
| `MIN_SEND_GAP_MS` | `2000` ms minimum *attempt-start* gap for each sender |
| `DEFAULT_HOURLY_LIMIT` | `200` unless configured differently |
| `MAX_HOURLY_LIMIT` | `1000` maximum accepted user-configurable limit |

**Implementation details:** A Redis Lua script atomically checks two keys for each sender: the next allowed send time and a counter for the current UTC-aligned hour. This makes reservations safe across multiple worker instances. Jobs that cannot proceed are moved to the next allowed time or hour. The worker does not intentionally drop them when limits are reached. The minimum gap is between permitted *attempts*, not a guarantee of spacing between SMTP completion timestamps.

Rate-limit reservations happen **before** SMTP delivery, so unsuccessful attempts also consume quota. Ordering is **best-effort**, not strict FIFO when many workers compete. The sender's effective limit may be updated by the scheduling API.

**At larger scale (1,000+ recipients):** The system accepts a bounded batch and the queue can hold many delayed jobs, but the API currently inserts and enqueues records sequentially. Large-scale ingestion, throughput, strict ordering and multi-instance crash scenarios have not been formally load-tested. A transactional outbox, bulk ingestion and reconciliation workers would be appropriate production improvements.

## Restart persistence, recovery and idempotency

- **Redis** and **PostgreSQL** are configured for persistence with Docker-managed storage; BullMQ delayed jobs and email records are not reconstructed from scratch after restarting the API or worker.
- Queue jobs use each email UUID as the BullMQ job ID to limit duplicate queue entries while that job ID remains present in Redis.
- The worker checks terminal record statuses and uses an atomic PostgreSQL `scheduled -> sending` claim so two concurrent processors should not both send the same record.
- `POST /api/emails/recover` checks scheduled database records for missing queue jobs and re-enqueues them. **This is an explicit/manual repair route**, not an always-on automatic reconciliation service.
- **Exactly-once SMTP delivery is not guaranteed.** If the worker crashes after the SMTP server accepts a message but before the database records success, the record may remain `sending`. It requires manual investigation; automatically re-sending it could duplicate a delivered message.
- The current worker intentionally does **not** automatically retry SMTP failures. This is an at-most-once-oriented trade-off to avoid duplicate delivery after ambiguous outcomes. It can leave unsuccessful sends in `failed` or uncertain sends in `sending`.

### Demonstrating a restart

1. Schedule a test email for a few minutes in the future.
2. Stop the API and worker (`Ctrl+C`) **without stopping Docker services**.
3. Restart the application before the email's due time.
4. Confirm the email moves from **Scheduled** to **Sent** once the scheduled time arrives.
5. Inspect Bull Board to see the corresponding delayed/completed job.

## API overview

Most endpoints require an authenticated session. Public auth/health routes are exceptions.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/google` | Google credential login |
| GET | `/api/auth/me` | Current user |
| POST | `/api/auth/logout` | Logout |
| GET / POST | `/api/senders` | List or create/update sender identities |
| POST | `/api/emails/schedule` | Schedule a batch of emails |
| GET | `/api/emails?status=scheduled&page=1` | List email records by status |
| GET | `/api/emails/:id` | Get one email |
| POST | `/api/emails/recover` | Re-enqueue missing jobs for scheduled records |
| GET | `/api/search?q=...` | Elasticsearch-backed search |
| POST | `/api/search/reindex` | Rebuild missing search entries |
| GET | `/api/slack/connect` | Begin Slack OAuth |
| GET | `/api/slack/callback` | Handle Slack OAuth callback |
| POST | `/api/slack/disconnect` | Disconnect Slack |
| GET | `/admin/queues` | Authenticated live Bull Board |

The schedule endpoint expects a JSON body such as:

```json
{
  "senderId": "<sender-uuid>",
  "recipients": ["test1@example.com", "test2@example.com"],
  "subject": "Scheduled test",
  "body": "Hello from the scheduler.",
  "startTime": "2026-11-04T10:00:00.000Z",
  "delayMs": 2000,
  "hourlyLimit": 200
}
```

The timestamp above is an *example*; use a future date/time when testing.

## Testing performed

These scenarios were manually exercised during development; they do not replace an automated test suite:

- Google sign-in and authenticated dashboard access.
- Scheduled email delivery through Ethereal and visibility in Scheduled/Sent views.
- Restarting the API and worker while a future email was pending; it was delivered after restarting.
- Per-sender hourly limit: two emails sent and a third delayed, then automatically sent after the limit window reset.
- Independent sender quotas: another sender continued sending while the first sender was limited.
- Real Slack rate-limit message received in a test channel.
- CSV upload detected five recipient email addresses.
- Ten-email scheduling batch completed in a local concurrency test.
- Elasticsearch indexing and query tests, plus authenticated Bull Board inspection.
- Backend TypeScript and frontend Vite production builds completed successfully.

## Known limitations and trade-offs

- **Multi-sender SMTP:** Multiple logical sender identities and independent throttling are supported, but actual SMTP authentication uses one configured Ethereal account. The selected address is used for reply-to/logical ownership; separate real SMTP accounts per sender are not implemented.
- **Crash outcomes:** A row stuck in `sending` requires manual investigation. There is no fully automated crash reconciliation or guaranteed exactly-once SMTP delivery.
- **SMTP retries:** Not automatically retried, to avoid replaying emails with ambiguous acceptance outcomes.
- **Index consistency:** Elasticsearch indexing is best effort; reindex when a temporary outage causes missing documents. The dashboard's local text filtering should not be confused with the Elasticsearch search API.
- **User experience:** The composer uses plaintext email bodies; rich-formatting controls do not produce HTML email, and file uploads provide lead addresses rather than SMTP attachments. The frontend still has room for component extraction and closer Figma fidelity.
- **Security:** Slack tokens are stored in the development database without encryption at rest. Production would require secret encryption, rotation, stronger CSRF protections, OAuth state replay protection, observability, API rate limits and automated tests.
- **Operations:** Queue/DB dual-write is not fully transactional. Recovery of missing BullMQ jobs is manual. Bulk-ingestion performance and multiple-worker crash behavior are not formally proven.

## Production builds

```bash
npm run build -w backend
npm run build -w frontend
```

For an independently started backend worker after building, the original project scripts document:

```bash
npm run start:worker -w backend
```

Check `backend/package.json` for the supported production script before deployment.

## Submission

1. Create a **private GitHub repository** and grant access to **`Mitrajit`** and **`Yadav036`**.
2. Keep `.env` files and real secrets out of Git. Rotate any credentials that were exposed in screenshots or logs before granting access.
3. Record a **5-minute maximum** demo showing Google login, compose/schedule, Scheduled/Sent views, a restart and successful delivery, Bull Board, an Ethereal preview, and a real Slack rate-limit alert.
4. Include this README and disclose the limitations above.
5. Submit the repository and video links using the assignment submission form.
