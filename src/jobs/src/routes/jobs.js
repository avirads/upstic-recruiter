const express = require('express');
const router = express.Router();
const config = require('../services/config');
const client = require('../services/elasticClient');
const { searchIndex } = require('../services/elasticService');
const { semanticSearch, getJobReasoning } = require('../services/semanticSearchService');
const { updateAllJobs } = require('../jobs/update_all_jobs');

// State
let jobStatus = 'Idle';
let jobLastRefreshed = null;

// Helpers
function deduplicateJobs(hits) {
    const seen = new Set();
    return hits.filter(job => {
        const id = job.url || job.jobId;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });
}

// Routes
router.get('/features-examples', async (req, res) => {
    try {
        const result = await client.search({
            index: 'medical_jobs_*', size: 0,
            aggs: {
                real_combos: { terms: { field: 'specialty.keyword', size: 15 }, aggs: { top_locs: { terms: { field: 'location.keyword', size: 10 } } } },
                all_locs: { terms: { field: 'location.keyword', size: 20 } }
            }
        });
        const combinations = result.aggregations.real_combos.buckets.flatMap(specBucket =>
            specBucket.top_locs.buckets.map(locBucket => ({ spec: specBucket.key, loc: locBucket.key }))
        );
        if (combinations.length === 0) combinations.push({ spec: 'Nurse', loc: 'London' }, { spec: 'Doctor', loc: 'Manchester' });
        const jobQueries = combinations.slice(0, 50).map((c, i) => `${i % 5 === 0 ? 'High paying ' : ''}${c.spec} jobs in ${c.loc}`);
        res.json({ jobs: jobQueries, map: combinations.map(c => `${c.spec} roles in Central ${c.loc}`), candidates: ['Nurses in London'] });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/status', (req, res) => res.json({ jobStatus, jobLastRefreshed }));

router.get('/jobs', async (req, res) => {
    try {
        const { q = '', from = 0, size = 20 } = req.query;
        const result = await searchIndex('medical_jobs_*', { query: q, from: Number(from), size: Number(size) * 2 });
        res.json({ total: result.total, hits: deduplicateJobs(result.hits).slice(0, Number(size)) });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/search/semantic', async (req, res) => {
    try {
        const { query, size = 18 } = req.body;
        const result = await semanticSearch(query.trim(), Number(size) * 2);
        result.hits = deduplicateJobs(result.hits).slice(0, Number(size));
        res.json(result);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/search/reasoning', async (req, res) => {
    try {
        const { candidate, job } = req.body;
        res.json({ reasoning: await getJobReasoning(candidate, job) });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/refresh-jobs', async (req, res) => {
    if (jobStatus === 'Running') return res.status(409).json({ message: 'Running' });
    jobStatus = 'Running';
    res.json({ message: 'Started' });
    try {
        await updateAllJobs();
        jobLastRefreshed = new Date().toISOString();
        jobStatus = 'Idle';
    } catch (e) {
        jobStatus = 'Failed';
    }
});

router.get('/stats', async (req, res) => {
    try {
        const jobs = (await client.count({ index: 'medical_jobs_*' }).catch(() => ({ count: 0 }))).count;
        const candidates = (await client.count({ index: 'medical-candidates' }).catch(() => ({ count: 0 }))).count;
        const map = (await client.count({ index: 'medical_jobs_*', body: { query: { exists: { field: 'location_coord' } } } }).catch(() => ({ count: 0 }))).count;
        res.json({ jobs, candidates, map });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/jobs/geo', async (req, res) => {
    try {
        const result = await client.search({
            index: 'medical_jobs_*',
            size: 2000,
            body: {
                query: {
                    exists: { field: 'location_coord' }
                }
            }
        });
        const jobs = result.hits.hits.map(h => {
            const s = h._source;
            // Ensure frontend gets lat/lng directly
            return {
                ...s,
                _id: h._id,
                lat: s.location_coord?.lat,
                lng: s.location_coord?.lon || s.location_coord?.lng
            };
        });
        res.json({ jobs });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/search/semantic-geo', async (req, res) => {
    try {
        const { query, size = 500 } = req.body;
        const result = await semanticSearch(query.trim(), Number(size));
        // Transform hits for map
        const jobs = (result.hits || [])
            .filter(h => h.location_coord)
            .map(h => ({
                ...h,
                lat: h.location_coord.lat,
                lng: h.location_coord.lon || h.location_coord.lng
            }));
        res.json({ ...result, jobs });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
