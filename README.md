# My Learning Hub

A **local-first academic & Islamic lecture study studio** built with **Python (Flask + SQLite)** and **React (Vite + TypeScript + Tailwind CSS)**.

Import YouTube playlists or offline local audio/video folders, transcribe lectures using **YouTube Captions, AssemblyAI, Google Gemini, or offline OpenAI Whisper**, verify Quran/Hadith/classical citations via **MCP servers**, generate **uniformly formatted study notes** (English, Urdu, Roman Urdu, Arabic), export clean **A4 PDFs**, study classical books with an **interactive PDF Ink Reader**, and memorize texts with a **3-stage Hifz & Mutoon trainer**.

---

## Quick Start (Windows)

1. Install Python 3.10 or newer (tick "Add to PATH"). Node.js is needed only if `frontend/dist` is missing.
2. Double-click `start.bat`. The first run installs packages, so it needs internet.
3. The browser opens at http://127.0.0.1:5001. A new install shows the setup guide.
4. To stop the app, close the terminal window.

---

## Key Features

### 1. Courses, Playlists & Local Audio Import
- Import full **YouTube playlists** (without needing a YouTube API key) with custom sequence sorting.
- Import **local audio/video courses** or **Scan Local Folder** (zero-copy in-place streaming).
- Courses Grid / List / Roadmap views with **course search, rename, and delete**.
- **Prev / Next lecture navigation** inside Lecture Studio.

### 2. Multi-Engine Transcription & Transcript Intelligence
- **YouTube Transcript Extraction** (`youtube-transcript-api`).
- **AssemblyAI** (`universal-3-5-pro` / `universal-2`, speaker labels, auto language). Direct disk upload for local audio files.
- **Google Gemini Audio Transcription** with live progress indicator.
- **Local OpenAI Whisper (Offline)** with percentage & ETA progress tracking.
- Transcript **search, inline edit, copy, clear**, and **WPM** stats.
- **Transcript Intelligence Panel**: Chapters, summaries, sentiment, entities, key phrases.

### 3. Structured AI Notes & App-Controlled Formatter
- **Structured JSON → App-Controlled Formatter** (`Auto-Format (App Fonts & Cards)`):
  - AI returns clean semantic JSON blocks (`title`, `overview`, `sections`, `quran`, `hadith`, `scholar`, `table`, `callout`, `definitions`, `comparisons`, `verified_references`, `key_takeaways`, `qa_list`, `unclear_points`).
  - The app applies **100% uniform fonts, sizes, colors, single-border cards, and RTL/LTR isolation** — no nested blockquotes or flipped mixed headings.
  - Compiles a clean Markdown copy automatically for search, Obsidian, and exports.
- **Canonical Quran Text Lock**: Automatically verifies and replaces AI-generated Quranic Arabic strings (`surah:ayah`) with exact canonical **Uthmani Quran text** (`api.alquran.cloud`).
- **Languages**: English, **Urdu** (`اردو`), **Roman Urdu**, and **Arabic** (`العربية`).
- **Custom Fonts & Languages in Settings**: 10 individual font slots with offline local fonts bundled in `frontend/public/fonts/`:
  - **Quran Arabic**: `Amiri Quran` (default), `KFGQPC Uthmanic HAFS`, `Digital Khatt V1`, `Scheherazade New`
  - **Hadith Arabic**: `Scheherazade New` (default), `Amiri`
  - **Urdu Body / Translation**: `Noto Naskh Arabic` (body), `Noto Nastaliq Urdu` (translations), `Jameel Noori Nastaleeq`, `Gulzar`
  - **English / Roman Urdu / Headings / References**: `Plus Jakarta Sans`, `Inter`, `Poppins`, `Source Serif 4`, `Lora`, `Merriweather`, etc.
- **Clean A4 PDF Export** matching the live layout with page borders, page numbers, and embedded fonts.
- **Multi-Format Export**: Markdown (`.md`), Plain Text (`.txt`), Subtitles (`.srt`, `.vtt`), `.csv`, `.json`, `.zip`.

### 4. MCP Verification & Two-Pass Verified Evidence Panel
Built-in support for **9 pre-configured MCP servers**:
| Server | Endpoint | Purpose |
|---|---|---|
| Qaf.ai MCP | `https://api.qaf.ai/mcp` | Classical Arabic Islamic-heritage research |
| Dalail.ai Tafsir MCP | `https://tafsir.dalail.ai/mcp` | Tafsir & Asbab al-Nuzul |
| Tafsir.net MCP | `https://mcp.tafsir.net/mcp` | Tafsir references & scholarly explanations |
| Khizanat Al-Maarif MCP | `https://mcp.khizanat-almaarif.com/mcp` | Islamic knowledge & book citations |
| Shamela Classical Library MCP | `https://mcp.shamela.ws` | Full-text Shamela search & page reader (`shamela_find`, `shamela_find_scoped`, `shamela_open`, `shamela_open_many`) |
| Hdith.com Hadith MCP | `https://hdith.com/mcp` | Hadith text, references & grading |
| Hadathna Hadith MCP | `https://mcp.hadathana.app/mcp` | Hadith verification |
| Context7 Tech Docs MCP | `https://mcp.context7.com/mcp` | Technical documentation lookup |
| DeepWiki Repo Docs MCP | `https://mcp.deepwiki.com/mcp` | Repository documentation Q&A |

- **Two-Pass Verified Evidence Panel**: Run Pass 1 to extract & verify Quran Ayat, multi-Tafsir comparisons, Hadith gradings, and classical citations into SQLite. Inspect/approve/edit before Pass 2 generates notes.
- **Individual MCP feature toggles** in Settings.

### 5. Islamic Sources Hub
- **Al-Maktaba al-Shamela Search**: Search by Arabic phrase, book title, author, and category; open full pages inside the app; 1-click **Send to Hifz**.
- **Archive.org PDF Search & Import**: Search Islamic PDFs, browse file lists/sizes, and download directly into your **Books Library**.
- **One-Click Full JSON Backup** (`GET /api/export`).

### 6. Books Library & Interactive PDF Ink Reader
- Searchable shelf filtered by category (*Aqeedah, Hadith, Fiqh, Usul al-Fiqh, Tafsir, Adab, Seerah, General*).
- Pre-seeded with 5 foundational Islamic texts (*The Three Fundamentals*, *Al-Nawawi's Forty Hadith*, *Conditions, Pillars & Obligations of Prayer*, *Al-Waraqat*, *Etiquette of the Seeker of Knowledge*).
- Upload **English (`EN`)** and **Arabic (`AR`)** PDF editions.
- Built-in **`pdfjs-dist` PDF Ink Reader**: zoom, page navigation, EN/AR edition switcher, and **live pen/highlighter drawing** saved per book/edition/page in SQLite.

### 7. Hifz & Mutoon Memorization Studio
- Pre-seeded with *The Three Fundamentals* and *Al-Nawawi's Forty Hadith* starter passages.
- **3-Stage Active Recall**: `Read Full Text` → `Half Recall (____)` → `Hidden (Recite)`.
- Spaced-repetition stages: `New` → `Read` → `Half Recall` → `Mastered`.
- **Bulk Matn Importer**: Paste Arabic texts + optional translations (split by blank line, single line, or custom delimiter) or upload `.txt` / `.json`.

### 8. Revision, Quizzes, Study Plans & Dashboard
- **Notes Library & Deep Search**: Full-text search across generated notes with highlighted snippets.
- **Flashcards** (course-wise grid), **AI MCQ Quiz**, **Ask AI Lecture Chat**, and **Personal Notebook** (with image/PDF OCR upload).
- **AI Study Plan Generator** & **24-week Daily Study Streak Heatmap**.
- Optional **Email/Password & Google OAuth** sign-in.

---

## Tech Stack
- **Backend**: Python 3.10+, Flask, SQLite (`learning_hub.db` created automatically on first run), `requests`, `youtube-transcript-api`, `yt-dlp`.
- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, `pdfjs-dist`, `mermaid`, `react-markdown`, `lucide-react`.

---

## Project Structure
```text
my-learning-hub/
├── server/
│   ├── app.py              # Flask REST API + SPA static server
│   ├── db.py               # SQLite schema, migrations & default seeds
│   ├── ai_service.py       # AI providers, structured JSON notes, Canonical Quran lock, Whisper/Gemini/AssemblyAI
│   ├── verify_service.py   # MCP Quran/Hadith/Tafsir verification & grading parser
│   └── youtube_service.py  # Playlist & transcript extraction
├── frontend/
│   ├── public/fonts/       # Offline Arabic, Urdu & Quran fonts (Amiri Quran, KFGQPC, Digital Khatt, Scheherazade, Noto Nastaliq, Gulzar, Jameel Noori)
│   └── src/
│       ├── components/     # LectureStudio, StructuredNotesView, BooksView, PdfInkReader, HifzView, SourcesView, SettingsView, etc.
│       ├── fontPrefs.ts    # Font slots & PDF font CSS builder
│       ├── api.ts          # Frontend API client
│       └── types.ts        # Shared TypeScript types
├── uploads/                # Local uploaded audio/PDFs (gitignored)
├── .env.example            # Sample environment variables
├── .gitignore              # Protects DB, secrets, uploads, node_modules, dist
├── requirements.txt        # Python dependencies
└── start.ps1               # Windows quick launcher
```

---

## Setup & Installation

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** & `npm`
- *(Optional)* **ffmpeg** on `PATH` (for offline Whisper / AssemblyAI audio extraction)
- *(Optional)* **Ollama** installed locally if you want 100% free local AI notes

### 1. Clone the repository
```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

### 2. Backend setup (Python)
```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```
*(Optional for offline Whisper transcription: `pip install openai-whisper`)*

### 3. Configure environment variables (optional)
Copy `.env.example` to `.env` and fill in only the keys you want to use:
```bash
cp .env.example .env
```
You can also configure AI provider API keys directly inside the app under **Settings → AI Providers**.

### 4. Frontend build
```bash
cd frontend
npm install
npm run build
cd ..
```

### 5. Run the app
```bash
python server/app.py
```
Then open **`http://127.0.0.1:5001`** in your browser.

*(On Windows, you can also run `./start.ps1` after building.)*

---

## Supported AI Providers
Configure in **Settings → AI Providers** or via `.env`:
- **Google Gemini** (`GEMINI_API_KEY`)
- **OpenAI** (`OPENAI_API_KEY`)
- **Groq** (`GROQ_API_KEY` — free tier available)
- **OpenRouter** (`OPENROUTER_API_KEY` — free models available)
- **HuggingFace Inference** (`HUGGINGFACE_API_KEY`)
- **Ollama (Local Free)** (`http://localhost:11434/v1` — e.g. `qwen2.5:7b`)
- **Ollama Cloud** (`OLLAMA_API_KEY`)
- **Custom OpenAI-compatible endpoints**

---

## Privacy & Personal Data
- This repo intentionally excludes `learning_hub.db`, `.env` / `.env.local`, `uploads/`, `frontend/node_modules/`, and `frontend/dist/` via `.gitignore`.
- Your personal database and uploaded media are created fresh locally on first startup.

---

## License
Personal / educational open-source project. External fonts retain their respective licenses (SIL Open Font License / KFGQPC).
