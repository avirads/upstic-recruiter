# Upstic Recruiter
### Healthcare Compliance & Matching Agent

Built for the **Elasticsearch Agent Builder Hackathon 2026**.

A premium, Noir-themed document upload and parsing pipeline designed for high-throughput recruitment workflows. Now supports **Windows, Linux, and macOS**.

## 🚀 Key Features

- **Advanced Multi-File Uploader**: Powered by Uppy, featuring a sophisticated dark theme and drag-and-drop support.
- **Dynamic Template Selection**: Context-aware file restrictions for CV documents.
- **Real-Time Extraction Status**: Instant UI updates via Server-Sent Events (SSE) and folder-level file system observers.
- **Intelligent Parsing Pipeline**:
    - **PDF**: Custom `pdfminer.six` implementation with CID character map resolution.
    - **DOC/DOCX/RTF**: Headless LibreOffice conversion for high-fidelity text extraction.
- **LLM-Based Formatting**: Automatically formats extracted text into structured YAML data using local or cloud LLMs.
- **Interactive Activity Dashboard**:
    - **Data-Driven Table**: Fixed-layout table with multi-line word wrapping and responsive design.
    - **Management Tools**: Pagination, dynamic column sorting, and full CRUD (View Original, View Extracted, View Formatted, Delete).
- **LAN Accessible**: Server binds to 0.0.0.0, making it accessible from any device on your local network.
- **Agentic Jobs Pipeline**: Multi-source fetching (Reed, NHS), Elasticsearch indexing, Semantic + Keyword job matching, Dynamic map generation.
- **Background Checks**: Integration with HCPC, NMC, GMC registers for compliance checks.

## 📝 Submission Documentation

- **[Full Architecture](ARCHITECTURE.md)**: Deep dive into the agentic pipeline.
- **[Devpost Description](submission/DESCRIPTION.md)**: Project overview and features.
- **[Challenges & Learnings](submission/CHALLENGES.md)**: Technical hurdles overcome during development.

## 📂 Project Structure

- `src/candidates/uploader/`: Legacy Bun-based web server (integrated into main portal).
- `src/candidates/watcher/`: Background extraction and observation logic (Python).
- `src/candidates/formatter/`: LLM-based formatting service.
- `src/jobs/`: Medical jobs indexing pipeline and main recruiter portal.
- `data/uploads/`: Organized repository for uploaded documents.
- `data/extracted/`: Finalized text extraction results.
- `data/formatted/`: LLM-formatted structured data.

## 🛠️ Tech Stack

- **Backend**: Node.js (Main Portal), Bun.js (Recommended for AI Formatter)
- **Frontend**: Vanilla JS, CSS (with Glassmorphism), Uppy.js
- **Processing**: LibreOffice, pdfminer.six
- **LLM Integration**: Ollama / OpenAI compatible APIs
- **Database**: Elasticsearch (for Jobs & Candidates)
- **Monitoring**: Python `watchdog` (Cross-platform)

## � Deployment & Setup Instructions

### Prerequisites (All Platforms)
- **Runtime**: Node.js (Core), [Bun](https://bun.sh/) (Optional, recommended for AI Formatter performance)
- **Python**: Python 3.8 or newer.
- **LibreOffice**: Required for DOC/DOCX/RTF conversion.
- **Elasticsearch**: Running instance (local or clouded) for indexing logic.

### 🐧 Linux (Ubuntu/Debian)
```bash
sudo apt update
sudo apt install -y libreoffice python3-pip
```

### 🪟 Windows
1. **Install Python**: Download from [python.org](https://www.python.org/). Ensure "Add Python to PATH" is checked.
2. **Install LibreOffice**: Download and install from [libreoffice.org](https://www.libreoffice.org/).
   - The system automatically detects LibreOffice in `C:\Program Files\LibreOffice\program\soffice.exe`.
3. **Install Bun**: Run in PowerShell:
   ```powershell
   powershell -c "irm bun.sh/install.ps1 | iex"
   ```

### 🍎 macOS
```bash
brew install --cask libreoffice
brew install python
curl -fsSL https://bun.sh/install | bash
```

## 🛠️ Environment Setup

1. **Install Dependencies**:
   ```bash
   npm install
   pip install -r requirements.txt
   ```
   *Note: Ensure `dotenv` is installed in the root directory.*

2. **Configure Environment Variables**:
   - Copy `.env.example` to `.env`.
   - Update the values in `.env` with your actual credentials (Elasticsearch, Ollama URL, API keys, etc.).
   - The `.env` file is ignored by Git to protect your secrets.

3. **Install Portal Dependencies**:
   ```bash
   cd src/jobs
   npm install
   ```

## 🚀 Execution

1. **Clone the Repository**:
   ```bash
   git clone <repository-url>
   ```

2. **Start All Services (Windows)**:
   Simply run the `start.bat` file in the root directory. This will launch the application using the cross-platform Node.js controller.

3. **Start All Services (Linux/macOS)**:
   ```bash
   chmod +x start.sh
   ./start.sh
   ```
   *Note: This automatically detects your OS and uses the correct commands for Python and Bun.*

### Individual Service Execution (Manual)
If you need to run services independently:

- **Portal**: `cd src/jobs && npm start`
- **Text Extraction Watcher**: `python src/candidates/watcher/watcher.py`
- **AI Formatter**: `bun run src/candidates/formatter/formatter_watcher.js` (or `node ...` as fallback)

### Background Persistence (Production)
For production environments, use `pm2`:
```bash
pm2 start start_upstic.js --name upstic-recruiter
```

## 📂 Directories

Ensure the `data/` directory and its subdirectories (`uploads`, `extracted`, `formatted`) are writable by the application user.

## 🛡️ Security Notes
- Ensure the `UPLOAD_DIR` is not publicly accessible.
- The web interface binds to `0.0.0.0` on port `3002`. Ensure your firewall allows LAN access if needed, or use a reverse proxy for restricted access.
## ⚖️ License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
