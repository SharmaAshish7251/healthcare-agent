# Health — Clinical AI Assistant

A full-stack healthcare assistant demo: patients chat with an AI via a floating widget (or optional full-page chat), and staff manage doctors, appointments, and AI settings through an admin console. The backend uses Express, SQLite, and OpenAI-compatible APIs (cloud or local Ollama) with function calling to book appointments.

## Architecture

```mermaid
flowchart LR
  subgraph frontend ["Frontend (Vite + React)"]
    App["App.jsx — patient / admin views"]
    Widget["Widget.jsx — floating chat"]
  end
  subgraph backend ["Backend (Express)"]
    API["server.js — REST API"]
    Agent["agent.js — LLM + tools"]
    DB["db.js — SQLite"]
  end
  subgraph ai ["AI providers"]
    Ollama["Ollama :11434"]
    OpenAI["OpenAI API"]
  end
  Widget --> API
  App --> API
  API --> Agent
  API --> DB
  Agent --> DB
  Agent --> Ollama
  Agent --> OpenAI
```

| Layer | Port | Role |
|-------|------|------|
| Frontend | `5173` (Vite dev) | React UI, calls backend on same host at `:5000` |
| Backend | `5000` (configurable) | REST API, chat agent, SQLite persistence |

The frontend defaults to `http://<current-hostname>:5000/api` for local development. Set the frontend's `VITE_API_URL` environment variable to the backend origin when deploying separately; for example, on Vercel set it to `https://healthcare-agent-gj4f.onrender.com`. Redeploy the frontend after changing this variable.

## Project structure

```
healthcare-agent/
├── backend/
│   ├── server.js      # Express app and REST routes
│   ├── agent.js       # Chat completions, book_appointment tool
│   ├── db.js          # SQLite schema and default settings
│   ├── healthcare.db  # Created on first run (gitignore recommended)
│   ├── .env           # OPENAI_API_KEY, PORT (not committed)
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── App.jsx      # Patient hero/chat + admin dashboard
    │   ├── Widget.jsx   # Floating clinical assistant
    │   ├── main.jsx
    │   └── index.css    # Glassmorphism design system
    ├── index.html       # Font Awesome 6 CDN
    └── vite.config.js
```

There is no root `package.json`; install and run **backend** and **frontend** separately.

## Prerequisites

- **Node.js** 18+ (tested with Node 26)
- **npm**
- For **local AI**: [Ollama](https://ollama.com) running with a compatible model (default seed: `qwen2.5:3b`)
- For **cloud AI**: Google AI Studio API key (default provider) or OpenAI API key

## Quick start

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env   # Windows: copy .env.example .env
# Edit .env — set OPENAI_API_KEY if using cloud provider
node server.js
```

Expected log: `Healthcare Backend running on port 5000`

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173/**

### Windows notes

- Run commands from `backend/` or `frontend/`, not the repo root (no root `package.json`).
- If PowerShell blocks `npm`, use `npm.cmd run dev` or run from **cmd.exe**.

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `5000` | Backend listen port |
| `OPENAI_API_KEY` | — | OpenAI runtime key; takes precedence over the SQLite `openai_api_key` setting (also seeds it on first DB init) |
| `GOOGLE_AI_STUDIO_API_KEY` | — | Google AI Studio runtime key; takes precedence over the SQLite `google_ai_studio_api_key` setting |
| `VITE_API_URL` | `http://<current-hostname>:5000` | Frontend build-time backend origin; do not include `/api` |

Runtime AI and UI options are stored in the `settings` table and can be changed via `PATCH /api/settings` or the admin UI (where exposed).

## URLs and views

| URL | View |
|-----|------|
| `http://localhost:5173/` | **Patient** — hero landing; optional full-page chat if enabled in settings |
| `http://localhost:5173/?mode=admin` | **Admin** — doctors, appointments, system settings |

Admin is selected once from the `?mode=admin` query param (no separate auth layer in this demo).

## Features

### Patient experience

- **Floating widget** (`Widget.jsx`): always available; patient picks **Text chat** (English / Hindi) or **Voice agent** (English / Hindi). Voice mode: tap mic to dictate (Web Speech API STT), assistant replies are spoken aloud (Web Speech API TTS). Text mode: type messages; optional speaker toggle for read-aloud replies.
- **Landing page** (`App.jsx`): hero section by default; switches to inline chat when `show_main_chat` is `true` and a language is selected.
- **AI chat**: messages sent to `POST /api/chat`; assistant can book appointments via the `book_appointment` tool (handled in `agent.js`).
- **Triage**: system prompt instructs the model to advise emergency services (e.g. 911) for severe symptoms.

### Admin console

- **Doctor registry**: list, add (`name`, `specialty`, `experience`), delete.
- **Appointment registry**: last 50 appointments, cancel by id.
- **System settings** (UI):
  - `model_provider`: `google_ai_studio` (default), `openai` (cloud), `omniroute`, or `ollama` (local)
  - `show_main_chat`: `true` (interactive chat on landing) or `false` (hero only)

Additional settings exist in the database and apply to the widget but are **not** editable in the admin UI yet; update them via `PATCH /api/settings` (see [Settings keys](#settings-keys)).

### Widget appearance (database / API)

The widget reads these settings from the backend (polled every 10s with other settings):

| Key | Default | Effect |
|-----|---------|--------|
| `widget_alignment` | `right` | `left` or `right` |
| `widget_color` | `#1e3a8a` | Header background |
| `widget_offset_x` | `30` | Horizontal offset (px) |
| `widget_offset_y` | `30` | Bottom offset (px) |

Example:

```bash
curl -X PATCH http://localhost:5000/api/settings \
  -H "Content-Type: application/json" \
  -d "{\"widget_color\":\"#0f766e\",\"widget_alignment\":\"left\"}"
```

## REST API reference

Base URL: `http://localhost:5000/api`

### Health

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | `{ status, timestamp }` |

### Settings

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `GET` | `/settings` | — | All key/value settings |
| `PATCH` | `/settings` | `{ "key": "value", ... }` | Update one or more keys |

### Chat

| Method | Path | Body | Response |
|--------|------|------|----------|
| `POST` | `/chat` | `{ "messages": [{ "role", "content" }], "language": "en" \| "hi" }` | `{ "content": "..." }` |

`language` adjusts the system prompt (English-only or Hindi in Devanagari).

### Doctors

| Method | Path | Body / params |
|--------|------|----------------|
| `GET` | `/doctors` | — |
| `POST` | `/doctors` | `{ name, specialty, experience }` |
| `DELETE` | `/doctors/:id` | — |

### Appointments

| Method | Path | Body / params |
|--------|------|----------------|
| `GET` | `/appointments` | Last 50, newest first |
| `POST` | `/appointments` | `{ patient_name, appointment_date, appointment_time, reason }` — required: name, date, time |
| `DELETE` | `/appointments/:id` | — |

Appointments created by the AI use the same schema via the `book_appointment` function in `agent.js`.

## Database

SQLite file: `backend/healthcare.db` (auto-created).

### Tables

**appointments**

| Column | Type | Notes |
|--------|------|--------|
| `id` | INTEGER PK | Auto-increment |
| `patient_name` | TEXT | |
| `appointment_date` | TEXT | `YYYY-MM-DD` |
| `appointment_time` | TEXT | e.g. `10:30 AM` |
| `reason` | TEXT | |
| `status` | TEXT | Default `scheduled` |

**doctors**

| Column | Type |
|--------|------|
| `id` | INTEGER PK |
| `name` | TEXT |
| `specialty` | TEXT |
| `experience` | TEXT |

**settings**

| Column | Type |
|--------|------|
| `id` | INTEGER PK |
| `key` | TEXT UNIQUE |
| `value` | TEXT |

### Settings keys

| Key | Default | Used by |
|-----|---------|---------|
| `model_provider` | `google_ai_studio` | `agent.js` — `google_ai_studio`, `openai`, `omniroute`, or `ollama` |
| `local_model` | `qwen2.5:3b` | Ollama model name |
| `cloud_model` | `gpt-4o-mini` | OpenAI model name |
| `openai_api_key` | from `.env` on first seed | Cloud API auth |
| `google_ai_studio_model` | `gemini-3.5-flash-lite` | Google AI Studio model name |
| `google_ai_studio_api_key` | empty | Google AI Studio API auth |
| `omniroute_base_url` | `http://localhost:20128/v1` | OmniRoute API endpoint |
| `omniroute_model` | `auto/best-chat` | OmniRoute model route |
| `omniroute_api_key` | empty | OmniRoute API auth |
| `show_main_chat` | `false` | `App.jsx` landing layout |
| `widget_alignment` | `right` | `Widget.jsx` |
| `widget_color` | `#1e3a8a` | `Widget.jsx` |
| `widget_offset_x` | `30` | `Widget.jsx` |
| `widget_offset_y` | `30` | `Widget.jsx` |

Inspect settings:

```bash
cd backend
node check_db.js
```

## AI integration

`agent.js` uses the OpenAI Node SDK for both providers:

| Provider | `model_provider` | Base URL | API key |
|----------|------------------|----------|---------|
| Local | `ollama` | `http://localhost:11434/v1` | `ollama` (placeholder) |
| Cloud | `openai` | `https://api.openai.com/v1` | `settings.openai_api_key` |

**Tool:** `book_appointment` — when the model calls it, arguments are parsed and inserted into `appointments`; a confirmation message is returned (English or Hindi). No second LLM round-trip after the tool call.

**Errors surfaced to the user (examples):** auth failure (401), Ollama/memory issues, generic connectivity message.

### Configure Ollama

```bash
ollama pull qwen2.5:3b
ollama serve
```

Set `local_model` in settings to match your pulled model tag.

### Configure OpenAI

1. Set `OPENAI_API_KEY` in `backend/.env` (seeds DB on first run), or `PATCH` `openai_api_key`.
2. In admin, set **Intelligence Provider** to **Cloud (OpenAI)**.
3. Optionally set `cloud_model` via API (e.g. `gpt-4o-mini`).

## Frontend stack

- **React 19** + **Vite 8**
- **CSS**: custom variables and glassmorphism in `index.css` (no component library)
- **Icons**: Font Awesome 6 via CDN (`index.html`)
- **Build**: `npm run build` → `dist/`; preview with `npm run preview`

### Key components

| File | Responsibility |
|------|----------------|
| `App.jsx` | Routing via `?mode=admin`, admin CRUD, optional main chat, passes settings to widget |
| `Widget.jsx` | Floating bubble; Text vs Voice agent modes; STT + TTS in voice mode |
| `main.jsx` | React root |

## Scripts reference

### Backend (`backend/package.json`)

No `start` script defined; run:

```bash
node server.js
```

### Frontend (`frontend/package.json`)

| Script | Command |
|--------|---------|
| `dev` | `vite --host` |
| `build` | `vite build` |
| `preview` | `vite preview` |
| `lint` | `eslint .` |

## Security and production notes

This project is a **demo**, not production-hardened:

- Admin mode is URL-only (`?mode=admin`) — no authentication or RBAC.
- CORS is open on the backend.
- API keys live in SQLite and can be changed from the admin/API.
- Do not commit `backend/.env` or `healthcare.db`.
- Replace demo branding and add HIPAA/compliance controls before any real patient data.

## Troubleshooting

| Issue | What to check |
|-------|----------------|
| `Backend unreachable` in chat | Backend running on port 5000; firewall; frontend hostname matches machine IP |
| `npm` ENOENT at repo root | `cd backend` or `cd frontend` first |
| OpenAI 401 | `openai_api_key` in settings; provider set to `openai` |
| Ollama errors | Ollama running; model pulled; `local_model` matches `ollama list` |
| Empty appointments after chat | Model must call `book_appointment` with all required fields; check backend logs |

## License

ISC (backend `package.json`). See package metadata for frontend.
