const fs = require('fs');
const { watch, existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } = fs;
const { join, basename } = require('path');
const config = require('../../jobs/src/services/config');
const client = require('../../jobs/src/services/elasticClient');

// Since we refactored server to routers, we might need a shared way to get settings
// for now we'll keep the local SETTINGS_FILE logic or use config
const DATA_DIR = join(__dirname, "..", "..", "..", "data");
const EXTRACTED_DIR = join(DATA_DIR, "extracted");
const FORMATTED_DIR = join(DATA_DIR, "formatted");
const PROMPTS_DIR = join(__dirname, "prompts");
const TEMPLATES_DIR = join(__dirname, "templates");
const SETTINGS_FILE = join(DATA_DIR, "settings.json");

const SERVER_URL = "http://localhost:3002/api/candidates/status-update";
const LLM_URL = process.env.LLM_URL || "http://localhost:11434/v1/chat/completions";
const LLM_MODELS_URL = process.env.LLM_MODELS_URL || "http://localhost:11434/v1/models";

function getModelValues() {
    let model = config.LLM_MODEL || "qwen2.5:7b-instruct";
    try {
        if (existsSync(SETTINGS_FILE)) {
            const settings = JSON.parse(readFileSync(SETTINGS_FILE, "utf-8"));
            if (settings.llm_model) model = settings.llm_model;
        }
    } catch (e) { }
    const safeName = model.split('/').pop().replace(/:/g, '-');
    return { model, safeName };
}

const ELASTICSEARCH_INDEX = 'medical-candidates';
const FAILED_INDEXES_DIR = join(DATA_DIR, "failed_elastic_requests");

// Queue system
const pendingWork = [];
let isWorkerRunning = false;
let currentLLMTask = null;

// Ensure directories exist
[FORMATTED_DIR, FAILED_INDEXES_DIR].forEach(dir => {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
});

console.log(`Starting Formatter Watcher on: ${EXTRACTED_DIR}`);

function cleanNotifyFilename(filename) {
    let clean = filename;
    while (clean.startsWith("CV_CV_")) {
        clean = clean.substring(3);
    }
    return clean;
}

async function notifyServer(filename, status, message, metrics = null) {
    const cleanName = cleanNotifyFilename(filename);
    try {
        const payload = { filename: cleanName, status, message, service: "ai_formatter" };
        if (metrics) payload.metrics = metrics;
        await fetch(SERVER_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
    } catch (err) { }
}

async function checkLLMReady(filename, retries = 30, delay = 5000) {
    for (let i = 0; i < retries; i++) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 2000);
            const response = await fetch(LLM_MODELS_URL, { signal: controller.signal });
            clearTimeout(timeoutId);
            if (response.ok) return true;
        } catch (err) { }

        const msg = `Waiting for LLM service (Ollama)... (attempt ${i + 1}/${retries})`;
        console.log(`[${filename}] ${msg}`);
        await notifyServer(filename.replace(".txt", ""), "WAITING_LLM", msg);
        await new Promise(resolve => setTimeout(resolve, delay));
    }
    return false;
}

async function addToQueue(filename) {
    if (pendingWork.includes(filename)) return;

    const { safeName } = getModelValues();
    const formattedPath = join(FORMATTED_DIR, `${safeName}_${filename}`);
    if (existsSync(formattedPath)) {
        console.log(`Skipping ${filename}: Already formatted at ${formattedPath}`);
        notifyServer(filename.replace(".txt", ""), "INDEXED", "Already formatted");
        return;
    }

    pendingWork.push(filename);
    console.log(`Work added: ${filename}. Pending items: ${pendingWork.length}`);

    if (!isWorkerRunning) {
        processWorkLoop();
    }
}

async function processWorkLoop() {
    if (isWorkerRunning) return;
    isWorkerRunning = true;

    while (pendingWork.length > 0) {
        const filename = pendingWork.shift();
        try {
            const frameData = await prepareRequestFrame(filename);
            if (!frameData) continue;

            if (currentLLMTask) {
                console.log(`LLM is busy. Waiting before sending ${filename}...`);
                await currentLLMTask;
            }

            currentLLMTask = (async () => {
                try {
                    await executeLLMRequest(filename, frameData);
                } catch (err) {
                    console.error(`LLM Task failed for ${filename}:`, err);
                } finally {
                    currentLLMTask = null;
                }
            })();

            await new Promise(resolve => setTimeout(resolve, 100));
        } catch (err) {
            console.error(`Error in worker loop for ${filename}:`, err);
        }
    }
    isWorkerRunning = false;
}

async function prepareRequestFrame(filename) {
    const filePath = join(EXTRACTED_DIR, filename);
    if (!filename.endsWith(".txt") || !existsSync(filePath)) return null;

    const prefix = filename.split("_")[0];
    const promptPath = join(PROMPTS_DIR, `${prefix}.md`);
    const templatePath = join(TEMPLATES_DIR, `${prefix.toLowerCase()}.yaml`);

    if (!existsSync(promptPath) || !existsSync(templatePath)) {
        console.log(`Skipping ${filename}: No matching template/prompt for prefix ${prefix}`);
        return null;
    }

    try {
        const extractedData = readFileSync(filePath, "utf-8");
        const promptRules = readFileSync(promptPath, "utf-8");
        const templateStructure = readFileSync(templatePath, "utf-8");

        const fullPrompt = `
${promptRules}

Template Structure:
\`\`\`yaml
${templateStructure}
\`\`\`

Data to process:
\`\`\`text
${extractedData}
\`\`\`

Output only the filled yaml content.
`;
        return { fullPrompt, prefix };
    } catch (err) {
        console.error(`Framing failed for ${filename}:`, err);
        await notifyServer(filename.replace(".txt", ""), "ERROR", `Framing failed: ${err.message}`);
        return null;
    }
}

async function executeLLMRequest(filename, frameData) {
    const { fullPrompt } = frameData;
    const ready = await checkLLMReady(filename);
    if (!ready) {
        await notifyServer(filename.replace(".txt", ""), "ERROR", "LLM service unavailable.");
        return;
    }

    console.log(`Sending to LLM (Ollama): ${filename}...`);
    await notifyServer(filename.replace(".txt", ""), "FORMATTING", "LLM processing started...");

    let retries = 2;
    while (retries > 0) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 600000); // Increased to 10 minutes
            const formatStart = Date.now();
            const { model, safeName } = getModelValues();

            console.log(`[${filename}] Prompt size: ${(fullPrompt.length / 1024).toFixed(2)} KB. Model: ${model}`);

            const response = await fetch(LLM_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model: model,
                    messages: [{ role: "user", content: fullPrompt }],
                    temperature: 0.1,
                    stream: false
                }),
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (!response.ok) throw new Error(`Ollama returned status ${response.status}`);

            const result = await response.json();
            const formatDuration = Date.now() - formatStart;
            let llmOutput = result.choices[0]?.message?.content;

            if (!llmOutput || typeof llmOutput !== "string") throw new Error("LLM did not return a valid string response");

            llmOutput = llmOutput.replace(/<thought>[\s\S]*?<\/thought>/g, "").trim();
            llmOutput = llmOutput.replace(/^```yaml\n/, "").replace(/\n```$/, "").replace(/^```\n/, "").replace(/\n```$/, "").trim();

            const outputFilename = `${safeName}_${filename}`;
            const outputPath = join(FORMATTED_DIR, outputFilename);

            writeFileSync(outputPath, llmOutput);
            console.log(`Saved formatted output to: ${outputPath} (took ${(formatDuration / 1000).toFixed(1)}s)`);

            await notifyServer(filename.replace(".txt", ""), "FORMATTED", "LLM processing complete.", { formatting_time: formatDuration });

            const indexStart = Date.now();
            const id = outputFilename.replace(".txt", "").toLowerCase().replace(/\s+/g, '_').replace(/[^\w-]/g, '_');
            await indexToElasticsearch(id, llmOutput);
            const indexDuration = Date.now() - indexStart;

            await notifyServer(filename.replace(".txt", ""), "INDEXED", "Indexed to Elasticsearch", { indexing_time: indexDuration });
            return;
        } catch (err) {
            retries--;
            console.error(`LLM Execution Error for ${filename} (${2 - retries}/2):`, err.message);
            if (retries === 0) {
                await notifyServer(filename.replace(".txt", ""), "ERROR", `LLM processing failed after retries: ${err.message}`);
            } else {
                console.log(`Retrying ${filename} in 5 seconds...`);
                await new Promise(r => setTimeout(r, 5000));
            }
        }
    }
}

watch(EXTRACTED_DIR, (eventType, filename) => {
    if (eventType === "rename" && filename && filename.endsWith(".txt")) {
        const fullPath = join(EXTRACTED_DIR, filename);
        if (existsSync(fullPath)) {
            setTimeout(() => addToQueue(filename), 1000);
        }
    }
});

function scanForUnfinishedWork() {
    try {
        const files = readdirSync(EXTRACTED_DIR);
        for (const filename of files) {
            if (filename.endsWith(".txt")) {
                const { safeName } = getModelValues();
                const formattedPath = join(FORMATTED_DIR, `${safeName}_${filename}`);
                if (!existsSync(formattedPath)) {
                    addToQueue(filename);
                }
            }
        }
    } catch (err) {
        console.error("Error scanning for unfinished work:", err);
    }
}

scanForUnfinishedWork();
setInterval(scanForUnfinishedWork, 30 * 1000);
setInterval(processFailedIndexes, 5 * 60 * 1000);
processFailedIndexes();

async function indexToElasticsearch(id, yamlContent) {
    const jsonBody = convertSpecificYamlToJson(yamlContent);
    sanitizePayload(jsonBody);

    try {
        await client.index({
            index: ELASTICSEARCH_INDEX,
            id: id,
            body: jsonBody
        });
        console.log(`Successfully indexed to Elasticsearch: ${id}`);

        const failedPath = join(FAILED_INDEXES_DIR, `${id}.json`);
        if (existsSync(failedPath)) fs.unlinkSync(failedPath);
    } catch (err) {
        console.error(`Failed to index ${id} to Elasticsearch:`, err.message);
        const failedPath = join(FAILED_INDEXES_DIR, `${id}.json`);
        writeFileSync(failedPath, JSON.stringify(jsonBody, null, 2));
        console.log(`Saved failed request to ${failedPath}`);
    }
}

function sanitizePayload(obj) {
    if (typeof obj !== 'object' || obj === null) return;

    for (let k in obj) {
        let val = obj[k];
        if (val === "" || val === undefined) {
            obj[k] = null;
            continue;
        }
        if (typeof val === 'string') {
            val = val.replace(/[\x00-\x1F\x7F-\x9F]/g, "").replace(/\s+/g, " ").trim();
            if (val.length > 10240) val = val.substring(0, 10237) + "...";
            obj[k] = val;
            if (k.includes('date') || k.includes('dob') || k === 'date_of_birth') {
                if (!/^\d{4}(-\d{2}-\d{2})?$/.test(val)) obj[k] = null;
            }
            if (k === 'salary' || k === 'experience_years') {
                const num = parseFloat(val.replace(/[^\d.]/g, ''));
                if (!isNaN(num)) obj[k] = num;
            }
        }
        else if (Array.isArray(val)) val.forEach(item => sanitizePayload(item));
        else if (typeof val === 'object') sanitizePayload(val);
    }
}

function convertSpecificYamlToJson(yamlText) {
    const result = {
        personal_details: {},
        contact_and_location: { address: {} },
        employment_history: [],
        education_history: [],
        notes: {}
    };
    const lines = yamlText.split('\n');
    let section = '';
    let currentItem = null;
    let multilineKey = null;

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        let trimmed = line.trim();
        if (!trimmed) continue;
        if (line.match(/^\w+:$/)) {
            section = line.replace(':', '').trim();
            continue;
        }
        if (section === 'personal_details') {
            const match = trimmed.match(/^(\w+):\s*(.*)/);
            if (match) result.personal_details[match[1]] = cleanValue(match[2]);
        }
        else if (section === 'contact_and_location') {
            const match = trimmed.match(/^(\w+):\s*(.*)/);
            if (match) {
                if (['address_line_1', 'address_line_2', 'address_line_3', 'post_town', 'county', 'postcode'].includes(match[1])) {
                    result.contact_and_location.address[match[1]] = cleanValue(match[2]);
                } else if (match[1] !== 'address') {
                    result.contact_and_location[match[1]] = cleanValue(match[2]);
                }
            }
        }
        else if (section === 'employment_history' || section === 'education_history') {
            if (trimmed.startsWith('- ')) {
                currentItem = {};
                result[section].push(currentItem);
                line = line.replace('- ', '  ');
                trimmed = line.trim();
            }
            const match = trimmed.match(/^(\w+):\s*(.*)/);
            if (match && currentItem) {
                const key = match[1];
                let val = match[2];
                if (val === '|') {
                    multilineKey = key;
                    currentItem[key] = "";
                } else {
                    multilineKey = null;
                    currentItem[key] = cleanValue(val);
                }
            } else if (multilineKey && currentItem) {
                currentItem[multilineKey] += "\n" + trimmed;
            }
        }
        else if (section === 'notes') {
            const match = trimmed.match(/^(\w+):\s*(.*)/);
            if (match) {
                const key = match[1];
                let val = match[2];
                if (val === '|') {
                    multilineKey = key;
                    result.notes[key] = "";
                } else {
                    multilineKey = null;
                    result.notes[key] = cleanValue(val);
                }
            } else if (multilineKey) {
                result.notes[multilineKey] += "\n" + trimmed;
            }
        }
    }
    return result;
}

function cleanValue(val) {
    if (!val) return "";
    val = val.trim();
    if (val.startsWith('"') && val.endsWith('"')) return val.slice(1, -1);
    return val;
}

async function processFailedIndexes() {
    if (!existsSync(FAILED_INDEXES_DIR)) return;
    const files = readdirSync(FAILED_INDEXES_DIR);
    if (files.length === 0) return;
    console.log(`Retrying ${files.length} failed Elasticsearch indexes...`);
    for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const filePath = join(FAILED_INDEXES_DIR, file);
        const id = file.replace('.json', '').replace(/\s+/g, '_').replace(/[^\w-]/g, '_');
        try {
            const content = readFileSync(filePath, 'utf-8');
            const data = JSON.parse(content);
            sanitizePayload(data);
            await client.index({ index: ELASTICSEARCH_INDEX, id: id, body: data });
            console.log(`Retry success: ${id}`);
            fs.unlinkSync(filePath);
        } catch (err) {
            const errorMsg = err.message || (err.meta && err.meta.body && err.meta.body.error) || String(err);
            console.error(`Retry failed for ${id}:`, errorMsg);
        }
    }
}
