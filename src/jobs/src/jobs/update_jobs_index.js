/**
 * Updates the medical_jobs Elasticsearch index using the Reed.co.uk Jobs API.
 * Uses the existing REED_API_KEY from the reed-mcp .env.
 * Reed Jobs API: https://www.reed.co.uk/developers/jobseeker
 * Authentication: Basic Auth (API key as username, empty password)
 * Completely FREE — no cost per call.
 */
const https = require('https');
const config = require('../services/config');
const client = require('../services/elasticClient');
const { bulkIndex } = require('../services/elasticService');

const REED_API_KEY = config.REED_API_KEY;
const KEYWORDS = ['Doctor', 'Nurse', 'Consultant', 'Pharmacist', 'Midwife', 'Surgeon', 'Radiologist', 'Healthcare'];

// Reed Jobs API uses Basic Auth: API key as username, empty password
const authHeader = REED_API_KEY ? 'Basic ' + Buffer.from(`${REED_API_KEY}:`).toString('base64') : null;

function fetchReedJobsPage(keyword, resultsToTake = 100, resultsToSkip = 0) {
    return new Promise((resolve, reject) => {
        const params = new URLSearchParams({
            keywords: keyword,
            locationName: 'United Kingdom',
            resultsToTake,
            resultsToSkip,
        });

        const path = `/api/1.0/search?${params.toString()}`;
        const options = {
            hostname: 'www.reed.co.uk',
            path,
            method: 'GET',
            headers: {
                'Authorization': authHeader,
                'Accept': 'application/json',
            },
        };

        const url = `https://www.reed.co.uk${path}`;
        console.log(`  Fetching: ${url}`);

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode === 200) {
                    try { resolve(JSON.parse(data)); }
                    catch (e) { reject(new Error(`JSON parse error: ${e.message}`)); }
                } else {
                    reject(new Error(`HTTP ${res.statusCode}: ${data.substring(0, 200)}`));
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(15000, () => { req.destroy(); reject(new Error('Request timed out')); });
        req.end();
    });
}

// Reed returns dates as 'DD/MM/YYYY' — convert to ISO 8601 for Elasticsearch
function toISODate(ddmmyyyy) {
    if (!ddmmyyyy) return null;
    const [dd, mm, yyyy] = ddmmyyyy.split('/');
    if (!dd || !mm || !yyyy) return null;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

const { geocode } = require('../services/geocodeService');

function transformReedJob(item, keyword) {
    const loc = item.locationName || 'United Kingdom';
    const coords = geocode(loc);

    return {
        title: item.jobTitle || 'N/A',
        company: item.employerName || 'Unknown',
        location: loc,
        location_coord: coords ? { lat: coords[0], lon: coords[1] } : null,
        description: item.jobDescription || '',
        salary: item.minimumSalary
            ? `£${item.minimumSalary.toLocaleString()} - £${item.maximumSalary?.toLocaleString() || 'N/A'}`
            : (item.currency ? `${item.currency} ${item.salary || ''}` : 'Not specified'),
        url: item.jobUrl || `https://www.reed.co.uk/jobs/${item.jobId}`,
        postedDate: toISODate(item.date),
        expirationDate: toISODate(item.expirationDate),
        contractType: item.contractType || '',
        specialty: keyword,
        jobId: String(item.jobId || ''),
        source: 'Reed.co.uk Jobs API',
    };
}

async function updateJobs(log = console.log) {
    if (!REED_API_KEY) {
        log('!!! Skipping Reed.co.uk update: REED_API_KEY is missing from .env');
        return;
    }
    log('Starting Medical Jobs Update (Reed.co.uk free Jobs API)...');
    let allJobs = [];

    for (const keyword of KEYWORDS) {
        log(`Searching Reed: "${keyword}" in UK...`);
        try {
            const result = await fetchReedJobsPage(keyword, 100, 0);
            const items = result.results || [];
            log(`  Found ${items.length} jobs (total available: ${result.totalResults || '?'}).`);
            allJobs.push(...items.map(i => transformReedJob(i, keyword)));
        } catch (e) {
            log(`  Warning: Failed to fetch "${keyword}": ${e.message}`);
        }
    }

    if (allJobs.length === 0) {
        log('No jobs fetched. Index not updated.');
        return;
    }

    // Deduplicate by job URL
    const seen = new Set();
    const uniqueJobs = allJobs.filter(j => {
        if (seen.has(j.url)) return false;
        seen.add(j.url);
        return true;
    });

    log(`Unique jobs to index: ${uniqueJobs.length}`);
    await bulkIndex('medical_jobs_reed', uniqueJobs, 'url');
    log(`Done. Indexed ${uniqueJobs.length} documents into medical_jobs_reed.`);
}

if (require.main === module) {
    updateJobs().catch(console.error);
}

module.exports = { updateJobs };
