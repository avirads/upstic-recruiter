/**
 * semanticSearchService.js
 * Converts a natural-language job search query into an Elasticsearch query
 * using a local Ollama model, executes it, then summarises the results.
 */
const https = require('https');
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
const NL_TO_ES_PROMPT = (query) => `You are an Elasticsearch query builder. Convert the user's job search query into a valid Elasticsearch bool query JSON.

The index contains medical/healthcare job listings with these fields:
- title (text): job title e.g. "Staff Nurse", "Locum GP"
- location (text): city or postcode e.g. "London", "Manchester", "SW1A 1AA"
- location_coord (geo_point): Latitude/Longitude coordinates
- specialty (keyword): role category e.g. "Doctor", "Nurse", "Pharmacist"
- contractType (text): e.g. "Permanent", "Contract"
- salary (text): salary range e.g. "£40,000"
- postedDate (date): ISO date

GEOSPATIAL INTELLIGENCE:
When the user specifies a location or direction (North/South/East/West), use a "geo_distance" filter on "location_coord".
Standard UK City Coordinates for your reference:
- London: 51.51, -0.13
- Manchester: 53.48, -2.24
- Birmingham: 52.48, -1.89
- Leeds: 53.80, -1.55
- Glasgow: 55.86, -4.25
- Bristol: 51.45, -2.59
- Edinburgh: 55.95, -3.19
- Liverpool: 53.41, -2.98

DIRECTIONAL OFFSET RULES:
If a direction is specified (e.g. "North London"), apply a small offset to the city center:
- North: +0.05 lat
- South: -0.05 lat
- East: +0.07 lon
- West: -0.07 lon
- Use "distance": "10km" for directional regions, and "25km" for general city searches.

Rules:
- Use "filter": [ { "geo_distance": { "distance": "20km", "location_coord": { "lat": 51.51, "lon": -0.13 } } } ] for location searches.
- Put specific role terms in "should" with minimum_should_match: 1.
- Return ONLY the raw JSON object for the "query" key. No explanation, no markdown, no code fences.

User query: "${query}"

JSON:`;

// ── Step 2: Summarise hits ────────────────────────────────────────────────────
const SUMMARISE_PROMPT = (query, hits) => `You are a helpful recruitment assistant. Summarise these job search results for the user in 2-4 concise sentences. Be factual — only describe what is in the results. Do not invent details.

User searched for: "${query}"

Top results (${hits.length}):
${hits.slice(0, 10).map((h, i) =>
    `${i + 1}. ${h.title} at ${h.company} — ${h.location} — ${h.salary || 'salary not stated'} — ${h.contractType || 'contract not stated'}`
).join('\n')}

Summary (plain text, no bullet points, no markdown):`;

// ── Main export ───────────────────────────────────────────────────────────────
async function semanticSearch(query, size = 18) {
    console.log(`[semanticSearch] Starting search for: "${query}" (size: ${size})`);

    // Wildcard support
    if (query === '*') {
        const result = await client.search({
            index: 'medical_jobs_*',
            size,
            query: { match_all: {} },
            sort: [{ postedDate: { order: 'desc', unmapped_type: 'date' } }]
        });
        return {
            summary: `Displaying all available medical jobs.`,
            total: result.hits.total?.value ?? result.hits.total ?? 0,
            hits: result.hits.hits.map(h => ({ ...h._source, _score: h._score }))
        };
    }

    // Candidate Match Intercept
    if (query.startsWith('CANDIDATE_MATCH:')) {
        let candidate;
        try {
            candidate = JSON.parse(decodeURIComponent(query.substring('CANDIDATE_MATCH:'.length)));
        } catch (e) {
            candidate = {};
        }

        const candidateShort = [
            candidate.employment_history?.map(e => e.job_title).join(' '),
            candidate.education_history?.map(e => e.qualification).join(' '),
            candidate.contact_and_location?.address?.post_town
        ].filter(Boolean).join(' ');

        const candidateFull = [
            candidate.employment_history?.map(e => `${e.job_title} ${e.responsibilities}`).join(' '),
            candidate.education_history?.map(e => `${e.qualification} ${e.institution}`).join(' '),
            candidate.notes?.section_1,
            candidate.contact_and_location?.address?.post_town
        ].filter(Boolean).join(' ');

        let hits = [];
        let total = 0;
        try {
            const finalQuery = {
                bool: {
                    should: [
                        { multi_match: { query: candidateShort || 'medical', fields: ['title^5', 'specialty^4', 'location^3'], fuzziness: 'AUTO' } },
                        { multi_match: { query: candidateFull || 'medical job', fields: ['description^2', 'title', 'company'], minimum_should_match: "1%" } },
                    ],
                    minimum_should_match: 1
                }
            };
            const result = await client.search({
                index: 'medical_jobs_*',
                size: Math.max(3, size),
                query: finalQuery,
                sort: [{ _score: { order: 'desc' } }]
            });
            total = result.hits.total?.value ?? result.hits.total ?? 0;
            hits = result.hits.hits.map(h => ({ ...h._source, _score: h._score }));
        } catch (e) {
            console.warn('[semanticSearch] Candidate match query failed:', e.message);
        }

        // Absolute fallback to guarantee at least 3 results
        if (hits.length < 3) {
            try {
                const fallbackResult = await client.search({
                    index: 'medical_jobs_*',
                    size: 10,
                    query: { bool: { must: [{ exists: { field: "location_coord" } }] } }
                });
                const fallbackHits = fallbackResult.hits.hits.map(h => ({ ...h._source, _score: h._score }));
                for (const fh of fallbackHits) {
                    if (hits.length >= 3) break;
                    if (!hits.some(h => (h.url === fh.url) || (h.jobId === fh.jobId))) {
                        hits.push(fh);
                        total++;
                    }
                }
            } catch (fallbackError) {
                console.warn('[semanticSearch] Fallback also failed:', fallbackError.message);
            }
        }

        return {
            summary: `Found the best matching jobs based on ${candidate.personal_details?.first_name || 'the candidate'}'s entire profile.`,
            total,
            hits,
            candidateInfo: candidate
        };
    }

    // 1. Ask Ollama to build an ES query
    let esQuery;
    try {
        console.log(`[semanticSearch] Requesting ES query from Ollama...`);
        const raw = await ollamaRequest(NL_TO_ES_PROMPT(query));
        console.log(`[semanticSearch] Ollama raw response received.`);
        // Extract JSON — strip any accidental markdown fences
        const jsonStr = raw.replace(/```json?/gi, '').replace(/```/g, '').trim();
        esQuery = JSON.parse(jsonStr);
    } catch (e) {
        console.warn('[semanticSearch] LLM query parse failed, falling back to multi_match:', e.message);
        esQuery = {
            multi_match: { query, fields: ['title^3', 'specialty^2', 'description', 'location', 'company'], fuzziness: 'AUTO' }
        };
    }

    // 2. Execute the query
    let hits = [];
    let total = 0;
    try {
        console.log(`[semanticSearch] Executing ES query...`);
        // If LLM returned the whole { query: ... } object, unwrap it
        const finalQuery = esQuery.query || esQuery;

        const result = await client.search({
            index: 'medical_jobs_*',
            size,
            query: finalQuery,
            sort: [{ _score: { order: 'desc' } }]
        });
        total = result.hits.total?.value ?? result.hits.total ?? 0;
        hits = result.hits.hits.map(h => ({ ...h._source, _score: h._score }));
        console.log(`[semanticSearch] ES search complete. Hits: ${hits.length}`);
    } catch (e) {
        // ES rejected the query (bad structure from LLM) — hard fallback
        console.warn('[semanticSearch] ES query failed, hard fallback:', e.message);
        const result = await client.search({
            index: 'medical_jobs_*',
            size,
            query: { multi_match: { query, fields: ['title^3', 'specialty^2', 'description', 'location', 'company'], fuzziness: 'AUTO' } }
        });
        total = result.hits.total?.value ?? result.hits.total ?? 0;
        hits = result.hits.hits.map(h => ({ ...h._source, _score: h._score }));
    }

    // 3. Ask Ollama to summarise
    let summary = '';
    if (hits.length > 0) {
        try {
            summary = await ollamaRequest(SUMMARISE_PROMPT(query, hits));
            summary = summary.trim();
        } catch (e) {
            console.warn('[semanticSearch] Summary failed:', e.message);
            summary = `Found ${total} result${total !== 1 ? 's' : ''} matching your search.`;
        }
    } else {
        summary = 'No jobs found matching your search. Try broader terms or a different location.';
    }

    return { summary, total, hits };
}

async function getJobReasoning(candidate, job) {
    console.log(`[semanticSearch] Requesting job reasoning...`);
    const REASONING_PROMPT = `You are an expert technical recruiter matching candidates to medical jobs.
Analyze the candidate profile and the job description, and explain succinctly in 2-3 sentences why this job is suitable for this candidate.
Return plain text only, no markdown.

Candidate:
Role: ${candidate.employment_history?.[0]?.job_title || 'N/A'}
Experience: ${candidate.notes?.section_1 || ''}
Location: ${candidate.contact_and_location?.address?.post_town || 'N/A'}

Job:
Title: ${job.title}
Specialty: ${job.specialty}
Location: ${job.location}
Description: ${job.description || ''}

Reasoning:`;
    try {
        const reasoning = await ollamaRequest(REASONING_PROMPT);
        return reasoning.trim();
    } catch (e) {
        console.warn('[semanticSearch] Reasoning failed:', e.message);
        return 'Could not generate reasoning at this time.';
    }
}

module.exports = { semanticSearch, getJobReasoning };
