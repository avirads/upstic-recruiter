import { readFileSync, readdirSync } from "fs";
import { join } from "path";

const FORMATTED_DIR = join(import.meta.dir, "..", "..", "..", "data", "formatted");
const ELASTICSEARCH_URL = process.env.ELASTICSEARCH_URL || "http://localhost:9200/medical-candidates/_doc";
const ELASTIC_USER = process.env.ELASTIC_USER || "elastic";
const ELASTIC_PASSWORD = process.env.ELASTIC_PASSWORD || "kpVKEkqu";
const ELASTIC_AUTH = "Basic " + Buffer.from(`${ELASTIC_USER}:${ELASTIC_PASSWORD}`).toString("base64");

console.log(`Starting Re-Index from: ${FORMATTED_DIR}`);

async function reindexAll() {
    const files = readdirSync(FORMATTED_DIR);
    console.log(`Found ${files.length} formatted files.`);

    let successCount = 0;
    let failCount = 0;

    for (const filename of files) {
        if (!filename.endsWith(".txt")) continue;

        try {
            const filePath = join(FORMATTED_DIR, filename);
            const content = readFileSync(filePath, "utf-8");

            // Extract JSON from the file content (which is just the YAML/Response string)
            // The file content is the direct output from LLM, so it's YAML.
            const jsonBody = convertSpecificYamlToJson(content);

            function sanitizePayload(obj) {
                for (let k in obj) {
                    if (obj[k] === "") {
                        obj[k] = null;
                    } else if (typeof obj[k] === 'object' && obj[k] !== null) {
                        sanitizePayload(obj[k]);
                    }
                }
            }
            sanitizePayload(jsonBody);

            const id = filename.replace(".txt", "").toLowerCase();

            const response = await fetch(`${ELASTICSEARCH_URL}/${id}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": ELASTIC_AUTH
                },
                body: JSON.stringify(jsonBody)
            });

            if (!response.ok) {
                console.error(`Failed ${id}: ${response.status} ${response.statusText}`);
                const text = await response.text();
                console.error(text);
                failCount++;
            } else {
                console.log(`Indexed: ${id}`);
                successCount++;
            }

        } catch (err) {
            console.error(`Error processing ${filename}:`, err.message);
            failCount++;
        }
    }

    console.log(`\nRe-index complete.`);
    console.log(`Success: ${successCount}`);
    console.log(`Failed: ${failCount}`);
}

// Copied from formatter_watcher.js (Validation: Best Effort)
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

    // Helper to clean values
    const cleanValue = (val) => {
        if (!val) return "";
        val = val.trim();
        if (val.startsWith('"') && val.endsWith('"')) return val.slice(1, -1);
        return val;
    };

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        let trimmed = line.trim();
        if (!trimmed) continue;

        // Section header? (e.g. personal_details:)
        // But need to be careful not to match properties that look like headers if they are indented
        if (line.match(/^\w+:$/) || (line.match(/^\w+:$/) && !line.startsWith(' '))) {
            // In YAML, root keys have no indent.
            // If prompt output uses indent 0 for root, this works.
            section = line.replace(':', '').trim();
            continue;
        }

        if (section === 'personal_details') {
            const match = trimmed.match(/^(\w+):\s*(.*)/);
            if (match) result.personal_details[match[1]] = cleanValue(match[2]);
        }
        else if (section === 'contact_and_location') {
            if (trimmed.startsWith('address:')) {
                // nested, skip or handle next lines
            } else if (line.startsWith('    ') || line.startsWith('\t') || line.startsWith('  address_') || line.startsWith('  post_') || line.startsWith('  county') || line.startsWith('  postcode')) { // Indented address fields
                // Hack: Sometimes the LLM indents address fields, sometimes it just puts them under contact_and_location
                // We'll check if the line starts with spaces or if the key naturally belongs to address
                const match = trimmed.match(/^(\w+):\s*(.*)/);
                if (match) {
                    if (['address_line_1', 'address_line_2', 'address_line_3', 'post_town', 'county', 'postcode'].includes(match[1])) {
                        result.contact_and_location.address[match[1]] = cleanValue(match[2]);
                    } else {
                        result.contact_and_location[match[1]] = cleanValue(match[2]);
                    }
                }
            } else {
                const match = trimmed.match(/^(\w+):\s*(.*)/);
                if (match && match[1] !== 'address') result.contact_and_location[match[1]] = cleanValue(match[2]);
            }
        }
        else if (section === 'employment_history' || section === 'education_history') {
            if (trimmed.startsWith('- ')) {
                currentItem = {};
                if (!result[section]) result[section] = [];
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
            // ... (similar logic)
            // Simplified for this script
            const match = trimmed.match(/^(\w+):\s*(.*)/);
            if (match) result.notes[match[1]] = cleanValue(match[2]);
        }
    }
    return result;
}

reindexAll();
