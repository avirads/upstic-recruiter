/**
 * update_all_jobs.js
 * Multi-source update orchestrator.
 * Fetches and indexes jobs from both Reed.co.uk and NHS Jobs into separate indices.
 */

const { updateJobs: updateReed } = require('./update_jobs_index');
const { updateJobs: updateNHS } = require('./update_nhs_jobs_index');

async function updateAllJobs(log = console.log) {
    log('=== Starting Multi-Source Medical Jobs Update ===');

    // Run both in sequence (can do parallel, but sequence is easier to log)
    try {
        log('\n--- PHASE 1: Reed.co.uk ---');
        await updateReed(log);
    } catch (e) {
        log(`\n!!! Reed Update Failed: ${e.message}`);
    }

    try {
        log('\n--- PHASE 2: NHS Jobs ---');
        await updateNHS(log);
    } catch (e) {
        log(`\n!!! NHS Update Failed: ${e.message}`);
    }

    log('\n=== Multi-Source Update Complete ===');
}

if (require.main === module) {
    updateAllJobs().catch(console.error);
}

module.exports = { updateAllJobs };
