/**
 * update_nhs_jobs_index.js
 * Fetches medical jobs from the NHS Jobs RSS API (100% free, no API key needed).
 * 
 * Strategy:
 *  1. Fetch RSS feeds per keyword + per major UK city/region for location data
 *  2. Parse XML items
 *  3. Optionally scrape individual job pages for salary, contract, band, etc.
 *  4. Deduplicate and bulk-index into Elasticsearch
 * 
 * NHS Jobs RSS endpoint: https://www.jobs.nhs.uk/api/v1/search_rss
 * Supported params: keyword, location, distance, sort, contractType
 */

const https = require('https');
const config = require('../services/config');
const client = require('../services/elasticClient');
const { bulkIndex } = require('../services/elasticService');

const KEYWORDS = ['Doctor', 'Nurse', 'Consultant', 'Pharmacist', 'Midwife', 'Surgeon', 'Radiologist', 'Healthcare'];

// Major UK locations for region-based searching (gives us location data)
const LOCATIONS = [
    { name: 'London', distance: 15 },
    { name: 'Manchester', distance: 15 },
    { name: 'Birmingham', distance: 15 },
    { name: 'Leeds', distance: 15 },
    { name: 'Glasgow', distance: 15 },
    { name: 'Edinburgh', distance: 15 },
    { name: 'Bristol', distance: 15 },
    { name: 'Liverpool', distance: 15 },
    { name: 'Sheffield', distance: 15 },
    { name: 'Newcastle', distance: 15 },
    { name: 'Cardiff', distance: 15 },
    { name: 'Belfast', distance: 15 },
    { name: 'Nottingham', distance: 15 },
    { name: 'Leicester', distance: 15 },
    { name: 'Southampton', distance: 15 },
    { name: 'Oxford', distance: 15 },
    { name: 'Cambridge', distance: 15 },
    { name: 'Plymouth', distance: 15 },
    { name: 'York', distance: 15 },
    { name: 'Exeter', distance: 15 },
];

function fetchNHSRSSFeed(params) {
    return new Promise((resolve, reject) => {
        const qs = new URLSearchParams(params).toString();
        const url = `https://www.jobs.nhs.uk/api/v1/search_rss?${qs}`;

        https.get(url, { timeout: 30000 }, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode === 200) {
                    resolve(data);
                } else {
                    reject(new Error(`HTTP ${res.statusCode}: ${data.substring(0, 200)}`));
                }
            });
        }).on('error', reject).on('timeout', function () { this.destroy(); reject(new Error('Timeout')); });
    });
}

/**
 * Fetch the detail page of a single NHS job and extract salary, contract, location, band.
 * NHS Jobs HTML uses IDs like: range_salary, contract_type, employer_address_line_*
 */
function fetchJobDetail(url) {
    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            // console.log(`  Timeout for ${url}`);
            resolve({});
        }, 20000);

        const options = {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            },
            timeout: 15000
        };

        https.get(url, options, (res) => {
            if (res.statusCode !== 200) {
                clearTimeout(timeout);
                // console.log(`  Non-200 for ${url}: ${res.statusCode}`);
                return resolve({});
            }
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                clearTimeout(timeout);
                const result = {};

                // Extract salary
                const salaryM = data.match(/<h3[^>]*>Salary<\/h3>\s*<p\s+id="range_salary"[^>]*>\s*([\s\S]*?)\s*<\/p>/i) ||
                    data.match(/<p\s+id="range_salary"[^>]*>\s*([\s\S]*?)\s*<\/p>/i);
                if (salaryM) {
                    const sal = salaryM[1].replace(/<[^>]+>/g, '').trim();
                    if (sal.length > 1) result.salary = sal;
                }

                // Extract contract type
                const contractM = data.match(/<p\s+id="contract_type"[^>]*>\s*([^<]+)/i);
                if (contractM) result.contractType = contractM[1].trim();

                // Extract band
                const bandM = data.match(/<p\s+id="nhsband"[^>]*>\s*([^<]+)/i);
                if (bandM) result.band = bandM[1].trim();

                // Extract working pattern
                const wpM = data.match(/<p\s+id="working_pattern"[^>]*>\s*([^<]+)/i);
                if (wpM) result.workingPattern = wpM[1].trim();

                // Extract location
                const addrLines = [];
                const addrRegex = /<p[^>]*id="employer_address_line_\d+"[^>]*>([^<]+)/gi;
                let addrMatch;
                while ((addrMatch = addrRegex.exec(data)) !== null) {
                    const line = addrMatch[1].trim();
                    if (line.length > 1 && !addrLines.includes(line)) addrLines.push(line);
                }
                const cityM = data.match(/<p[^>]*id="employer_town"[^>]*>([^<]+)/i);
                if (cityM) { const c = cityM[1].trim(); if (!addrLines.includes(c)) addrLines.push(c); }
                const pcM = data.match(/<p[^>]*id="employer_postcode"[^>]*>([^<]+)/i);
                if (pcM) { const c = pcM[1].trim(); if (!addrLines.includes(c)) addrLines.push(c); }

                if (addrLines.length > 0) result.location = addrLines.join(', ');

                resolve(result);
            });
        }).on('error', (e) => {
            clearTimeout(timeout);
            // console.log(`  Error fetching ${url}: ${e.message}`);
            resolve({});
        });
    });
}

/**
 * Parse RSS XML string into array of job objects.
 * Lightweight regex-based parsing (no XML lib dependency).
 */
function parseRSSItems(xml, keyword, searchLocation) {
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match;

    while ((match = itemRegex.exec(xml)) !== null) {
        const block = match[1];
        const get = (tag) => {
            const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
            return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim() : '';
        };

        const title = get('title');
        const link = get('link') || get('guid');
        const description = get('description');
        const pubDate = get('pubDate');
        const closingDate = get('closingDate');
        const author = get('author');

        if (!title || !link) continue;

        // Convert RSS date to ISO
        let postedDate = null;
        let expirationDate = null;
        try { if (pubDate) postedDate = new Date(pubDate).toISOString().split('T')[0]; } catch (e) { }
        try { if (closingDate) expirationDate = new Date(closingDate).toISOString().split('T')[0]; } catch (e) { }

        // Extract job ID from URL
        const idMatch = link.match(/jobadvert\/(.+?)$/);
        const jobId = idMatch ? idMatch[1] : link;

        items.push({
            title,
            company: author || 'NHS',
            location: searchLocation || 'United Kingdom',
            description: description || '',
            salary: '',        // Will be enriched from detail page
            url: link,
            postedDate,
            expirationDate,
            contractType: '',   // Will be enriched
            band: '',           // NHS-specific field
            workingPattern: '', // NHS-specific field
            specialty: keyword,
            jobId,
            source: 'NHS Jobs',
        });
    }

    // Also extract total count from <count> tag
    const countMatch = xml.match(/<count>(\d+)<\/count>/);
    const totalAvailable = countMatch ? parseInt(countMatch[1], 10) : items.length;

    return { items, totalAvailable };
}

/**
 * Sleep helper
 */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function updateJobs(log = console.log) {
    log('Starting Medical Jobs Update (NHS Jobs RSS API)...');
    let allItems = [];
    const seen = new Set();

    // Phase 1: Fetch RSS feeds per keyword + per location
    for (const keyword of KEYWORDS) {
        // First, a broad search without location (gives national coverage)
        log(`[NHS] Searching: "${keyword}" (nationwide)...`);
        try {
            const xml = await fetchNHSRSSFeed({ keyword });
            const { items, totalAvailable } = parseRSSItems(xml, keyword, 'United Kingdom');
            log(`  Found ${items.length} items (total available: ${totalAvailable})`);
            for (const item of items) {
                if (!seen.has(item.jobId)) {
                    seen.add(item.jobId);
                    allItems.push(item);
                }
            }
        } catch (e) {
            log(`  Warning: Failed "${keyword}" nationwide: ${e.message}`);
        }
        await sleep(300); // rate limit

        // Then, search by each location to get location-tagged results
        for (const loc of LOCATIONS) {
            try {
                const xml = await fetchNHSRSSFeed({ keyword, location: loc.name, distance: loc.distance });
                const { items } = parseRSSItems(xml, keyword, loc.name);
                for (const item of items) {
                    if (!seen.has(item.jobId)) {
                        seen.add(item.jobId);
                        allItems.push(item);
                    } else {
                        // Update location for existing items found via location search
                        const existing = allItems.find(j => j.jobId === item.jobId);
                        if (existing && existing.location === 'United Kingdom') {
                            existing.location = loc.name;
                        }
                    }
                }
            } catch (e) {
                // silently skip failed location searches
            }
            await sleep(200);
        }
    }

    log(`\nTotal unique jobs collected: ${allItems.length}`);

    if (allItems.length === 0) {
        log('No jobs fetched. Index not updated.');
        return;
    }

    // Phase 2: Enrich top jobs with detail page scraping (salary, contract, location)
    // We limit to keep total time reasonable
    const ENRICH_LIMIT = 200;
    const toEnrich = allItems.slice(0, ENRICH_LIMIT);
    log(`\nEnriching ${toEnrich.length} jobs with detail page data (salary, contract, location)...`);
    let enriched = 0;
    const BATCH_SIZE = 10;

    for (let i = 0; i < toEnrich.length; i += BATCH_SIZE) {
        const batch = toEnrich.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(batch.map(job => fetchJobDetail(job.url)));

        results.forEach((detail, idx) => {
            const job = batch[idx];
            if (i === 0 && idx === 0) log(`  Debug first job detail: ${JSON.stringify(detail)}`);
            if (detail.salary) { job.salary = detail.salary; enriched++; }
            if (detail.contractType) job.contractType = detail.contractType;
            if (detail.band) job.band = detail.band;
            if (detail.workingPattern) job.workingPattern = detail.workingPattern;
            if (detail.location && detail.location.length > 3) job.location = detail.location;
        });

        if ((i + BATCH_SIZE) % 50 === 0 || i + BATCH_SIZE >= toEnrich.length) {
            log(`  Enriched ${Math.min(i + BATCH_SIZE, toEnrich.length)}/${toEnrich.length} (${enriched} salaries found)`);
        }
        await sleep(300);
    }

    log(`\nFinal enrichment: ${enriched}/${toEnrich.length} jobs got salary data`);

    // Geocode and add coordinates
    const { geocode } = require('../services/geocodeService');
    const finalItems = allItems.map(item => {
        const coords = geocode(item.location);
        return {
            ...item,
            location_coord: coords ? { lat: coords[0], lon: coords[1] } : null
        };
    });

    // Index
    log(`\nIndexing ${finalItems.length} documents into medical_jobs_nhs...`);
    await bulkIndex('medical_jobs_nhs', finalItems, 'url');
    log(`Done. Indexed ${finalItems.length} documents into medical_jobs_nhs.`);
}

if (require.main === module) {
    updateJobs().catch(console.error);
}

module.exports = { updateJobs };
