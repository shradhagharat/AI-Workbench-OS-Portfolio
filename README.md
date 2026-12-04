# AI Workbench OS

AI Workbench OS is a local, single-user workspace for working with documents and AI. It combines cited document search, workflow automation, research with human approval, content drafting, and voice interaction in one browser interface.

**Version 1.0.0 is a portfolio MVP for a trusted computer.** FastAPI and Vite run on loopback. The API has no authentication or authorization and is unsuitable for public hosting.

## Features

| Hub | What you can do |
| --- | --- |
| Knowledge | Upload UTF-8 text or selectable-text PDFs, ask questions, and inspect verified source quotes. Question history persists locally. |
| Automation | Turn a document into a summary, key points, and action items. Review run history and coverage notices for long documents. |
| Agent | Research documents with a bounded tool set. Inspect citations and tool activity, then approve or reject the proposed Creator draft. |
| Creator | Generate, edit, and save drafts. Export the current editor text as Markdown. |
| Voice | Speak or type a prompt, edit the transcript before sending, and play back the reply in supported browsers. |
| Settings | Choose a Gemini model and test the connection without exposing the key to the frontend. |

## Architecture and stack

```mermaid
flowchart LR
    subgraph browser["Browser"]
        subgraph frontend["React frontend"]
            knowledge["Knowledge Hub"]
            automation["Automation Hub"]
            agent["Agent Hub"]
            voice["Voice Hub"]
            creator["Creator Hub"]
            settings["Settings"]
            client["Shared API client"]
            knowledge --> client
            automation --> client
            agent --> client
            voice --> client
            creator --> client
            settings --> client
        end
        speech["Web Speech APIs"]
        voice <--> speech
    end
    subgraph local["Local servers on loopback"]
        proxy["Vite same-origin /api proxy"]
        api["FastAPI backend"]
        storage[("SQLite with FTS5")]
        proxy <--> api
        api <--> storage
    end
    gemini["External Gemini API"]
    client <--> proxy
    api <-->|"Server-side HTTPS"| gemini
```

- **Frontend** uses React, TypeScript, Vite, Tailwind CSS, Lucide, and Motion. Vite forwards same-origin `/api` calls to FastAPI.
- **Backend** uses Python, FastAPI, and Uvicorn. The backend makes Gemini requests and keeps the API key on the server.
- **Storage and retrieval** use SQLite and FTS5. The database stores uploaded document contents, metadata, AI run history, drafts, and settings. FTS5 finds candidate passages, and the backend checks returned citations against those passages.
- **Voice** uses the browser's Web Speech APIs for recognition and playback. The app persists the submitted text and the reply.

## Local setup

Use Node.js 24 with npm and Python 3.13. Run these PowerShell commands from the repository root.

```powershell
npm.cmd ci
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Document storage works without credentials. If `backend/.env` does not exist, create it from the template from the repository root.

```powershell
Copy-Item backend/.env.example backend/.env
```

To enable the AI features, set `GEMINI_API_KEY` privately in `backend/.env`. Restart FastAPI after any change to the key. The default model is `gemini-3.1-flash-lite`. The Settings screen can test and save a different supported Gemini model ID.

Start FastAPI from the repository root in one PowerShell terminal.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Start Vite from the repository root in a second terminal.

```powershell
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Open [the local workbench](http://127.0.0.1:3000), then select **Settings → AI Provider → Test Connection**. A connection test sends a short prompt to Gemini and uses your project's quota.

### Preview the production build

Keep FastAPI running and use a separate terminal at the repository root.

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open [the local preview](http://127.0.0.1:4173).

## Try the six hubs

1. Open **Knowledge Hub → Add Document or Note** and upload a UTF-8 text file containing “The workshop starts Thursday at 3 PM.” Ask when it starts and inspect the citation.
2. Open **Automation Hub**, select the same document, and run the workflow. Check the summary and run history.
3. Open **Agent Hub** and ask it to research the start time and propose saving a brief. Review the citations and proposal, then approve it. Rejection leaves Creator unchanged.
4. Open **Creator Hub** to find the approved draft, or generate your own. Edit it, save the changes, and export Markdown.
5. Open **Voice Hub**, dictate a short prompt, stop listening, edit the transcript, and submit it. Use typed input if speech recognition is unavailable.
6. Open **Settings** to inspect and test the provider configuration. Restart FastAPI and reload the page to check that local records persist.

## Verification

- **Original MVP manual verification** had 43/43 reported checks pass across the six hubs.
- **Portfolio snapshot automated verification** passed all 38 tests (35 backend and 3 frontend), TypeScript checks, the production build, and `pip check`. The release-time npm audit reported zero vulnerabilities. The frontend tests cover transcript editing and recognition events.
- **Portfolio snapshot smoke testing** exercised all six hubs through Vite and FastAPI with synthetic data and stubbed Gemini responses. It also verified loopback-only listeners and persistence across an API restart.

Run the checks from the repository root.

```powershell
node --test src/services/voiceRecognition.test.mjs
npm.cmd run lint
npm.cmd run build
npm.cmd audit
.\backend\.venv\Scripts\python.exe -m pip check
Push-Location backend
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -v
Pop-Location
```

## Known limitations

- Both servers should stay on loopback. Local files, history, and settings are stored without per-user access controls.
- Uploads are limited to 10 MiB. PDFs must contain selectable text, with a limit of 200 pages. Search uses SQLite FTS5 keyword matching.
- Automation samples up to 48 passages from long documents and reports when coverage is partial.
- Gemini receives the submitted prompt and relevant text, including selected document passages or recent voice turns, depending on the hub. Speech recognition may use the browser vendor's service. Use synthetic files and prompts for demos.
- Model availability and quotas depend on your Gemini project. Speech recognition and playback depend on browser support and permissions.

The default database is `backend/data/workbench.sqlite3`. Set `WORKBENCH_DATABASE_PATH` to an absolute path in `backend/.env` to use a separate workspace. Keep local environment files, databases, uploads, and exported drafts out of Git.

