<div align="center">

# 📚 My Learning Hub

### Turn Islamic and academic lectures into clear, revisable study notes

**Import → Transcribe → Verify → Take notes → Revise → Memorise**

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3-000000?logo=flask&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-local--first-003B57?logo=sqlite&logoColor=white)
![Platform](https://img.shields.io/badge/Windows-ready-0078D6?logo=windows&logoColor=white)

[Quick start](#-quick-start) · [Features](#-features) · [MCP servers](#-mcp-verification--evidence-panel) · [AI providers](#-ai-providers) · [Desktop EXE](#-desktop-app--windows-installer) · [Privacy](#-privacy)

</div>

---

## ✨ Why My Learning Hub?

A long lecture is easy to hear and hard to revise. **My Learning Hub** is a **local-first academic & Islamic lecture study studio** that turns lectures into uniformly formatted notes in **English, اردو (Urdu), Roman Urdu or العربية (Arabic)**—with Quran, Hadith, and classical book references you can inspect and verify before they enter your notes. Your library, transcripts, PDF annotations, and database stay on your own computer.

```mermaid
flowchart LR
    A[🎥 YouTube or local files] --> B[📝 Transcript]
    B --> C[🔍 Quran and Hadith verification]
    C --> D[📒 Structured notes]
    D --> E[📄 PDF and Markdown export]
    D --> F[🧠 Flashcards, quiz and Hifz]
```

---

## 🚀 Quick start

### Windows (one line)

Open **PowerShell**, paste this and press Enter:

```powershell
irm https://raw.githubusercontent.com/faizanmulla6/My-Learning-Hub/main/installer/install-windows.ps1 | iex
```

It shows what it will do and asks first. Then **My Learning Hub** is on your Desktop, in the Start Menu, and listed in Windows **Apps & features**, with its own window and icon. You do not need admin rights, Git, Python, or Node.js.

- **Update:** run the same line again. Your library is kept.
- **Stop:** run **Stop My Learning Hub** from the Start Menu.
- **Remove (keeps library):**
  ```powershell
  & ([scriptblock]::Create((irm https://raw.githubusercontent.com/faizanmulla6/My-Learning-Hub/main/installer/install-windows.ps1))) -Uninstall
  ```
- **From a copy of the project:** `powershell -ExecutionPolicy Bypass -File installer\install-windows.ps1` (or double-click **`start.bat`** to run directly from the cloned folder).

The app starts with an empty library in `%LOCALAPPDATA%\My Learning Hub\library`. To bring one over from a project folder, download a backup there in **Settings → Files and backup** and restore it in the app.

<details>
<summary><b>Windows (from a cloned repo with <code>start.bat</code>)</b></summary>

1. Install [Python 3.10+](https://www.python.org/downloads/) (tick **Add to PATH**) and [Node.js](https://nodejs.org/) (LTS, only needed if `frontend/dist` is missing).
2. Clone the project:
   ```bash
   git clone https://github.com/faizanmulla6/My-Learning-Hub.git
   ```
3. Double-click **`start.bat`**. The first run installs packages and builds the app, so it needs internet.
4. The app opens at **http://127.0.0.1:5001**. A new install opens a short setup guide. Every step can be skipped and finished later in **Settings → System check**.
5. To stop the app, run **`stop_server.bat`** or close the terminal window.
</details>

### Mac (one line)

Open **Terminal**, paste this and press Return:

```bash
curl -fsSL https://raw.githubusercontent.com/faizanmulla6/My-Learning-Hub/main/installer/install-mac.sh | bash
```

It shows what it will do and asks first. Then **My Learning Hub** is in Applications, with its own window and Dock icon. You do not need Python, Node.js, Homebrew or your password.

- **Update:** run the same line again. Your library is kept.
- **Stop:** quit the app from the Dock.
- **Remove:** add `-s -- --uninstall` after `bash`. Your library stays until you delete it.
- **From a copy of the project:** `bash installer/install-mac.sh`

The app starts with an empty library, kept in `~/Library/Application Support/My Learning Hub/library`. To bring one over from a project folder, download a backup there in **Settings → Files and backup** and restore it in the app. API keys and audio or video files are only included if you tick them.

<details>
<summary><b>Manual setup (macOS / Linux)</b></summary>

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # optional

cd frontend && npm ci && npm run build && cd ..
python server/app.py
```
</details>

**Optional extras:** `ffmpeg` on PATH for audio transcription, `pip install openai-whisper` for offline transcription, and [Ollama](https://ollama.com) for free local AI notes.

---

## 🌟 Features

### 1. 🎓 Academic Courses, Playlists & Local Audio Import
- Clean **3-tier Academic hierarchy**: **Subjects → Courses → Lessons** (with auto-suggest combo boxes on import).
- Import full **YouTube playlists** (without needing a YouTube API key) with custom sequence sorting.
- Import **local audio/video courses** or **Scan Local Folder** (zero-copy in-place streaming).
- Courses **Grid / List / Roadmap** views with **course search, rename, and delete**.
- **Prev / Next lecture navigation** inside **Lecture Studio**, plus course-linked books/mutoon resources.

### 2. 🎙️ Multi-Engine Transcription & Transcript Intelligence
- **YouTube Captions** (`youtube-transcript-api`).
- **AssemblyAI** (`universal-3-5-pro` / `universal-2`, speaker labels, auto language, direct disk upload for local audio).
- **Google Gemini Audio Transcription** with live progress indicator.
- **Local OpenAI Whisper (Offline)** with percentage & ETA progress tracking.
- Transcript **search, inline edit, copy, clear**, and **WPM** stats.
- **Transcript Intelligence Panel**: chapters, summaries, sentiment, entities, and key phrases (can also be fed into AI note generation).

### 3. 📒 Structured AI Notes, Notes Settings & Typography
- **App-Controlled Structured Formatter** (`Auto-Format (App Fonts & Cards)`):
  - AI returns clean semantic JSON blocks (`title`, `overview`, `sections`, `quran`, `hadith`, `scholar`, `table`, `callout`, `definitions`, `comparisons`, `verified_references`, `key_takeaways`, `qa_list`, `unclear_points`).
  - The app applies **100% uniform fonts, sizes, colors, single-border cards, and LTR/RTL isolation** (`border-inline-start` accent bars flip automatically for Urdu/Arabic).
  - Dedicated color-coded cards: **Emerald** (Quran), **Indigo** (Hadith + grading pills: *Sahih / Hasan / Da'if / Unverified*), **Amber** (Scholar quotes), **Blue / Orange / Teal** (Callouts).
- **Settings → Notes and prompts** (no prompt editing required):
  - **Presets**: *Use best quality* and *Reset to default*.
  - **Depth** (detailed notes): `Brief` / `Standard` / `Exhaustive`.
  - **Reader level**: `Beginner` / `Intermediate` / `Advanced student`.
  - **Writing style** (detailed notes): `Bullets` / `Balanced` / `Paragraphs`.
  - **Limits**: cap **Key takeaways** and **Revision questions** (`Automatic` or fixed count, evenly spread across the entire lecture).
  - **Section toggles**: *Definitions*, *Comparison tables*, *Practical lessons*, *To memorise list*, *Mind map*, *Timestamps*.
  - **Optional second-pass completeness check**: compares draft notes line-by-line against the transcript to add missed points/quotes and fix errors.
  - **Custom instructions box** (up to 2,000 chars) applied to every set of notes.
- **Canonical Quran Text Lock**: matches Ayat by surah & ayah with exact **Uthmani Quran text** (`api.alquran.cloud`).
- **Languages**: English, **Urdu** (`اردو`), **Roman Urdu**, and **Arabic** (`العربية`).
- **Language-Wise Fonts & Exam Typography** (`Settings → Reading and fonts`): separate tabs for **English (LTR)**, **Urdu — اردو (RTL)**, **Roman Urdu (LTR)**, and **Arabic — العربية (RTL)**, covering Notes, Quran/Hadith Quotes, Books, AND Comprehensive Exam Headings/Prompts/Options/Explanations + Exam Font Sizes, with live Notes & Exam previews and offline fonts bundled in `frontend/public/fonts/`:
  - **Quran Arabic**: `Amiri Quran` (default), `Digital Khatt V1`, `KFGQPC Uthmanic HAFS`, `Scheherazade New`
  - **Hadith Arabic**: `Scheherazade New` (default), `Amiri`
  - **Urdu Body / Translation**: `Noto Naskh Arabic` (body), `Noto Nastaliq Urdu` (translations), `Jameel Noori Nastaleeq`, `Gulzar`
  - **English / Roman Urdu / Headings / References**: `Plus Jakarta Sans`, `Inter`, `Poppins`, `Source Serif 4`, `Lora`, `Merriweather`, etc.
- **Two interfaces** over the same library: **Classic** (the default, with four themes) and **Modern** (ten themes, or match the system). Switch in **Settings → Fonts & Appearance** in Classic, or **Settings → Appearance** in Modern. In both, the navigation can sit on either side, at the top, or as a taskbar. See [docs/interface.md](docs/interface.md), which also lists where each setting is, because this page uses Modern's names.
- **Detailed & Short Revision Notes** (with Mermaid mind maps).
- **Clean A4 PDF Export** matching the live layout with embedded offline fonts, page borders, and page numbers.
- **Multi-Format Export**: **Markdown (`.md`, including the Full Transcript)**, Plain Text (`.txt`), Subtitles (`.srt`, `.vtt`), `.csv`, `.json`, `.zip` bundle, and **Obsidian Vault sync**.

### 4. ✅ MCP Verification & Evidence Panel
Two-pass workflow: **Pass 1** extracts & verifies Quran Ayat, multi-Tafsir comparisons, Hadith gradings, and classical citations into SQLite so you can inspect/approve/edit them before **Pass 2** generates notes. Individual MCP feature toggles are available in **Settings**.

Built-in support for **9 pre-configured MCP servers**:

| Server | Endpoint | Purpose |
|---|---|---|
| **Qaf.ai MCP** | `https://api.qaf.ai/mcp` | Classical Arabic Islamic-heritage research |
| **Dalail.ai Tafsir MCP** | `https://tafsir.dalail.ai/mcp` | Tafsir & Asbab al-Nuzul |
| **Tafsir.net MCP** | `https://mcp.tafsir.net/mcp` | Tafsir references & scholarly explanations |
| **Khizanat Al-Maarif MCP** | `https://mcp.khizanat-almaarif.com/mcp` | Islamic knowledge & book citations |
| **Shamela Classical Library MCP** | `https://mcp.shamela.ws` | Full-text Shamela search & page reader (`shamela_find`, `shamela_find_scoped`, `shamela_open`, `shamela_open_many`) |
| **Hdith.com Hadith MCP** | `https://hdith.com/mcp` | Hadith text, references & grading |
| **Hadathna Hadith MCP** | `https://mcp.hadathana.app/mcp` | Hadith verification |
| **Context7 Tech Docs MCP** | `https://mcp.context7.com/mcp` | Technical documentation lookup |
| **DeepWiki Repo Docs MCP** | `https://mcp.deepwiki.com/mcp` | Repository documentation Q&A |

### 5. 📖 Islamic Sources Hub & Fatwa Search
- **Fatwa & Scholar Search**: curated Arabic & English scholar websites (60+ defaults) and 21 scholar YouTube channels with full Add/Edit/Disable/Delete CRUD, Google CSE pagination, zero-key DuckDuckGo fallback, and embedded video player with 1-click import to Studio.
- **Primary Sources APIs**: QuranEnc + Al-Sa'di Tafsir, HadeethEnc (`ar`/`en`/`ur`), UmmahAPI Kutub shelf, and optional IslamHouse PDF catalog.
- **Al-Maktaba al-Shamela Search**: search by Arabic phrase, book title, author, and category; open full pages inside the app; 1-click **Send to Hifz**.
- **On-Demand Offline Shamela4 Browser**: browse categories and download individual books directly into your **Books Library**.
- **Archive.org PDF Search & Import**: search Islamic PDFs, inspect file lists/sizes, and download directly into your **Books Library**.
- **One-Click Full Backup & Restore** (`BackupPanel` — optional media & API keys, securely strips `fatwa_api_keys` too).

### 6. 📚 Books Library, Turath-Style Reader & Interactive PDF Ink Reader
- Searchable shelf filtered by category (*Aqeedah, Hadith, Fiqh, Usul al-Fiqh, Tafsir, Adab, Seerah, General*), plus your **Downloaded Offline Shamela4** shelf with **6 Turath-inspired reading color themes** (White, Sepia, Parchment, Sage, Night, Emerald), TOC drawer, font zoom, and in-book Arabic search.
- Pre-seeded with foundational Islamic texts (*The Three Fundamentals*, *Al-Nawawi's Forty Hadith*, *Conditions, Pillars & Obligations of Prayer*, *Al-Waraqat*, *Etiquette of the Seeker of Knowledge*).
- Upload **English (`EN`)** and **Arabic (`AR`)** PDF editions.
- Built-in **`pdfjs-dist` PDF Ink Reader**: zoom, page navigation, EN/AR edition switcher, and **live pen/highlighter drawing** saved per book/edition/page in SQLite.

### 7. 🧠 Hifz & Mutoon Memorization Studio
- Pre-seeded with *The Three Fundamentals* and *Al-Nawawi's Forty Hadith* (trilingual `ar` / `en` / `ur` JSON schema with Quranic `references`).
- **3-Stage Active Recall**: `Read Full Text` → `Half Recall (____)` → `Hidden (Recite)` (`New` → `Read` → `Half Recall` → `Mastered`).
- **AI PDF → Mutoon JSON Converter**: convert educational PDF books into structured trilingual Mutoon JSON using your preferred schema.
- **Bulk Matn Importer**: paste Arabic texts + optional translations or upload `.txt` / `.json`.

### 8. 📝 Comprehensive Course Exams, Revision, Study Plans & Dashboard
- **Comprehensive Mastery Exams** (on every course card & course header):
  - AI generates a full-course **7-format interactive exam** (*MCQ, True/False, Fill Blank, Match Pairs, Translate/Explain, Sentence Builder, Error Spot*) from notes, transcripts, personal notes & linked books/mutoon (**video links strictly excluded**).
  - **Verify Answers with AI** with personalized **Strengths**, **Topics to Revise**, and **AI Study Advice** — full per-attempt **Exam History** saved locally with instant review.
  - Proper **RTL / LTR direction** and bidi isolation for English, Roman Urdu, Urdu (`اردو`), and Arabic (`العربية`).
- **Notes Library & Deep Search**: full-text search across generated notes with highlighted snippets.
- **Flashcards** (course-wise grid), **AI MCQ Quiz**, **Ask AI Lecture Chat**, and **Personal Notebook** (with image/PDF OCR upload).
- **AI Study Plan Generator** & **24-week Daily Study Streak Heatmap**.
- Optional **Email/Password & Google OAuth** sign-in.

---

## 🤖 AI providers

| Provider | What it needs |
|---|---|
| **ChatGPT plan** | Sign in with ChatGPT. No API key |
| **OpenRouter** | A key. Free models only, unless you allow paid ones |
| **Google Gemini**, **Groq** | A key. Both have a free tier |
| **Claude API**, **OpenAI API**, **Hugging Face**, **Ollama Cloud** | A key |
| **Amazon Bedrock** | An AWS account. AWS charges for every request |
| **Ollama**, **LM Studio**, **llama.cpp**, **vLLM** | A model running on your computer |
| **Custom server** | Any address that speaks the OpenAI chat format |

Choose one in **Settings → AI assistant**, or put keys in `.env` (copy from [`.env.example`](.env.example)). Setup for each is in [docs/providers.md](docs/providers.md).

**Use your own Claude app:** Claude Desktop and Claude Code can read your notes, transcripts and flashcards, without changing them. Connect it in **Settings → Files and backup**. See [docs/mcp-server.md](docs/mcp-server.md).

---

## 🖥️ Desktop app & Windows installer

Build a standalone Windows executable (`dist/MyLearningHub.exe`) and upgrade-safe installer (`installer/output/MyLearningHub-Setup.exe`) with Desktop shortcut, Control Panel entry, and uninstaller:

1. Run **`build_exe.bat`** (auto-detects **Inno Setup 7** or **Inno Setup 6** for the setup wizard).
2. Upgrades preserve your local `learning_hub.db`, `.env`, `.env.local`, and `uploads/`.
3. Stop background server anytime with **`stop_server.bat`**.

*Developer: Mohammed Faizan · Publisher: Cmech Droid Tech Solutions*

---

## 🛠️ Tech stack

- **Backend**: Python 3.10+, Flask 3, SQLite (`learning_hub.db`), `requests`, `youtube-transcript-api`, `yt-dlp`.
- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, `pdfjs-dist`, `mermaid`, `react-markdown`, `lucide-react`.

---

## 🗂️ Project structure

```text
My-Learning-Hub/
├── server/
│   ├── app.py              # Flask REST API, exports (MD w/ transcript, PDF, ZIP, Obsidian) & SPA server
│   ├── db.py               # SQLite schema, migrations & default seeds
│   ├── providers/          # One adapter per AI provider, see docs/providers.md
│   ├── library_mcp.py      # Lets Claude read the library, see docs/mcp-server.md
│   ├── assemblyai_cli.py   # Finds, installs and signs in to the AssemblyAI tool
│   ├── ai_service.py       # Structured JSON notes, Canonical Quran lock, Whisper/Gemini/AssemblyAI
│   ├── course_exam.py      # 7-format Comprehensive Mastery Exams, AI verification & Exam History
│   ├── fatwa_search.py     # Curated Fatwa & scholar search + YouTube channels CRUD
│   ├── primary_sources.py  # QuranEnc, Al-Sa'di Tafsir, HadeethEnc, Kutub & IslamHouse APIs
│   ├── note_prefs.py       # Notes defaults, prompt guidance & optional completeness check
│   ├── verify_service.py   # MCP Quran/Hadith/Tafsir verification & grading parser
│   ├── academic.py         # Academic 3-tier subject/course/lesson helpers
│   ├── matn_converter.py   # AI PDF → trilingual Mutoon JSON converter
│   ├── matn_sync.py        # Lecture ↔ Matn sync points
│   ├── linked_context.py   # Linked books & mutoon context builder for AI notes
│   ├── backup.py           # Local backup & restore endpoints (strips API keys cleanly)
│   └── youtube_service.py  # Playlist & transcript extraction
├── tests/
│   ├── test_core_fixes.py  # Security & core helpers
│   ├── test_providers.py   # AI providers, against stand-in servers
│   ├── test_library_mcp.py # What Claude can and cannot read
│   └── test_assemblyai_setup.py
├── frontend/
│   ├── public/fonts/       # Offline Arabic, Urdu & Quran fonts
│   └── src/
│       ├── modern/         # Only the screens and styles that differ in the Modern interface
│       ├── components/     # Classic screens, and those both interfaces share: LectureStudio, StructuredNotesView, CourseExamView, FatwaSearchTab, PrimarySourcesTab, OfflineBookReader, BooksView, PdfInkReader, HifzView, SourcesView, ErrorBoundary, etc.
│       ├── settings/       # Settings sections, saving and the interface switcher
│       ├── assistant/      # AI provider panels
│       ├── setup/          # First-run guide
│       ├── navigation/     # Side bar, top bar, taskbar, addresses
│       ├── theme/, styles/ # Themes and design tokens
│       ├── fontPrefs.ts    # Language-wise Notes & Exam font preferences & PDF CSS builder
│       ├── readerTheme.ts  # 6 Turath-inspired offline book reader palettes
│       ├── api.ts          # Frontend API client
│       └── types.ts        # Shared TypeScript types
├── desktop/                # Windows launcher & icon; mac/ holds the Mac app
├── installer/              # Windows Inno Setup script and install-mac.sh (both keep user data)
├── samples/                # Preferred trilingual Mutoon JSON template
├── uploads/                # Local uploaded audio/PDFs (gitignored)
├── .env.example            # Sample environment variables
├── requirements.txt        # Python dependencies
├── start.bat               # One-click Windows start
├── stop_server.bat         # Stop local server
└── build_exe.bat           # Build standalone .exe & Windows installer
```

---

## 🔒 Privacy

The database (`learning_hub.db`), `.env` files, `backups/`, and `uploads/` are excluded from Git. Your data is stored locally, but cloud AI, transcription, and verification services receive the content you send to them. Use local **Whisper** and **Ollama**, with verification switched off, to keep note-making completely on your machine.

## ⚠️ A note on accuracy

AI can make mistakes, especially in Arabic text, references, and Hadith gradings. Always check important points against the original sources and with a qualified scholar.

## 📜 License

Personal and educational project. Bundled fonts keep their own licenses (SIL Open Font License / KFGQPC).

<div align="center">

**If this project helps your studies, give it a ⭐**

</div>
