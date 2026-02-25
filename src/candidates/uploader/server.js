import { serve } from "bun";
import { join } from "path";
import { mkdirSync, existsSync, watch, readdirSync } from "fs";

const UPLOAD_DIR = join(import.meta.dir, "..", "..", "..", "data", "uploads");
const EXTRACTED_DIR = join(import.meta.dir, "..", "..", "..", "data", "extracted");
const FORMATTED_DIR = join(import.meta.dir, "..", "..", "..", "data", "formatted");

const SETTINGS_FILE = join(import.meta.dir, "..", "..", "..", "data", "settings.json");
function getModelValues() {
    let model = process.env.LLM_MODEL || "qwen2.5:7b-instruct";
    try {
        if (existsSync(SETTINGS_FILE)) {
            const settings = JSON.parse(readFileSync(SETTINGS_FILE, "utf-8"));
            if (settings.llm_model) model = settings.llm_model;
        }
    } catch (e) { }
    const safeName = model.split('/').pop().replace(/:/g, '-');
    return { model, safeName };
}

import { readFileSync } from "fs"; // Ensure readFileSync is available

// Helper to handle EBUSY on Windows (resource locked)
async function safeUnlink(filePath, retries = 5, delay = 500) {
    if (!existsSync(filePath)) return;
    const { unlink } = await import("fs/promises");
    for (let i = 0; i < retries; i++) {
        try {
            await unlink(filePath);
            return;
        } catch (e) {
            if ((e.code === 'EBUSY' || e.code === 'EPERM') && i < retries - 1) {
                console.warn(`File busy, retrying delete (${i + 1}/${retries}): ${filePath}`);
                await new Promise(r => setTimeout(r, delay));
            } else {
                console.error(`Failed to delete file: ${filePath}`, e.message);
                throw e;
            }
        }
    }
}

const ELASTICSEARCH_URL = process.env.ELASTICSEARCH_URL;
const ELASTIC_USER = process.env.ELASTIC_USER;
const ELASTIC_PASSWORD = process.env.ELASTIC_PASSWORD;
let ELASTIC_AUTH = "";
if (ELASTIC_USER && ELASTIC_PASSWORD) {
    ELASTIC_AUTH = "Basic " + Buffer.from(`${ELASTIC_USER}:${ELASTIC_PASSWORD}`).toString("base64");
}

// Ensure directories exist
[UPLOAD_DIR, EXTRACTED_DIR, FORMATTED_DIR].forEach(dir => {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
});

const clients = new Set();

// Watch extracted folder for definitive SUCCESS updates
watch(EXTRACTED_DIR, (eventType, filename) => {
    if (eventType === 'rename' && filename && filename.endsWith('.txt')) {
        const fullPath = join(EXTRACTED_DIR, filename);
        if (existsSync(fullPath)) {
            // Remove the .txt suffix to get the original filename with its extension
            // (e.g., CV_test.doc.txt -> CV_test.doc)
            const originalFilename = filename.replace(/\.txt$/, '');
            const event = `data: ${JSON.stringify({
                filename: originalFilename,
                status: "SUCCESS",
                message: "Extraction finalized on disk"
            })}\n\n`;

            for (const client of clients) {
                try { client.enqueue(event); } catch (e) { clients.delete(client); }
            }
        }
    }
});

const server = serve({
    hostname: "0.0.0.0",
    port: process.env.PORT || 3000,
    idleTimeout: 0, // Disable timeout for SSE
    async fetch(req) {
        const url = new URL(req.url);

        // Handle SSE connections
        if (url.pathname === "/events") {
            const stream = new ReadableStream({
                start(controller) {
                    // console.log("SSE: Client connected");
                    clients.add(controller);

                    // Send heartbeat every 30 seconds to keep connection alive
                    const pingInterval = setInterval(() => {
                        try {
                            controller.enqueue(`: ping\n\n`);
                        } catch (e) {
                            clearInterval(pingInterval);
                        }
                    }, 30000);

                    req.signal.addEventListener("abort", () => {
                        console.log("SSE: Client disconnected");
                        clearInterval(pingInterval);
                        clients.delete(controller);
                    });
                },
                cancel() {
                    // Cleanup handled by abort signal
                }
            });

            return new Response(stream, {
                headers: {
                    "Content-Type": "text/event-stream",
                    "Cache-Control": "no-cache",
                    "Connection": "keep-alive",
                },
            });
        }

        // Handle history request
        if (url.pathname === "/history" && req.method === "GET") {
            try {
                const { readdir, stat } = await import("fs/promises");
                const extractedDir = join(import.meta.dir, "..", "..", "data", "extracted");

                // Get all files in uploads recursively
                const files = await readdir(UPLOAD_DIR, { recursive: true });
                const history = [];

                for (const relativePath of files) {
                    const fullPath = join(UPLOAD_DIR, relativePath);
                    const fileStats = await stat(fullPath);

                    if (fileStats.isFile()) {
                        // Normalize path and extract filename
                        const normalizedPath = relativePath.replace(/\\/g, '/');
                        const pathParts = normalizedPath.split('/');
                        const filename = pathParts.pop();
                        const template = pathParts[0];

                        // Skip files that don't match our expected patterns (optional, but good for cleanliness)
                        if (filename.startsWith('.') || filename === 'placeholder.txt') continue;

                        // Check for extracted file.
                        const extractedFilename = `${filename}.txt`;
                        const prefixedExtracted = `${template}_${filename}.txt`;
                        const doublePrefixedExtracted = `CV_${template}_${filename}.txt`;

                        const isExtracted = existsSync(join(extractedDir, extractedFilename)) ||
                            existsSync(join(extractedDir, prefixedExtracted)) ||
                            existsSync(join(extractedDir, doublePrefixedExtracted));

                        // Check for formatted file - MODEL AGNOSTIC
                        // We look into FORMATTED_DIR for ANY file that ends with _filename.txt
                        const formattedFiles = readdirSync(FORMATTED_DIR);
                        const foundFormatted = formattedFiles.find(f =>
                            f.endsWith(`_${filename}.txt`) ||
                            f === `${filename}.txt` ||
                            f === `${template}_${filename}.txt`
                        );

                        const hasFormatted = !!foundFormatted;

                        history.push({
                            filename: filename,
                            template: template,
                            relativePath: normalizedPath,
                            status: hasFormatted ? "INDEXED" : (isExtracted ? "SUCCESS" : "QUEUED"),
                            timestamp: fileStats.mtime.getTime(),
                            hasFormatted: hasFormatted,
                            message: hasFormatted ? "Already formatted" : (isExtracted ? "Extraction completed" : "Waiting for extraction...")
                        });
                    }
                }

                return new Response(JSON.stringify({ history }), {
                    headers: { "Content-Type": "application/json" },
                });
            } catch (err) {
                console.error("History error:", err);
                return new Response(JSON.stringify({ error: "Failed to fetch history" }), { status: 500 });
            }
        }



        // View Formatted File
        if (url.pathname === "/view-formatted" && req.method === "GET") {
            const filename = url.searchParams.get("filename");
            if (!filename) return new Response("Filename missing", { status: 400 });

            // Try multiple possible patterns for discovery
            const { safeName } = getModelValues();
            const patterns = [
                `${safeName}_${filename}.txt`,
                `${safeName}_CV_${filename}.txt`, // Hardcoded fallback for existing files
                `llama3.1-8b_${filename}.txt`,
                `llama3.1-8b_CV_${filename}.txt`
            ];

            let fullPath = null;
            for (const p of patterns) {
                const tryPath = join(FORMATTED_DIR, p);
                if (existsSync(tryPath)) {
                    fullPath = tryPath;
                    break;
                }
            }

            if (!fullPath) return new Response("Formatted file not found", { status: 404 });
            return new Response(Bun.file(fullPath), {
                headers: { "Content-Type": "text/plain; charset=utf-8" }
            });
        }

        // View Original File
        if (url.pathname === "/view-original" && req.method === "GET") {
            const path = url.searchParams.get("path");
            if (!path) return new Response("Path missing", { status: 400 });
            const fullPath = join(UPLOAD_DIR, path);
            if (!existsSync(fullPath)) return new Response("File not found", { status: 404 });
            return new Response(Bun.file(fullPath));
        }

        // View Extracted Text
        if (url.pathname === "/view-extracted" && req.method === "GET") {
            const filename = url.searchParams.get("filename");
            if (!filename) return new Response("Filename missing", { status: 400 });

            const extractedDir = join(import.meta.dir, "..", "..", "data", "extracted");
            const tryPaths = [
                join(extractedDir, `${filename}.txt`),
                join(extractedDir, `CV_${filename}.txt`) // Logic for existing double-prefixed files
            ];

            let foundFile = null;
            for (const p of tryPaths) {
                if (existsSync(p)) {
                    foundFile = p;
                    break;
                }
            }

            if (!foundFile) return new Response("Extracted version not found", { status: 404 });
            return new Response(Bun.file(foundFile));
        }

        // Delete File
        if (url.pathname === "/delete-file" && req.method === "POST") {
            try {
                const { filename, path } = await req.json();
                const { unlink } = await import("fs/promises");

                const originalPath = join(UPLOAD_DIR, path);
                const template = path.split(/[/\\]/)[0];

                const extractedPath = join(import.meta.dir, "..", "..", "data", "extracted", `${filename}.txt`);
                const doubleExtractedPath = join(import.meta.dir, "..", "..", "data", "extracted", `${template}_${filename}.txt`);

                const { safeName } = getModelValues();
                const formattedPath = join(FORMATTED_DIR, `${safeName}_${filename}.txt`);
                const doubleFormattedPath = join(FORMATTED_DIR, `${safeName}_${template}_${filename}.txt`);
                const legacyFormattedPath = join(FORMATTED_DIR, `llama3.1-8b_${filename}.txt`);
                const legacyDoubleFormattedPath = join(FORMATTED_DIR, `llama3.1-8b_${template}_${filename}.txt`);

                if (existsSync(originalPath)) await safeUnlink(originalPath);
                if (existsSync(extractedPath)) await safeUnlink(extractedPath);
                if (existsSync(doubleExtractedPath)) await safeUnlink(doubleExtractedPath);
                if (existsSync(formattedPath)) await safeUnlink(formattedPath);
                if (existsSync(doubleFormattedPath)) await safeUnlink(doubleFormattedPath);
                if (existsSync(legacyFormattedPath)) await safeUnlink(legacyFormattedPath);
                if (existsSync(legacyDoubleFormattedPath)) await safeUnlink(legacyDoubleFormattedPath);

                // --- Elasticsearch Deletion ---
                if (ELASTICSEARCH_URL && ELASTIC_AUTH) {
                    const { safeName } = getModelValues();
                    const esIds = [
                        `${safeName}_${filename}`.toLowerCase(),
                        `${safeName}_${template}_${filename}`.toLowerCase(),
                        `llama3.1-8b_${filename}`.toLowerCase(),
                        `llama3.1-8b_${template}_${filename}`.toLowerCase()
                    ];

                    for (const id of esIds) {
                        try {
                            const esUrl = `${ELASTICSEARCH_URL}/${id}`;
                            await fetch(esUrl, {
                                method: "DELETE",
                                headers: { "Authorization": ELASTIC_AUTH }
                            });
                        } catch (e) {
                            // Ignore failures (item might not exist in ES)
                        }
                    }
                }

                return new Response(JSON.stringify({ success: true }));
            } catch (err) {
                return new Response(JSON.stringify({ error: "Delete failed" }), { status: 500 });
            }
        }

        // Bulk Delete
        if (url.pathname === "/delete-bulk" && req.method === "POST") {
            try {
                const { files } = await req.json();
                const { unlink } = await import("fs/promises");

                let successCount = 0;
                for (const file of files) {
                    const originalPath = join(UPLOAD_DIR, file.path);
                    const template = file.path.split(/[/\\]/)[0];
                    const fname = file.filename;

                    const extractedPath = join(import.meta.dir, "..", "..", "data", "extracted", `${fname}.txt`);
                    const doubleExtractedPath = join(import.meta.dir, "..", "..", "data", "extracted", `${template}_${fname}.txt`);

                    const { safeName } = getModelValues();
                    const formattedPath = join(FORMATTED_DIR, `${safeName}_${fname}.txt`);
                    const doubleFormattedPath = join(FORMATTED_DIR, `${safeName}_${template}_${fname}.txt`);
                    const legacyFormattedPath = join(FORMATTED_DIR, `llama3.1-8b_${fname}.txt`);
                    const legacyDoubleFormattedPath = join(FORMATTED_DIR, `llama3.1-8b_${template}_${fname}.txt`);

                    if (existsSync(originalPath)) await safeUnlink(originalPath);
                    if (existsSync(extractedPath)) await safeUnlink(extractedPath);
                    if (existsSync(doubleExtractedPath)) await safeUnlink(doubleExtractedPath);
                    if (existsSync(formattedPath)) await safeUnlink(formattedPath);
                    if (existsSync(doubleFormattedPath)) await safeUnlink(doubleFormattedPath);
                    if (existsSync(legacyFormattedPath)) await safeUnlink(legacyFormattedPath);
                    if (existsSync(legacyDoubleFormattedPath)) await safeUnlink(legacyDoubleFormattedPath);

                    // --- Elasticsearch Deletion ---
                    if (ELASTICSEARCH_URL && ELASTIC_AUTH) {
                        const { safeName } = getModelValues();
                        const esIds = [
                            `${safeName}_${fname}`.toLowerCase(),
                            `${safeName}_${template}_${fname}`.toLowerCase(),
                            `llama3.1-8b_${fname}`.toLowerCase(),
                            `llama3.1-8b_${template}_${fname}`.toLowerCase()
                        ];

                        for (const id of esIds) {
                            try {
                                const esUrl = `${ELASTICSEARCH_URL}/${id}`;
                                await fetch(esUrl, {
                                    method: "DELETE",
                                    headers: { "Authorization": ELASTIC_AUTH }
                                });
                            } catch (e) { }
                        }
                    }

                    successCount++;
                }

                return new Response(JSON.stringify({ success: true, count: successCount }));
            } catch (err) {
                console.error("Bulk delete error:", err);
                return new Response(JSON.stringify({ error: "Bulk delete failed" }), { status: 500 });
            }
        }

        // Handle status updates from watcher
        if (url.pathname === "/status-update" && req.method === "POST") {
            try {
                const body = await req.json();
                const { filename, status, message } = body;
                console.log(`Status Update: ${filename} -> ${status} (${message})`);

                // Broadcast to all connected clients
                const event = `data: ${JSON.stringify({ filename, status, message })}\n\n`;
                for (const client of clients) {
                    try {
                        client.enqueue(event);
                    } catch (e) {
                        clients.delete(client);
                    }
                }

                return new Response(JSON.stringify({ success: true }));
            } catch (err) {
                return new Response(JSON.stringify({ error: "Invalid status update" }), { status: 400 });
            }
        }

        // Serve static files from public/
        if (url.pathname === "/" || url.pathname.includes(".")) {
            const filePath = url.pathname === "/" ? "index.html" : url.pathname;
            const file = Bun.file(join(import.meta.dir, "public", filePath));
            return new Response(file);
        }

        // Handle File Uploads
        if (url.pathname === "/upload" && req.method === "POST") {
            try {
                const formData = await req.formData();
                const files = formData.getAll("files");

                const template = url.searchParams.get("template");
                const validTemplates = {
                    "CV": ["doc", "docx", "pdf", "rtf"]
                };

                if (!template || !validTemplates[template]) {
                    return new Response(JSON.stringify({ error: "Invalid or missing template selection" }), { status: 400 });
                }

                if (!files || files.length === 0) {
                    return new Response(JSON.stringify({ error: "No files uploaded" }), { status: 400 });
                }

                const results = [];

                for (const file of files) {
                    if (!(file instanceof File)) continue;

                    // Requirement 3: Max 3MB per file
                    if (file.size > 3 * 1024 * 1024) {
                        results.push({ name: file.name, status: "rejected", reason: "File too large (> 3MB)" });
                        continue;
                    }

                    // Requirement 5: Allowed types based on template
                    const allowedExts = validTemplates[template];
                    const ext = file.name.split(".").pop().toLowerCase();
                    if (!allowedExts.includes(ext)) {
                        results.push({ name: file.name, status: "rejected", reason: `Invalid file type for ${template}. Allowed: ${allowedExts.join(", ")}` });
                        continue;
                    }

                    // Requirement 10: Move to subfolder based on template and extension
                    const subDir = ext === "jpeg" ? "jpg" : ext;
                    const targetDir = join(UPLOAD_DIR, template, subDir);

                    if (!existsSync(targetDir)) {
                        mkdirSync(targetDir, { recursive: true });
                    }

                    // Requirement 8: Prepend template name (e.g. CV_file.doc)
                    const prefix = `${template}_`;
                    const finalFileName = file.name.startsWith(prefix) ? file.name : `${prefix}${file.name}`;
                    const filePath = join(targetDir, finalFileName);
                    await Bun.write(filePath, file);

                    // Requirement 4: Virus scan (Mock logic)
                    const isInfected = finalFileName.toLowerCase().includes("virus");

                    if (isInfected) {
                        const { unlinkSync } = await import("fs");
                        unlinkSync(filePath);
                        results.push({ name: file.name, status: "infected", reason: "Threat detected and removed" });
                    } else {
                        results.push({ name: file.name, status: "success" });
                    }
                }

                return new Response(JSON.stringify({ results }), {
                    headers: { "Content-Type": "application/json" },
                });

            } catch (err) {
                console.error("Upload error:", err);
                return new Response(JSON.stringify({ error: "Server error during upload" }), { status: 500 });
            }
        }

        return new Response("Not Found", { status: 404 });
    },
});

console.log(`Server running at http://localhost:${server.port}`);
import { networkInterfaces } from "os";
const nets = networkInterfaces();
for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
        if (net.family === "IPv4" && !net.internal) {
            console.log(`  LAN: http://${net.address}:${server.port}`);
        }
    }
}

// Start the watcher process automatically
const watcherScript = join(import.meta.dir, "..", "watcher", "watcher.py");
console.log(`Starting watcher: ${watcherScript}`);

// Detect python command (python3 usually creates issues on Windows if not aliased, but python is standard)
// We will try to rely on the system's PATH.
const pythonCmd = process.platform === "win32" ? "python" : "python3";

const watcherProcess = Bun.spawn([pythonCmd, watcherScript], {
    cwd: join(import.meta.dir, "..", "watcher"),
    stdout: "inherit",
    stderr: "inherit",
});

process.on("exit", () => {
    watcherProcess.kill();
});
