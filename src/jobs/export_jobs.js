const fs = require('fs');
const path = require('path');
const config = require('./src/services/config');
const client = require('./services/elasticClient');

const outputDir = path.join(__dirname, '..', '..', 'static', 'data');
const outputFile = path.join(outputDir, 'jobs.json');

async function extractAllJobs() {
    console.log('🚀 Extracting all jobs from Elasticsearch...');

    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const indices = ['medical_jobs_reed', 'medical_jobs_nhs'];
    let allJobs = [];

    for (const index of indices) {
        try {
            console.log(`🔍 Fetching from ${index}...`);
            const result = await client.search({
                index: index,
                body: {
                    query: { match_all: {} },
                    size: 10000 // ES default limit for total window, hope it's enough for a prototype
                }
            });

            const hits = result.hits.hits.map(h => ({
                ...h._source,
                _index: h._index
            }));

            allJobs.push(...hits);
            console.log(`✅ Collected ${hits.length} jobs from ${index}`);
        } catch (e) {
            console.error(`❌ Failed to fetch from ${index}:`, e.message);
        }
    }

    fs.writeFileSync(outputFile, JSON.stringify(allJobs, null, 2));
    console.log(`\n🎉 Done! All ${allJobs.length} jobs exported to ${outputFile}`);
    process.exit(0);
}

extractAllJobs();
