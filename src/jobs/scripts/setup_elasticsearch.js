const config = require('../src/services/config');
const client = require('../src/services/elasticClient');

const JOBS_INDEX = 'medical_jobs';
const CANDIDATES_INDEX = 'medical_candidates';

async function createIndexes() {
    try {
        // Medical Jobs Index
        const jobsExists = await client.indices.exists({ index: JOBS_INDEX });
        if (jobsExists) {
            console.log(`Index ${JOBS_INDEX} exists. Deleting...`);
            await client.indices.delete({ index: JOBS_INDEX });
        }

        console.log(`Creating index ${JOBS_INDEX}...`);
        await client.indices.create({
            index: JOBS_INDEX,
            body: {
                mappings: {
                    properties: {
                        title: { type: 'text' },
                        company: { type: 'keyword' },
                        location: { type: 'text' },
                        description: { type: 'text' },
                        salary: { type: 'text' },
                        url: { type: 'keyword' },
                        postedDate: { type: 'date' },
                        source: { type: 'keyword' }
                    }
                }
            }
        });

        // Medical Candidates Index
        const candidatesExists = await client.indices.exists({ index: CANDIDATES_INDEX });
        if (candidatesExists) {
            console.log(`Index ${CANDIDATES_INDEX} exists. Deleting...`);
            await client.indices.delete({ index: CANDIDATES_INDEX });
        }

        console.log(`Creating index ${CANDIDATES_INDEX}...`);
        await client.indices.create({
            index: CANDIDATES_INDEX,
            body: {
                mappings: {
                    properties: {
                        name: { type: 'text' },
                        title: { type: 'text' },
                        location: { type: 'text' },
                        skills: { type: 'text' },
                        experience: { type: 'text' },
                        profileUrl: { type: 'keyword' },
                        source: { type: 'keyword' }
                    }
                }
            }
        });

        console.log('Indexes created successfully.');
    } catch (error) {
        console.error('Error setting up indexes:', error);
    }
}

createIndexes();
