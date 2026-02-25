/**
 * candidateSearchService.js
 * Converts a natural-language candidate search query into an Elasticsearch query
 * using a local Ollama model, executes it, then summarises the results.
 */
const http = require('http');
const client = require('./elasticClient');
const config = require('./config');


const { join } = require('path');
const SETTINGS_FILE = join(__dirname, '..', '..', '..', '..', 'data', 'settings.json');
function getOllamaModel() {
    try {
        if (require('fs').existsSync(SETTINGS_FILE)) {
            const settings = JSON.parse(require('fs').readFileSync(SETTINGS_FILE, 'utf8'));
            return settings.llm_model || config.LLM_MODEL;
        }
    } catch (e) { }
    return config.LLM_MODEL;
}

// ── Ollama helper ─────────────────────────────────────────────────────────────
function ollamaRequest(prompt) {
    return new Promise((resolve, reject) => {
        const model = getOllamaModel();
        const body = JSON.stringify({ model, prompt, stream: false });
        const req = http.request(
            {
                hostname: config.OLLAMA_HOST, port: config.OLLAMA_PORT, path: '/api/generate', method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
            },
            (res) => {
                let data = '';
                res.on('data', c => data += c);
                res.on('end', () => {
                    try { resolve(JSON.parse(data).response || ''); }
                    catch (e) { reject(new Error('Ollama parse error: ' + e.message)); }
                });
            }
        );
        req.setTimeout(180000, () => { req.destroy(); reject(new Error('Ollama timed out')); });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

// ── Step 1: NL → ES bool query ───────────────────────────────────────────────
const NL_TO_ES_PROMPT = (query) => `You are an Elasticsearch query builder. Convert the user's candidate search query into a valid Elasticsearch bool query JSON.

The index "medical-candidates" contains healthcare professional profiles with these fields:
- personal_details: { first_name, last_name, date_of_birth }
- contact_and_location: { email, phone_number_1, phone_number_2, address: { address_line_1, address_line_2, address_line_3, post_town, county, postcode } }
- employment_history (nested): { job_title, employer, start_date, end_date, responsibilities }
- education_history (nested): { qualification, institution, year, grade }
- notes: { section_1, section_2, section_3 }

Rules:
1. For nested fields like employment_history or education_history, you MUST use a "nested" query.
2. Put specific role terms or qualifications in "should" with minimum_should_match: 1.
3. Return ONLY the raw JSON object for the "query" key. No explanation, no markdown, no code fences.

User query: "${query}"

JSON:`;

// ── Step 2: Summarise hits ────────────────────────────────────────────────────
const SUMMARISE_PROMPT = (query, hits) => `You are a helpful recruitment assistant. Summarise these candidate search results for the user in 2-4 concise sentences. Be factual — only describe what is in the results.

User searched for: "${query}"

Top results (${hits.length}):
${hits.slice(0, 10).map((h, i) =>
    `${i + 1}. ${h.personal_details?.first_name} ${h.personal_details?.last_name} — ${h.contact_and_location?.address?.post_town || 'Unknown'} — ${h.employment_history?.[0]?.job_title || 'No Title'}`
).join('\n')}

Summary (plain text, no bullet points, no markdown):`;

// ── Main export ───────────────────────────────────────────────────────────────
async function candidateSearch(query, size = 18) {
    console.log(`[candidateSearch] Starting search for: "${query}" (size: ${size})`);

    // Wildcard support
    if (query === '*') {
        const result = await client.search({
            index: 'medical-candidates',
            size,
            query: { match_all: {} }
        });
        return {
            summary: `Displaying all registered candidates.`,
            total: result.hits.total?.value ?? result.hits.total ?? 0,
            hits: result.hits.hits.map(h => ({ ...h._source, _score: h._score, _id: h._id }))
        };
    }

    // Job Match Intercept
    if (query.startsWith('JOB_MATCH:')) {
        let job;
        try {
            job = JSON.parse(decodeURIComponent(query.substring('JOB_MATCH:'.length)));
        } catch (e) {
            job = {};
        }

        const jobShort = [
            job.title,
            job.specialty,
            job.location
        ].filter(Boolean).join(' ');

        const jobFull = [
            job.title,
            job.specialty,
            job.description,
            job.location,
            job.contractType
        ].filter(Boolean).join(' ');

        let hits = [];
        let total = 0;
        try {
            const finalQuery = {
                bool: {
                    should: [
                        { multi_match: { query: jobShort || 'medical', fields: ['employment_history.job_title^5', 'personal_details.last_name^2', 'contact_and_location.address.post_town^3'], fuzziness: 'AUTO' } },
                        { multi_match: { query: jobFull || 'medical job candidate', fields: ['notes.section_1^3', 'education_history.qualification^2', 'employment_history.responsibilities'], minimum_should_match: "1%" } },
                    ],
                    minimum_should_match: 1
                }
            };
            const result = await client.search({
                index: 'medical-candidates',
                size: Math.max(3, size),
                query: finalQuery,
                sort: [{ _score: { order: 'desc' } }]
            });
            total = result.hits.total?.value ?? result.hits.total ?? 0;
            hits = result.hits.hits.map(h => ({ ...h._source, _score: h._score, _id: h._id }));
        } catch (e) {
            console.warn('[candidateSearch] Job match query failed:', e.message);
        }

        // Absolute fallback to guarantee at least 3 results
        if (hits.length < 3) {
            try {
                const fallbackResult = await client.search({
                    index: 'medical-candidates',
                    size: 10,
                    query: { match_all: {} }
                });
                const fallbackHits = fallbackResult.hits.hits.map(h => ({ ...h._source, _score: h._score, _id: h._id }));
                for (const fh of fallbackHits) {
                    if (hits.length >= 3) break;
                    // Try to avoid dupes visually using names
                    if (!hits.some(h => (h.personal_details?.first_name === fh.personal_details?.first_name))) {
                        hits.push(fh);
                        total++;
                    }
                }
            } catch (fallbackError) {
                console.warn('[candidateSearch] Fallback also failed:', fallbackError.message);
            }
        }

        return {
            summary: `Found the best matching candidates based on the ${job.title || 'job'}'s requirements.`,
            total,
            hits,
            jobInfo: job
        };
    }

    let esQuery;
    try {
        console.log(`[candidateSearch] Requesting ES query from Ollama...`);
        const raw = await ollamaRequest(NL_TO_ES_PROMPT(query));
        const jsonStr = raw.replace(/```json?/gi, '').replace(/```/g, '').trim();
        esQuery = JSON.parse(jsonStr);
    } catch (e) {
        console.warn('[candidateSearch] LLM query parse failed, falling back to multi_match:', e.message);
        esQuery = {
            multi_match: {
                query,
                fields: [
                    'personal_details.first_name',
                    'personal_details.last_name',
                    'employment_history.job_title',
                    'education_history.qualification',
                    'notes.section_1'
                ],
                fuzziness: 'AUTO'
            }
        };
    }

    let hits = [];
    let total = 0;
    try {
        const finalQuery = esQuery.query || esQuery;

        const result = await client.search({
            index: 'medical-candidates',
            size,
            query: finalQuery,
            sort: [{ _score: { order: 'desc' } }]
        });
        total = result.hits.total?.value ?? result.hits.total ?? 0;
        hits = result.hits.hits.map(h => ({ ...h._source, _score: h._score, _id: h._id }));
    } catch (e) {
        console.warn('[candidateSearch] ES query failed, hard fallback:', e.message);
        const result = await client.search({
            index: 'medical-candidates',
            size,
            query: { multi_match: { query, fields: ['personal_details.first_name', 'personal_details.last_name', 'employment_history.job_title'], fuzziness: 'AUTO' } }
        });
        total = result.hits.total?.value ?? result.hits.total ?? 0;
        hits = result.hits.hits.map(h => ({ ...h._source, _score: h._score, _id: h._id }));
    }

    let summary = '';
    if (hits.length > 0) {
        try {
            summary = await ollamaRequest(SUMMARISE_PROMPT(query, hits));
            summary = summary.trim();
        } catch (e) {
            summary = `Found ${total} candidate${total !== 1 ? 's' : ''} matching your search.`;
        }
    } else {
        summary = 'No candidates found matching your search.';
    }

    return { summary, total, hits };
}

module.exports = { candidateSearch };
