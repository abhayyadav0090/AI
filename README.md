# NexOS: AI Productivity Workspace

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white) ![Express](https://img.shields.io/badge/Express-4.x-000000?style=flat-square&logo=express&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=flat-square&logo=mongodb&logoColor=white) ![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?style=flat-square) ![License](https://img.shields.io/badge/License-MIT-22d3ee?style=flat-square)

NexOS is a web workspace for planning your day and staying focused. It combines a Kanban board, focus timer, habit tracker, notes and analytics with **NexAI**, an assistant powered by Google Gemini that can work with your tasks, habits, focus activity and notes.

**Current source release: 5.4.1.** NexOS 5.4.1 polishes Classic Light & Enterprise Daylight themes (including Focus button hover contrast and theme-switch accent reset), fixes Enterprise 3-way merge `checks` reference aliasing so checking a habit never triggers false remote reverts, preserves right-edge 52-week `.habit-hm` scroll & colour-agnostic hatched `.hm-miss` cells, adds mobile drawer background scroll locks and scrollable 52-week Analytics heatmaps, uses relative asset paths for local static previews, and bumps Service Worker caching to `nexos-shell-v541` (`?v=5.4.1`).

**Previous release: 5.4.0.** NexOS 5.4.0 hardened cross-device Focus & security sync, introduced persistent cloud-synced timer settings (`pomodoroPrefs`), fixed `Session X of 4` cycle syncing & Enterprise fixed desktop sidebar scrolling, expanded Habit heatmaps to **52 weeks**, added security/XSS/concurrency hardening (`lib/server/` + `lib/frontend/`), and reorganized icons into `docs/icons/` and deployment templates into `deploy/`.

**Live demo:** [https://ai-aqit.onrender.com](https://ai-aqit.onrender.com)

The demo runs on a free server, so its first load after inactivity can take up to a minute.

NexOS is developed independently, with AI used as a pair-programming tool.

**Classic**

| Soft design | Glass design |
|:---:|:---:|
| ![Dashboard, Soft design](docs/screenshots/dashboard.png) | ![Dashboard, Glass design](docs/screenshots/dashboard-apple.png) |

| Focus | Habits |
|:---:|:---:|
| ![Focus timer](docs/screenshots/focus.png) | ![Habit tracker with streaks and heatmap](docs/screenshots/habits.png) |

| Notes | Insights |
|:---:|:---:|
| ![Notes with tags and pinning](docs/screenshots/notes.png) | ![Insights: focus time, task status and habit completion](docs/screenshots/insights.png) |

**Enterprise**

| Dashboard | Glass theme |
|:---:|:---:|
| ![Enterprise dashboard](docs/screenshots/enterprise-dashboard.png) | ![Enterprise dashboard, Glass theme](docs/screenshots/enterprise-apple-glass.png) |

| Theme picker with previews | Kanban sprint board |
|:---:|:---:|
| ![Enterprise theme picker](docs/screenshots/enterprise-themes.png) | ![Enterprise Kanban board](docs/screenshots/enterprise-kanban.png) |

| Timeblocking | Compact Rail |
|:---:|:---:|
| ![Enterprise timeblocking studio](docs/screenshots/enterprise-timeblocking.png) | ![Enterprise collapsed compact sidebar rail with tooltip](docs/screenshots/enterprise-sidebar-collapsed.png) |

| Settings Control Center | Study Studio |
|:---:|:---:|
| ![Enterprise Settings Control Center](docs/screenshots/enterprise-settings-center.png) | ![Study Studio workspace](docs/screenshots/study-studio.png) |

**Tasks and NexAI**

| Kanban | NexAI |
|:---:|:---:|
| ![Kanban board](docs/screenshots/kanban.png) | ![NexAI chat](docs/screenshots/nexai.png) |

| NexAI quick actions | Classic Settings Control Center |
|:---:|:---:|
| ![NexAI reply with Add 3 habits and Save as note buttons](docs/screenshots/nexai-actions.png) | ![Classic Settings Control Center](docs/screenshots/classic-settings-center.png) |

**On a phone**

| Classic, Soft design | Classic, Glass design | Enterprise | Enterprise Mobile Settings |
|:---:|:---:|:---:|:---:|
| ![Classic on a phone, Soft design](docs/screenshots/mobile.png) | ![Classic on a phone, Glass design](docs/screenshots/mobile-apple.png) | ![Enterprise on a phone](docs/screenshots/enterprise-mobile.png) | ![Enterprise Mobile Settings](docs/screenshots/enterprise-mobile-settings.png) |

**NexAI, voice and Recently deleted on a phone**

| Classic NexAI | Enterprise NexAI: file attached, mic beside it | Action Mode with a mic | Recently deleted |
|:---:|:---:|:---:|:---:|
| ![Classic NexAI on a phone](docs/screenshots/classic-nexai.png) | ![Enterprise NexAI on a phone with an attached file and a microphone button](docs/screenshots/enterprise-nexai-attach.png) | ![NexAI Action Mode with a microphone button](docs/screenshots/enterprise-action-mode.png) | ![Recently deleted page](docs/screenshots/recovery-center.png) |

*All screenshots are freshly captured from the current NexOS interface using sample workspace data (no real user accounts or personal data). Classic screenshots reflect sample workspace state, Enterprise views showcase the redesigned navigation, Settings Control Center, and adaptive workspace layout, and the Recently deleted view shows sample recovery entries.*

---

## Features

### Classic and Enterprise

- Two experiences on one account and one set of data. **Classic** (`/` and `/classic`) is the simple, focused version. **Enterprise** (`/enterprise`, `/enterprise.html`, and legacy `/redesign` / `/index-redesign.html` redirect) adds a timeblocking calendar, a focus studio with ambient sound, a richer Kanban board, analytics and a NexAI side panel.
- Switch between them from the Classic | Enterprise control in the top bar or the quick appearance menu.
- Enterprise has five themes, picked from preview cards: Glass, Daylight, Ember (the default), Cobalt Lime and Violet Orchid.

### Tasks

- Kanban board with four stages: To Do, In Progress, Review and Done.
- Drag and drop on desktop; arrow controls on phones.
- Priority levels, due dates and descriptions.
- AI helper for suggesting task descriptions.
- **Plan My Day:** build a schedule from open tasks and habits, either by priority and due date or with AI.

### Focus

- Pomodoro timer with focus, short-break and long-break modes.
- Adjustable durations, optional automatic break start and sound.
- Daily focus minutes are logged and shown in analytics.
- **Focus on a task:** each open task has a play button that moves it to In Progress and starts a focus session. When the session ends, NexOS asks whether the task is done.

### Habits

- Daily check-ins on a 7-day grid with streak counters.
- 12-week completion heatmap.
- Edit a habit (4.2.0): the ✎ button next to a habit opens an edit bar for its name, colour and goal. Enter saves, Esc cancels, and check-ins are kept.
- Per-habit stats (4.2.0): current streak, best streak (with a "personal best" mark), completion rate over the last 30 days, total check-ins, and milestone badges (7, 14, 30, 60, 100, 200 and 365 days).
- Flexible goals (4.2.0): choose "Every day" or 1 to 6 days a week. Weekly-goal habits count weeks in a row (Monday to Sunday) that reached the goal and show "n/goal this week", so rest days do not break the streak.
- Pause a habit (4.3.0): hide it from your day, stats and NexAI without losing its history. Paused habits sit in a "Paused habits" list where you can Resume or delete them. Undo is offered right away.
- Reorder (4.3.0): move a habit up or down from its edit bar (paused habits keep their place).
- Compact habit composer & custom colour picker (5.3.0): create habits from a single cohesive row on desktop/laptop (wrapping cleanly down to `320px` phones with `32px` mobile tap targets), pick from 5 curated colours, or open the interactive HSV gradient/hue/`#HEX`/EyeDropper picker popover with live preview sync.
- Habit details & since-start analytics (4.3.0–5.4.1): the `Stats` button (chart icon) toggles that habit's 52-week heatmap, since-start completed/missed metrics (`createdKey`), worst missed streak, last done, most frequent weekday and start date.
- Habit reminders (4.3.0): set a time in the edit bar and NexOS sends a push notification at that time if the habit is not done yet ("Keep your 5-day streak going: Read"). It needs notifications turned on in Settings and push configured on the server; it is skipped for paused habits, habits already done today and weekly goals already met, and is only sent within three hours of the chosen time.
- Habit summary strip (4.2.0): done today, longest current streak, 30-day rate and total check-ins across all habits.

### Notes

- Tags, pinning, search, filters and word count.
- One-click AI summary of a note.

### Analytics

- Focus time over 7, 14 or 30 days, task status split, habit completion and daily productivity score.
- Tasks completed per day and a weekly review comparing this week with last week.
- Save the weekly review as a note.

### Reminders and recovery

- Task reminders for due and overdue tasks can be turned on or off. The daily reminder time is configurable (default 09:00, India Standard Time) and applies to in-app notifications and background Web Push alerts.
- **Recently deleted:** deleted tasks, habits and notes (in Enterprise, tasks and habits) are kept in your account for 30 days, up to 30 items, and can be restored from any device. This is the Recovery Center page.

### NexAI (Google Gemini & Cloudflare Workers AI)

- Chat with saved history: open, continue and delete past conversations.
- **Multi-model task-based routing & free-tier reliability (5.2.0–5.2.1):** centralised `selectRouteForTask()` in `lib/nexai-providers.js` routes lightweight insights, summaries, and keyword expansion to fast/lite models with tight token budgets (`fast_lite`), keeps general chat on the configured order (`balanced_chat`), routes strict JSON workflows to Gemini-only chains (`structured_json`), routes coding, Study Studio Q&A, attachments, and `recall` history to reasoning-capable models (`reasoning_capable`), and handles `429`/`404`/`400` failover with per-model cooldowns and telemetry.
- **AI image generation (5.2.0):** toggle Image Mode (Classic chat bar and Enterprise full view / floating copilot), type `/image <prompt>` (or `/imagine <prompt>`), or ask naturally to generate an image via Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`). Generated images support one-tap download and regeneration inside the active session without storing base64 payloads in MongoDB.
- Each message can use a current snapshot of workspace information, including tasks, habits, focus time and notes.
- Daily AI insight on the dashboard.
- **Action Mode:** describe a goal, review proposed actions (such as creating tasks, updating tasks or creating notes), and apply only the actions you approve.
- **Day derailed (4.0.0):** a button in Classic and Enterprise for the moment a plan falls apart. Choose how much time you lost (1, 2 or 3 hours, or the rest of the day); NexAI looks at your open tasks due today or earlier and proposes which to move to tomorrow, instead of squeezing the old plan into fewer hours. You tick what to apply and approve. Only due dates change; nothing is deleted.
- **Guest sample (4.0.0):** guests cannot use NexAI, but Action Mode and Day derailed now open a scripted sample with demo tasks and the same approve/untick interface. It makes no AI call, saves nothing and ends with a Sign in button.
- **Study Studio, part 2 (4.4.0):** answers are better and there are two new tabs. **Small notebooks (up to about 80,000 characters) are sent to NexAI whole**, so a question that shares no words with your notes can still be answered; larger ones are searched, with one round of related keywords when the first search finds too little. Tap a source chip to read the passage it used. **Quiz** writes multiple-choice questions from your material (3 to 10, easy/medium/hard, optional topic), marks each answer, explains it with its page, and lets you retry the ones you missed. **Cards** makes 5 to 20 flashcards you flip and mark "Got it" or "Again". Progress in a quiz or deck is kept in the dialog only.
- **Study Studio (4.1.0):** upload a text PDF, TXT or Markdown file (up to 4 MB), then ask NexAI to explain, quiz you or solve a problem from it. The server reads the file, keeps only its text in small sections with page numbers (the original file is not stored), and finds the best sections for each question with a MongoDB text index. NexAI answers only from those sections, shows which document and page it used, and says so when the answer is not in your material. Each user can keep up to 20 documents and 1,500 sections; you can delete any document and its sections at any time. Guests see a scripted sample.
- **Voice input (3.2.0):** dictate messages, Action Mode instructions and supported task fields in Classic and Enterprise. Where available, the microphone language can be switched between English (India) and Hindi. Dictation fills the input; it does not automatically submit the message or approve an action.
- **File analysis (3.3.0):** attach up to 3 supported files, with a combined limit of 6 MB, to a main NexAI chat in Classic or Enterprise. Supported types include PDF, PNG, JPG, WEBP and supported text/code files such as TXT, MD, CSV, PY, JS and JAVA. NexAI can describe images, summarise documents and help solve assignments step by step.
- On mobile, the attachment picker can offer camera and gallery options where the browser supports them.
- Uploaded files are validated by the server and are processed for the request rather than kept as permanent workspace files. If sending fails, the draft message and selected files remain available for retry.
- **3.3.1 mobile layout:** the NexAI mobile interface groups Action Mode, New Chat, Workspace Context and Past Conversations into compact controls. Context and history open in a sheet so the chat can use more of the available screen height. Desktop layout remains unchanged by this mobile-specific adjustment.
- **3.3.1 dictation reliability:** speech recognition results are rebuilt from the current recognition session instead of blindly appending every browser result. This prevents repeated words when a browser sends progressively longer recognition results and preserves multiple phrases returned in one event.

### General

- **Guest mode:** try the app without an account. Guest data stays in the browser and NexAI is disabled.
- Google sign-in, with workspace data saved per user in MongoDB. NexOS receives the Google profile information needed for the account, such as name, email and profile picture.
- **Profile panel:** change the display name, download workspace and NexAI data, or delete the account and its NexOS data. In guest mode, download or clear the guest data on that device.
- Global search for tasks and notes (`Ctrl+K`).
- JSON backup and restore.
- Browser notifications for tasks due today or overdue (while the app is open; push reminders may also be configured separately).
- Starter data and a Getting Started checklist for new users.
- Two designs: **Soft** (rounded and tonal) and **Glass** (liquid glass), each with light, dark or match-device themes.
- **Quick-start:** a new workspace asks once what you will use NexOS for (study and exams, projects and sprints, daily routine and habits, or just exploring). The answer sets the starter data, the default focus timer and the order of the dashboard cards.
- Responsive layouts with bottom navigation on phones.
- Installable web app: a service worker caches the app shell for faster startup. API responses are not cached as app-shell content.
- A privacy page at `/privacy.html`.
- Keyboard shortcuts: `Alt+1` to `Alt+7` switch Classic views, `Ctrl+K` opens search and commands, `Ctrl+S` saves a note, `?` lists shortcuts and `Esc` closes dialogs. Enterprise supports `Alt+1` to `Alt+9`, in sidebar order (`Alt+7` Timeblocking, `Alt+8` Study Studio, `Alt+9` NexAI) and `Ctrl+\` to toggle the NexAI panel.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla JavaScript, HTML5 and CSS3; no frontend framework or build step |
| Charts | Chart.js 4 |
| Backend | Node.js 18+, Express 4 |
| Database | MongoDB Atlas with Mongoose |
| Authentication | Google Sign-In, with JWT in an httpOnly cookie |
| AI | Google Gemini API (chat, actions, insights, Study Studio) and optional Cloudflare Workers AI (image generation), called from the server |
| Study files | pdf.js (`pdfjs-dist`) reads text PDFs on the server; sections are searched with a MongoDB text index |
| Security | Helmet (CSP), CORS allow-list and express-rate-limit |
| Hosting | Render |

---

## How it works

```text
Browser (HTML, CSS, JavaScript)
   |
   |  /api/auth, /api/bootstrap, /api/state, /api/chat, /api/insights, /api/image, /api/complete, /api/study
   v
Express server  --->  MongoDB Atlas (users, saved state, chats, study documents and sections)
   |
   +--> Google Gemini API (the API key stays on the server; multi-model fallback chain)
   +--> Cloudflare Workers AI (optional CF_ACCOUNT_ID / CF_API_TOKEN stay on the server)
```

- **State:** tasks, habits, notes and timer logs are saved as one JSON document per user and synchronised after changes. The browser keeps a local copy to help protect against network interruptions.
- **Startup:** Classic and Enterprise can use `/api/bootstrap` to load account information and workspace data together, reducing separate startup requests.
- **Chats:** NexAI conversations are saved in MongoDB. Text replies are saved when produced, and generated images store a lightweight `Generated image for: "..."` marker so base64 image data never bloats MongoDB.
- **AI reliability (`lib/nexai-providers.js`):** the server routes through `GEMINI_MODEL` and the ordered `GEMINI_FALLBACK_MODELS` chain, records per-model cooldowns on `429`/`404` responses, normalizes Gemini 4 `thinkingConfig.thinkingLevel` and Gemma payloads, and retries first-token timeouts.
- **Limits:** Text AI requests are rate-limited per signed-in user at 30 per minute and 500 per day; image generation requests (`/api/image`) are limited at 6 per minute and 40 per day (set in `server.js`).
- **File handling:** supported attachments are checked by the server, subject to the chat upload limits, and are not retained as permanent user files.
- **Study Studio (4.1.0):** a study upload is read inside the request (no background queue), so a restart cannot leave a half-processed document. Only extracted text sections are stored, in their own collections and never inside the workspace document. Every study query is filtered by the user id from the login cookie.
- **Safe rendering:** user and AI text is escaped before it is placed in the page.

For detailed technical information, see [ARCHITECTURE.md](mds/ARCHITECTURE.md).

---

## Run it locally

You need Node.js 18 or newer, a MongoDB Atlas database, a Google OAuth client ID and a Gemini API key.

```bash
git clone https://github.com/abhayyadav0090/AI.git
cd AI
npm install
cp .env.example .env
# Fill in the values in .env
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

| Name | Required | Where to get it |
|---|---|---|
| `MONGO_URI` | Yes | MongoDB Atlas connection string. Use the `nexos` database name before the query string. |
| `GOOGLE_CLIENT_ID` | Yes | Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web) |
| `GEMINI_API_KEY` | Yes | [Google AI Studio](https://aistudio.google.com/apikey) |
| `JWT_SECRET` | Yes | A long, random secret string |
| `ALLOWED_ORIGINS` | Yes | Comma-separated site origins (scheme, host and port, no path), for example `https://your-app.onrender.com,http://localhost:3000`. The app's own host is always allowed. |
| `GEMINI_MODEL` | No | Primary Google Gemini model name (defaults to `gemini-3.5-flash-lite`). |
| `GEMINI_FALLBACK_MODELS` | No | Comma-separated ordered fallback models (default free-tier pool includes `gemini-3.1-flash-lite`, `gemini-4-hydrogen`, `gemini-3.6-flash`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`, `gemini-2.5-flash-lite`, `gemini-2.5-flash`; set `none` to disable). |
| `GEMINI_FALLBACK_MODEL` | No | Optional single fallback model appended after `GEMINI_FALLBACK_MODELS`. |
| `GEMINI_4_THINKING_LEVEL` | No | Reasoning level sent on Gemini 4 models (`MINIMAL`, `LOW`, `MEDIUM`, `HIGH`; defaults to `LOW`). |
| `GEMINI_FIRST_TOKEN_TIMEOUT_MS` | No | First-token failover timeout in milliseconds before switching or retrying (defaults to `15000`). |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | No | Optional Cloudflare Account ID and Workers AI API token enabling free NexAI image generation (`10,000` Neurons/day free tier). |
| `CF_IMAGE_MODEL`, `CF_IMAGE_STEPS` | No | Optional Cloudflare image model (defaults to `@cf/black-forest-labs/flux-1-schnell`) and inference steps (`1`–`8`, default `4`). |
| `PORT` | No | Defaults to `3000`. |
| `NODE_ENV` | No | `development` for local use, `production` on a server. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | No | Needed only for push reminders. Create the pair with `node scripts/generate-vapid-keys.js`. |
| `VAPID_SUBJECT` | No | Contact for push services, for example `mailto:you@example.com`. |
| `LEGACY_REDIRECTS_JSON` | No | Exact-path redirects for old URLs; see Server notes below. |

Setup notes:

- In Google Cloud Console, add your site and `http://localhost:3000` under **Authorised JavaScript origins**.
- In MongoDB Atlas, create a database user under **Database Access** with read and write access to the `nexos` database, and use that user and password in `MONGO_URI`. If the password contains characters such as `@`, `:`, `/` or `#`, URL-encode them (for example `@` becomes `%40`).
- NexOS only needs the database name (`nexos`) before the query string; the `?retryWrites=true&w=majority` suffix that Atlas adds to its connection string can stay.
- In MongoDB Atlas, configure Network Access for your hosting environment. If using `0.0.0.0/0`, understand that it allows connections from any IP; use a strong database password and appropriate database permissions.
- Never commit `.env`; it should remain excluded by `.gitignore`.

---

## Troubleshooting

| What you see | Likely cause | What to do |
|---|---|---|
| Sign-in screen says "Google sign-in is not set up on the server (GOOGLE_CLIENT_ID is missing)" | `GOOGLE_CLIENT_ID` is empty on the server | Set it in `.env` or in Render, then restart or redeploy. |
| The Google button does not appear, or Google says the origin is not allowed | Your site's address is missing from **Authorised JavaScript origins** | Add the exact address (for example `https://your-app.onrender.com`) and `http://localhost:3000` in Google Cloud Console. |
| "Sign-in is not set up on the server" after choosing an account | `JWT_SECRET` is not set | Set a long random value and restart. |
| "This origin is not allowed to use the NexOS API." (403) | The page's origin is not in `ALLOWED_ORIGINS` | Add the exact origin, with no path or trailing slash. |
| The server starts but never reaches MongoDB | Wrong `MONGO_URI`, a database user without access to `nexos`, an IP that is not allowed, or a password with special characters that is not URL-encoded | Check all four in Atlas (Database Access and Network Access) and read the server log for the connection error. |
| NexAI says it is busy or the quota is used up | The configured Gemini/Gemma models hit rate or daily limits | Wait a moment or configure fallback models in `GEMINI_FALLBACK_MODELS`. |
| Image generation says it is not configured (`503`) | `CF_ACCOUNT_ID` or `CF_API_TOKEN` is missing | Add `CF_ACCOUNT_ID` and `CF_API_TOKEN` in `.env` or Render Environment (see `deploy/render.env.example`). |
| A file is rejected as unsupported or too large | Unsupported type, more than 3 files or more than 6 MB in total | Use PDF, PNG, JPG, WEBP or a text/code file, and export Word files to PDF. |
| "Background task alerts are not configured on the server yet." | The `VAPID_*` variables are missing | Run `node scripts/generate-vapid-keys.js`, set the three `VAPID_*` variables and redeploy. |
| The first load takes up to a minute on Render | The free instance was asleep | Wait for it to wake up. |

## Deploy on Render

1. Push the project to GitHub.
2. In Render, choose **New → Blueprint** to use `render.yaml`, or create a **Web Service** with build command `npm install` and start command `npm start`.
3. Add the environment variables listed above (on an existing Render service, you can use **Environment → Add from .env** with [`deploy/render.env.example`](deploy/render.env.example) to add the new fallback and Cloudflare keys without overwriting existing secrets).
4. After the first deploy, add the Render address to **Authorised JavaScript origins** in Google Cloud Console and to `ALLOWED_ORIGINS`.
5. Before releasing, run `npm test` on the complete merged project and verify the deployed app in the target desktop and mobile browsers.

### Other ways to deploy

- **Docker:** `Dockerfile` builds the app on Node 20 Alpine. `docker-compose.yml` runs it on port 3000 with a health check at `/api/health`. It passes only the core variables, so add the `VAPID_*` variables to the file if you want push reminders.
- **Nginx:** `docker-compose.yml` also defines an optional Nginx service, started with `docker-compose --profile production up` and configured by `deploy/nginx.docker.conf`. `deploy/nginx.conf` is an example production config for a server with Nginx and Certbot SSL.
- **Vercel:** `vercel.json` sends every request to `server.js` through `@vercel/node` and includes the `public` folder.

---

## Study Studio API overview

Study Studio routes are mounted under `/api/study`. All endpoints require the signed-in user session except the Google Calendar OAuth callback. The detailed request/response schemas, limits and error codes are documented in [API.md](mds/API.md).

| Capability | Main endpoints | Purpose |
|---|---|---|
| Study material & tutor | `GET/POST /api/study/docs`, `DELETE /api/study/docs/:id`, `POST /api/study/ask`, `/quiz`, `/flashcards` | Upload and manage text-based material, ask questions, and generate quizzes or flashcards. |
| Mindmaps | `GET /api/study/mindmaps`, `GET /api/study/mindmaps/:id`, `POST /api/study/mindmaps/generate`, `POST /api/study/mindmaps`, `PUT/DELETE /api/study/mindmaps/:id` | Generate, save, retrieve, edit and delete personal study mindmaps. |
| Spaced revision | `GET/POST /api/study/reviews`, `POST /api/study/reviews/:id/rate`, `DELETE /api/study/reviews/:id` | Maintain a review queue and schedule the next review using Again/Hard/Good ratings. |
| Exam plans | `GET/POST /api/study/plans`, `GET /api/study/plans/:id/schedule`, `PATCH /api/study/plans/:id/topics/:index`, `DELETE /api/study/plans/:id` | Create exam plans, calculate study blocks, and track topic completion. |
| Calendar connection | `GET /api/study/calendar/status`, `GET /api/study/calendar/connect`, `GET /api/study/calendar/callback`, `DELETE /api/study/calendar/connection`, `POST /api/study/plans/:id/calendar/sync`, `GET /api/study/plans/:id/calendar.ics` | Connect Google Calendar through OAuth, sync plan blocks, or export an `.ics` calendar file. |

AI generation routes (`/ask`, `/quiz`, `/flashcards`, and `/mindmaps/generate`) use the per-user AI rate limits. Mindmaps are capped at 40 per user, the revision queue at 500 items, and each exam plan accepts up to 80 topics. Calendar OAuth requires the server-side Google Calendar client ID, secret and redirect URI; its signed state expires after 10 minutes.

## Project structure

```text
.
├── public/
│   ├── index.html              # Classic page structure and dialogs
│   ├── enterprise.html         # Enterprise experience (served at /enterprise)
│   ├── style.css               # Classic base layout and component styles
│   ├── design.css              # Soft and Glass designs, light/dark tokens
│   ├── enterprise.css          # Enterprise layout, theme tokens and responsive rules
│   ├── app.js                  # Classic tasks, timer, habits, notes, analytics and NexAI
│   ├── enterprise.js           # Enterprise workspace state, views, Studio, Calendar and NexAI
│   ├── sw.js                   # Service worker (app-shell cache)
│   ├── recover.html            # Recovery Center (Recently deleted)
│   ├── contact.html            # About & Contact page
│   ├── privacy.html            # Privacy page
│   └── manifest.json           # Web app manifest
├── lib/
│   ├── frontend/               # Shared browser modules (served at /lib/frontend)
│   │   ├── adaptive.js         # Adaptive workspace profiles, layout customization and Command Center
│   │   ├── attach.js           # NexAI attachment-picker/client handling
│   │   ├── chat-tasks.js       # Quick-action buttons and undo for NexAI actions
│   │   ├── derail.js           # Day derailed dialog and guest sample
│   │   ├── focus-session.js    # Shared Focus session persistence and local-day accounting
│   │   ├── habits.js           # Habit statistics, streaks and 52-week heatmaps
│   │   ├── onboarding.js       # Welcome card, Guided Product Tour and Contextual Hints
│   │   ├── push-client.js      # Browser side of push reminders
│   │   ├── study.js            # Study Studio full-viewport workspace UI
│   │   ├── ui.js               # Shared UI interactions and Classic controls
│   │   └── workspace-context.js # Shared time-scoped AI workspace context builder
│   └── server/                 # Backend Node.js service & helper modules
│       ├── attachments.js      # Server-side file validation for NexAI chat
│       ├── habit-reminders.js  # Pure habit reminder due-state evaluator
│       ├── nexai-reliability.js # Retry, fallback and auto-continuation helpers for NexAI
│       ├── nexai-providers.js  # Ordered Gemini/Gemma router, cooldowns & Cloudflare image client
│       ├── study.js            # Study Studio routes, PDF/TXT chunking, tutor, quiz & flashcards
│       ├── study-mindmap.js    # Study Studio hierarchical mindmap generator and normalizer
│       ├── study-planner.js    # Study Studio revision queue, exam planner, .ics & Calendar sync
│       └── study-reminders.js  # Due Study Studio revision push reminder helpers
├── docs/
│   ├── icons/                  # App favicons and PWA icons (served at /docs/icons)
│   └── screenshots/            # Images used in this README
├── deploy/
│   ├── nginx.conf              # Example Nginx production config
│   ├── nginx.docker.conf       # Nginx config used by Docker Compose
│   └── render.env.example      # Incremental Render environment variables template
├── scripts/                    # generate-vapid-keys.js and the regression tests run by npm test
├── mds/
│   ├── API.md                  # API reference
│   └── ARCHITECTURE.md         # Architecture, security and scaling notes
├── RELEASE-NOTES/
│   ├── RELEASE-NOTES NexOS 1.0/
│   ├── RELEASE-NOTES NexOS 2.0/
│   ├── RELEASE-NOTES NexOS 3.0/
│   ├── RELEASE-NOTES NexOS 4.0/
│   └── RELEASE-NOTES NexOS 5.0/
├── server.js                   # Express server: auth, state, chats and Gemini proxy
├── render.yaml                 # Render blueprint
├── Dockerfile                  # Container image (Node 20 Alpine)
└── docker-compose.yml          # App container, optional Nginx service
├── vercel.json                 # Vercel routing
├── .env.example                # Template for environment variables
├── render.env.example          # Incremental Render "Add from .env" template (omits existing secrets)
├── .gitignore
├── .dockerignore
├── package.json
├── package-lock.json
├── LICENSE
└── README.md
```

---

## API overview

All routes start with `/api`. Authentication is required for workspace and chat data routes; public configuration, health and authentication endpoints are exceptions. See [API.md](mds/API.md) for request shapes and error codes.

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Server status |
| GET | `/api/config` | Public settings for the sign-in button |
| POST | `/api/auth/google` | Sign in with a Google credential |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/me` | Current user |
| GET | `/api/bootstrap` | Load account information and workspace data together |
| PUT | `/api/me` | Change the display name (`{ name }`) |
| DELETE | `/api/me` | Delete NexOS workspace data (body `{ confirm: "DELETE" }`) |
| GET, PUT | `/api/state` | Load and save workspace data |
| POST | `/api/chat` | Send a NexAI message, optionally with supported attachments, and save the chat |
| GET | `/api/chats`, `/api/chats/:id` | List and open saved chats |
| DELETE | `/api/chats/:id` | Delete a chat |
| POST | `/api/complete` | One-off AI prompt (summaries, parsing) |
| POST | `/api/insights` | Grounded dashboard Live Insight backed by user tasks, focus, habits and Study Studio |
| POST | `/api/image` | Generate an image via Cloudflare Workers AI and append a lightweight marker in chat |
| GET, POST | `/api/study/docs` | List your study documents, or upload one (`{ name, data }`, base64) |
| DELETE | `/api/study/docs/:id` | Delete a study document and its sections |
| POST | `/api/study/ask` | Ask the tutor a question about your material; returns the answer and page references, or "not found" |
| POST | `/api/study/quiz` | Write a multiple-choice quiz from your material (`{ count, level, docId?, topic? }`) |
| POST | `/api/study/flashcards` | Write flashcards from your material (`{ count, docId?, topic? }`) |
| GET | `/api/push/config` | Public key the browser needs to subscribe to push reminders |
| GET, PUT | `/api/push/preferences` | Load and save reminder preferences (on/off, time, time zone) |
| POST, DELETE | `/api/push/subscribe` | Subscribe or unsubscribe this browser from push reminders |
| POST | `/api/push/test` | Send a test push notification |

---

## Security notes

- **Sign-in:** the server verifies the Google credential, then issues a JWT valid for 7 days in a cookie named `token`. The cookie is `httpOnly`, `SameSite=Lax`, and `Secure` in production or on HTTPS requests. Deleting a workspace invalidates cookies that were issued before it.
- **API origin check:** requests from another origin are refused with `403` unless the origin is in `ALLOWED_ORIGINS`. `trust proxy` is set to `1` for Render.
- **Rate limits:** 600 requests per 15 minutes per IP on `/api`, plus the per-user AI limits above. The counters live in server memory.
- **Content Security Policy** (set with Helmet in `server.js`):

| Directive | Allowed sources |
|---|---|
| `default-src`, `worker-src`, `manifest-src` | `'self'` |
| `script-src` | `'self'`, `'unsafe-inline'`, `cdn.jsdelivr.net`, `accounts.google.com` |
| `script-src-attr` | `'unsafe-inline'` |
| `style-src` | `'self'`, `'unsafe-inline'`, `fonts.googleapis.com`, `fonts.gstatic.com`, `accounts.google.com` |
| `font-src` | `'self'`, `fonts.googleapis.com`, `fonts.gstatic.com` |
| `connect-src` | `'self'`, `generativelanguage.googleapis.com`, `cdn.jsdelivr.net`, `accounts.google.com` |
| `img-src` | `'self'`, `data:`, `blob:`, `https:` |
| `frame-src` | `'self'`, `accounts.google.com` |

- **Adding an external script, style, font, image or API host:** add it to the matching directive in the `helmet` block near the top of `server.js`. Otherwise the browser blocks it, and the only sign is an error in the browser console.
- **Known weakness:** the policy allows inline scripts and inline event handlers (`'unsafe-inline'`), because the pages use them. That limits what the policy can stop, so NexOS also escapes user and AI text before showing it. The Gemini address in `connect-src` is allowed, but the browser does not call Gemini directly, so it is a candidate for removal. A stricter policy is planned as a separate release; see "Security hardening plan" in [ARCHITECTURE.md](mds/ARCHITECTURE.md).

---

## Privacy

NexOS does not use advertising or tracking scripts. In guest mode, workspace data stays in the browser and NexAI is disabled (the 4.0.0 guest sample is scripted and makes no AI request). When signed in with Google, NexOS stores account and workspace information in MongoDB Atlas. AI requests are sent to the Google Gemini API. Files attached to a NexAI chat message are processed for that request and are not kept as permanent workspace files. Study Studio keeps the extracted text of the documents you upload (not the original files) until you delete them or delete your workspace data; questions about them are sent to the Google Gemini API together with the matching text. See [Privacy](https://ai-aqit.onrender.com/privacy.html) for the full details.

---

## Creator & support

NexOS and NexAI were created by Abhay Yadav. For the official portfolio, GitHub, LinkedIn, email and support links, visit the [NexOS About & Contact page](https://ai-aqit.onrender.com/contact.html).

## Known limits

- The free Render server sleeps when idle, so the first request can be slow.
- The free Gemini quota is limited. When it runs out, NexAI may show a busy or quota message until capacity becomes available again.
- Due-date browser notifications depend on browser support and generally require NexOS to remain open. Background push delivery can be delayed if the hosting instance sleeps.
- Voice input depends on the browser's speech-recognition support and microphone permission. Support and language availability vary by browser and device; test the target phones and browsers before relying on it.
- File uploads are limited to 3 files and 6 MB combined per message. Supported files include PDF, PNG, JPG, WEBP and supported text/code formats. **DOCX is not currently supported; export Word documents to PDF first.**
- File attachments are available in the main NexAI chat. The Enterprise side-panel chat does not provide the same attachment control unless separately added.
- Files are not retained as permanent chat attachments. To ask follow-up questions about a file later, attach it again.
- Study Studio quizzes and flashcards are written by Gemini from your material, so check an answer you doubt against the source chip. Each quiz, deck or tutor answer is one Gemini call and counts toward the same per-user limits and your free Gemini quota; a keyword-search answer can use a second call. Quiz and deck progress is not saved.
- Study Studio reads text PDFs, TXT and Markdown only. Scanned PDFs (pictures of pages), DOCX and PPTX are not supported yet, and the original files are not stored. A file can be up to 4 MB (and 300 PDF pages); each user can keep 20 documents and 1,500 sections. Search matches words from your question, so a question phrased with different words than your notes may report "not found"; try the words your material uses.
- Guest mode has no NexAI; the Action Mode and Day derailed samples shown to guests are scripted demonstrations.
- Day derailed moves open tasks to tomorrow only. It does not estimate task durations, so how much it moves depends on NexAI's judgment of what you tell it you lost; always review the proposals.
- Automated script checks do not replace real browser, microphone, camera, mobile-layout or end-to-end Gemini testing.
- Rate limits are kept in server memory, so they reset when the server restarts and are not shared between instances.
- Each user's workspace is saved as one document (a save request is limited to 2 MB), and reminder checks run from a timer inside the server process every five minutes. That fits a single instance; read the scaling notes in [ARCHITECTURE.md](mds/ARCHITECTURE.md) before running more than one.

---

## Server notes

**Legacy URL redirects.** The server supports generic exact-path redirects configured through `LEGACY_REDIRECTS_JSON`. Configure redirects in Render environment variables when a legacy path needs to point elsewhere.

The delete-workspace action removes NexOS chats, study documents and sections, workspace state and NexOS push subscriptions. It intentionally retains the shared Google identity record so independently deployed apps using the same identity collection do not lose access to their own records.

---

## License

Released under the MIT License.

---

## Release history

One line per release. The linked notes have the details.

### NexOS 1.x

- **1.0** — Front-end only: Kanban board, to-do list and focus timer. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%201.0/RELEASE-NOTES-1.0.md)
- **1.1** — Google sign-in and NexAI added. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%201.0/RELEASE-NOTES-1.1.md)

### NexOS 2.x

- **2.0.1** — Daily task reminder time. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.0.1.md)
- **2.0.2** — Task reminders can be turned on or off. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.0.2.md)
- **2.1.0** — Editorial visual refresh (Ice Silver, Deep Aubergine, Marigold). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.1.0.md)
- **2.1.1** — Dashboard quick actions: Plan My Day, Ask NexAI, Action Mode. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.1.1.md)
- **2.2.0** — Google and Microsoft designs, command palette, undo for deletes, autosaving notes. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.2.0.md)
- **2.2.1** — Action Mode can be cancelled; clearer account-deletion text. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.2.1.md)
- **2.3.0** — Classic and Enterprise experiences on one account. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.3.0.md)
- **2.3.1** — Enterprise-first routing and Overgame as the default theme. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.3.1.md)
- **2.3.2** — Cloud reliability work merged, with per-user reminder time zones. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.3.2.md)
- **2.4.0** — Enterprise gets a calendar, focus studio, richer board and NexAI panel. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.4.0.md)
- **2.4.1** — Chat-not-found and greeting fixes. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.4.1.md)
- **2.4.2** — Classic | Enterprise switch in the appearance menu. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.4.2.md)
- **2.5.0** — Apple design replaces Microsoft. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.0.md)
- **2.5.1** — Phone menu fixes for Enterprise. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.1.md)
- **2.5.2** — Safer habit deletes with undo. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.2.md)
- **2.5.3** — Recently deleted, kept for 30 days. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.3.md)
- **2.5.4** — Quick-start goal picker for new workspaces. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.4.md)
- **2.5.5** — Quick-start on Enterprise, with a Your setup picker. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.5.md)
- **2.5.6** — Quick-start no longer brings back deleted starter items. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.6.md)
- **2.5.7** — Better first day, including insight in guest mode. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.7.md)
- **2.5.8** — Focus on a task from its play button. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.8.md)
- **2.5.9** — A shorter Settings page. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.5.9.md)
- **2.6.0** — Settings sections open on laptops. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%202.0/RELEASE-NOTES-2.6.0.md)

### NexOS 3.x

- **3.0.0** — Performance foundation: one startup request and leaner reads. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.0.0.md)
- **3.0.1** — Cache-first startup and lighter mobile effects. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.0.1.md)
- **3.0.2** — Scroll fixes for dialogs and views. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.0.2.md)
- **3.0.3** — Recovery Center redesign. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.0.3.md)
- **3.1.0** — Cobalt Lime theme for Enterprise. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.1.0.md)
- **3.1.1** — Faster PWA startup. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.1.1.md)
- **3.2.0** — Voice input for NexAI chat, Action Mode and Add Task. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.2.0.md)
- **3.3.0** — File upload for NexAI (PDF, images, text/code). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.0.md)
- **3.3.1** — NexAI mobile layout and repeated-word dictation fix. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.1.md)
- **3.3.2** — Mobile voice and send reliability. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.2.md)
- **3.3.3** — Enterprise NexAI page fits the phone screen; keyboard stays closed after dictation. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.3.md)
- **3.3.4** — Classic NexAI page fits the phone screen. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.4.md)
- **3.3.5** — NexAI identity, neutral theme names, Docker file refresh. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.5.md)
- **3.3.6** — Creator identity safeguards and public About / Contact page. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.6.md)
- **3.3.7** — NexAI uses a full clickable official Contact link and clearer public/private contact safeguards. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.7.md)
- **3.3.8** — Chat supports clickable Markdown and plain URLs, including safe internal links, with clearer link styling. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.8.md)
- **3.3.9** — Fixes Enterprise NexAI Markdown link rendering, including malformed nested links, while preserving safe URL handling. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.3.9.md)
- **3.4.0** — Fast local replies for simple greetings, privacy-safe timing diagnostics, fewer retry waits and stronger identity safeguards. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.0.md)
- **3.4.1** — Streamed NexAI replies in Classic and Enterprise, leaner context payloads, timing diagnostics and timezone-aware daily schedules. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.1.md)
- **3.4.2** — Faster retries and fallback for stuck NexAI requests, cached sign-in checks and leaner reads on long chats. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.2.md)
- **3.4.3** — On-demand full chat recall for earlier messages, clearer history-scope awareness and longer sign-in caching. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.3.md)
- **3.4.4** — Broader recall detection with a temporary follow-up window and honest answers about prior chat visibility. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.4.md)
- **3.4.5** — Preserves partial replies when a NexAI stream stalls and restricts chat look-back to genuine follow-ups. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.5.md)
- **3.4.6** — Matching icons for Enterprise themes and a new Violet Orchid theme. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.6.md)
- **3.4.7** — Enterprise colour preview theme cards, Ember theme rename and clean retirement of duplicate themes. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.7.md)
- **3.4.8** — Top-bar guest sign-in button on Classic mobile and refreshed blue-cyan Glass theme in Enterprise. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.8.md)
- **3.4.9** — One-tap buttons and chat commands to add NexAI-suggested tasks across Classic and Enterprise, with undo. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.4.9.md)
- **3.5.0** — One-tap buttons and commands to add NexAI-suggested habits or save replies as notes, with undo. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%203.0/RELEASE-NOTES-3.5.0.md)

---

### NexOS 4.x

- **4.0.0** — Day derailed task rescheduling for Classic and Enterprise, plus scripted Action Mode and Day derailed guest samples. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.0.0.md)
- **4.1.0** — Study Studio: upload PDF, TXT or Markdown notes for page-cited NexAI tutoring grounded in your own material. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.1.0.md)
- **4.1.1** — Redesigned Study Studio and Day derailed dialogs matching Classic and Enterprise themes, with mobile sheets and tabbed Tutor/Library views. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.1.1.md)
- **4.1.2** — Study Studio in the Classic sidebar and unified Enterprise navigation and shortcut order. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.1.2.md)
- **4.1.3** — Enterprise sidebar: the Timeblocking and Study Studio icons now use the same plain symbols as the other items. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.1.3.md)
- **4.2.0** — Habit editing, current and best streaks, 30-day completion rates, milestone badges, flexible weekly goals and summary strip. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.2.0.md)
- **4.3.0** — Pause, resume and reorder habits, per-habit 12-week heatmaps and insights, and configurable push reminders. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.3.0.md)
- **4.4.0** — Whole-material and keyword-expanded Study Studio answers, tappable source excerpts, and interactive Quiz and Cards tabs. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.4.0.md)
- **4.5.0** — Study Studio spaced-revision queue with graded intervals and exam planner with dates, study targets and checklists. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.5.0.md)
- **4.5.1** — Study Studio Calendar time-blocks, Habits streak sync, revision push alerts, automatic NexAI continuation and safer note/task actions. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.5.1.md)
- **4.6.0** — Full-viewport Study Studio in Classic and Enterprise, background scroll lock and boundary scroll-chaining isolation, browser Back/focus/navigation lifecycle, preserved NexAI continuation, note-summarization race fixes, CORS `PATCH` support and Chrome CDP regression suite. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.6.0.md)
- **4.7.0** — Native shell-integrated Study Studio with persistent sidebar/toolbar and theme parity, overdue-first Dashboard ordering, Kanban `#tag`/overdue filtering with Board/List sync, accessible Calendar and Habit modals, Pomodoro reload persistence, offline Analytics fallbacks, WCAG contrast and mobile touch-target polish. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.7.0.md)
- **4.8.0** — Pre-release backend validation and cookie/ObjectId hardening, Recovery `409` conflict retry and sanitized backup import, quota-safe storage, reconciled Enterprise focus stats, concurrent AI summarization race guard, Kanban filter empty banners, Calendar quick Focus and wrapping pills, accessible focus-trapping modals, CSS containment, and expanded runtime/CDP suites. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.8.0.md)
- **4.9.0** — Project Adaptive: shared workspace personalization engine (`Balanced`, `Deep Work`, `Study`, `Minimal` presets), dashboard widget customization, sidebar pinning/reordering/compact rail, `Ctrl+K` Global Command Center, 8-category Settings Control Center, accessibility & density tokens, Focus Mode HUD (`Alt+F`), and server-side `adaptivePrefs` validation. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.9.0.md)
- **4.9.1** — Intermediate refinement milestone: uniform SVG Enterprise navigation icons and Settings jump-hit search, refreshed NexOS brand vector/PWA icons (`maskable` 512px, Apple/favicon suite), updated documentation screenshots, Classic sidebar collapse/expand & compact-rail repairs, and reliability fixes across pinning limits, async note summarization, midnight Pomodoro rollover, and Recovery backup sanitization. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.9.1.md)
- **4.9.2** — Workspace personalization (`Balanced`, `Deep Work`, `Study`, `Minimal` profiles and Focus Mode), interactive Command Center (`Ctrl+K`), two-group nested Enterprise sidebar navigation (`Workspace` and `Productivity`) with legacy migration, unified Settings Control Center with category search, non-blocking Smart Onboarding & 6-step Guided Product Tour with Contextual Hints, refreshed vector SVG & PWA icons (`nexos-icon-maskable-512.png`), Classic/Enterprise sidebar collapse & reliability fixes, and full documentation/release alignment. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.9.2.md)
- **4.9.3** — Project Polish: deterministic chronological Recent navigation across Enterprise and Classic (with empty state, fixed 3-slot pool, Study Studio tracking, pinned-view stability, and cross-shell/cross-tab sync), unified responsive Settings Control Center card spacing and mobile header/overflow fixes across 9 viewports, repaired Classic Accent Emphasis across Google Soft and Apple Glass light/dark modes with accessible contrast and SVG/chart updates, and cross-module bug fixes across Smart Notes filters, Kanban modal/drag cleanup, live NexAI Continue parity, Undo double-tap protection, reduced-motion compliance, and Recovery backup merges. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%204.0/RELEASE-NOTES-4.9.3.md)
---

### NexOS 5.x

- **5.0.0** — Project Horizon: mobile-first UX/UI overhaul across Classic and Enterprise shells (compact greeting, NexAI quick-ask on mobile Home including Enterprise, scrollable quick actions, compact 2×2 KPI strip, primary tasks immediately above the fold, collapsible mobile onboarding guide), reversible **Edit Home & Workspace** bottom sheet with live preview (`Reset`/`Cancel`/`Done`), mobile bottom navigation active pills and keyboard/composer auto-hide guard (`mob-keyboard-open`), mobile Kanban stage switcher tabs (`All`, `To Do`, `Progress`, `Review`, `Done` with live counts), intentional removal of sidebar `Recent` UI/tracking/schema fields with backward-compatible migration of legacy persisted preferences, Study Studio & Notes mobile safe-area clearance, and desktop (`>900px` / `>768px`) workflow preservation. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.0.0.md)
- **5.1.0** — Focus Reliability & Navigation Simplification: persistent session-based Focus accounting (including pause/refresh/resume, live daily totals, stable session IDs, and local-midnight splitting), flat Classic/Enterprise sidebars without Pinned or category sections, removal of the duplicate Home Study Studio shortcut, and browser-independent Horizon Node/API checks with optional CDP gating. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.0.md)
- **5.1.1** — Habits data view refinement (two-line titles, shared Classic/Enterprise stats strip, accessible 30-day progress rail), launch-opens-Home vs reload exact-view restoration without Dashboard flash, and Focus/bridge reliability fixes. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.1.md)
- **5.1.2** — Analytics chart loading/timeout/retry and visual offline fallbacks, rounded `<select>` vertical text centering, Settings search icon centering and inline non-overlapping tips, `375px` mobile chip/tab unclipped wrapping with `32px` tap targets, and Enterprise `line-clamp` CSS compatibility. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.2.md)
- **5.1.3** — Live Insights and AI context reliability: shared time-scoped context engine (`public/workspace-context.js`) separating today/this-week/lifetime/undated task totals across timezones, complete pending habit and Study Studio lecture reporting, live streak truthfulness, authenticated `POST /api/insights` validation/self-correction/account isolation, and `nexos-shell-v51` cache invalidation. [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.3.md)
- **5.2.0** — NexAI Multi-Model Failover & Image Generation: Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell` image generation (`POST /api/image`) with Classic and Enterprise UI toggles, `/image` command and natural-language detection, safe in-session download/regeneration, and text-only `Chat` history markers; shared `lib/nexai-providers.js` ordered free-tier Gemini/Gemma failover chain (`GEMINI_FALLBACK_MODELS`) with per-model cooldowns, immediate `429`/`404`/`400` failover, and Gemini 4 `thinkingConfig.thinkingLevel` normalization; Enterprise Timeblocking fix preventing `scheduledHour: null` coercion to `00:00`; `render.env.example` incremental import template; and `nexos-shell-v52` Service Worker cache invalidation (`?v=5.2.0`). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.2.0.md)
- **5.2.1** — Task-Based AI Model Routing, Cost Optimisation & Sign-In Defaults: centralised `selectRouteForTask()` (`fast_lite`, `balanced_chat`, `structured_json`, `reasoning_capable`, `image_gen`) with task-specific `maxOutputTokens`, Gemini 4 `thinkingLevel`, Gemma exclusion for strict JSON/attachments, `90s` `/api/insights` cache for non-interactive dashboard refreshes, per-model/route latency and fallback telemetry, Sign-In primary Google button & secondary guest link hierarchy, Glass + Dark + Classic defaults for new users, and `nexos-shell-v521` Service Worker cache invalidation (`?v=5.2.1`). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.2.1.md)
- **5.3.0** — Modular Enterprise Shell, Habit Composer & Custom Colour Picker, 0ms Boot Cache: clean 3-file Enterprise split ([`enterprise.html`](public/enterprise.html) renamed from `index-redesign.html`, [`enterprise.css`](public/enterprise.css), [`enterprise.js`](public/enterprise.js) with `/index-redesign.html` `301` redirect); 5-preset palette + non-destructive `NexHabits.syncPaletteUi` + floating HSV gradient/hue/shade/`#HEX`/`EyeDropper` popover (`#nexos-habit-color-popover`); compact single-line Habit composer across Classic & Enterprise (`32px` mobile touch targets, zero horizontal overflow down to `320px`); `Stats`/`Hide` SVG button and `createdKey` since-start analytics; Classic Appearance accent dots, simplified Edit Home live preview with collapsed presets, and 0ms local pre-paint layout & mobile nav boot cache; plus `nexos-shell-v53` Service Worker cache invalidation (`?v=5.3.0`). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.3.0.md)
- **5.4.0** — Cross-Device Focus Sync, 52-Week Habit Analytics, Fixed Enterprise Sidebar & Clean Architecture: cloud-synced `pomodoroPrefs` preserving user timer durations across refreshes/devices, `Session X of 4` synced with `pomodoroLog` & `Longest Session Streak` clarity, throttled focus-tab state pull (`pullClassicStateOnFocus`), fixed Enterprise desktop sidebar, 52-week Habit heatmaps, comprehensive security/XSS/sync hardening, clean repository structure (`lib/server/`, `lib/frontend/`, `docs/icons/`, `deploy/`), and `nexos-shell-v54` Service Worker cache invalidation (`?v=5.4.0`). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.4.0.md)
- **5.4.1** — Light Mode & Daylight Polish, Habit Sync & Heatmap Fixes, Scroll Locks & Focus Hover Contrast: Classic Light & Enterprise Daylight UI overhaul with theme-switch accent reset (`'theme'`), fixed Enterprise `pickShared()` / `checks` reference aliasing preventing habit check reverts, preserved right-edge 52-week `.habit-hm` scroll & colour-agnostic hatched `.hm-miss` indicators, Daylight Focus button hover contrast fixes, mobile drawer background scroll locks, scrollable 52-week `.heatmap-grid`, relative local asset paths, and `nexos-shell-v541` Service Worker cache invalidation (`?v=5.4.1`). [Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.4.1.md)

---

## Release checks

Before publishing a release:

1. Keep the version consistent in `package.json`, `package-lock.json`, README, release notes, changelog and version-related tests.
2. Run `npm test` on the complete merged project.
3. Test Classic and Enterprise on desktop and mobile, including Soft and Glass designs.
4. Test microphone permission, long dictation, multiple recognition results and language switching on supported browsers.
5. Test attachments with valid and invalid file types, the 3-file/6-MB limits, failed uploads and image analysis.
6. Confirm Recovery Center has not changed unless the release explicitly targets it.
