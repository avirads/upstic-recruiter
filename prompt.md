# Project Objective: Advanced Document Parsing & Formatting

Create a high-performance document processing pipeline with the following core requirements:

1. **Uploader Interface**:
    - Use Bun for the backend and Uppy.js for the frontend.
    - Implement template-based restrictions (CV).
    - Limit individual file size to 3MB and bulk uploads to 500MB.
    - Retain original file names and organize them into subfolders based on document type (CV).

2. **Extraction Engine**:
    - Build a background watcher that detects new uploads.
    - Extract text from PDFs using `pdfminer.six` with CID character resolution.
    - Extract text from DOC, DOCX, and RTF using headless LibreOffice.
    - Store extracted results in a `data/extracted` folder.

3. **LLM Formatting Pipeline**:
    - Build a secondary watcher for extracted text files.
    - Process text using LLMs (e.g., Llama 3.1 via Ollama) to generate structured information.
    - Store formatted results in a `data/formatted` folder.

4. **Monitoring Dashboard**:
    - Real-time status tracking via Server-Sent Events (SSE).
    - Features: Pagination, sorting, file deletion, and direct links to original/extracted/formatted content.
    - Visual feedback: Animated "STARTING", "SUCCESS", and "FORMATTED" statuses with pulse and wrap-around button effects.
    - LAN Accessibility: Bind to 0.0.0.0 for multi-device access.

5. **Agentic Jobs Pipeline**:
    - Multi-source job fetching from Reed.co.uk and NHS Jobs API.
    - Automated cron jobs to update opportunities daily.
    - Indexing job listings into Elasticsearch with geospatial coordinates.
    - AI-powered job matching using semantic search and keyword analysis.

6. **Candidate Matching & AI Reasoning**:
    - Elasticsearch-backed candidate search queries.
    - Real-time LLM-driven match reasoning for jobs and candidates.
    - Interactive map views rendering job locations and proximity.

7. **Compliance & Background Checks**:
    - Dynamic verification templates for regulatory bodies (HCPC, NMC, GMC).
    - UI prototypes for background check management and clearing.

8. **Conversational AI Agent**:
    - Kibana Agent Builder integration for interactive recruiter chat.
    - Context-aware recruitment agent assisting with candidate discovery and match analysis.

9. **Environment & Security**:
    - Use a centralized `.env` file in the root for all services.
    - Provide an `.env.example` as a template for new deployments.
    - Ensure all sensitive data (PII, API keys) is excluded from version control via `.gitignore`.
