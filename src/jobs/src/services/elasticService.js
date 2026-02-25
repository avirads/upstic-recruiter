const client = require('./elasticClient');

async function ensureMapping(indexName) {
    try {
        const indexExists = await client.indices.exists({ index: indexName });
        if (!indexExists) {
            await client.indices.create({
                index: indexName,
                body: {
                    mappings: {
                        properties: {
                            location_coord: { type: 'geo_point' },
                            postedDate: { type: 'date', format: 'strict_date_optional_time||epoch_millis' },
                            specialty: { type: 'keyword' }
                        }
                    }
                }
            });
            console.log(`Created index ${indexName} with geo_point mapping.`);
        } else {
            // Update mapping in case it's missing geo_point
            await client.indices.putMapping({
                index: indexName,
                body: {
                    properties: {
                        location_coord: { type: 'geo_point' }
                    }
                }
            });
        }
    } catch (e) {
        console.warn(`Could not ensure mapping for ${indexName}: ${e.message}`);
    }
}

async function ensureAllMappings() {
    console.log("Checking and ensuring Elasticsearch indexes exist...");
    await ensureMapping('medical_jobs_reed');
    await ensureMapping('medical_jobs_nhs');
    await ensureMapping('medical-candidates');
}

async function bulkIndex(indexName, data, idField) {
    if (!data || data.length === 0) {
        console.log('No data to index.');
        return;
    }

    await ensureMapping(indexName);

    console.log(`Purging index ${indexName}...`);
    try {
        await client.deleteByQuery({
            index: indexName,
            body: {
                query: {
                    match_all: {}
                }
            },
            refresh: true
        });
    } catch (e) {
        console.log(`Purge failed (index might be empty/missing), continuing. Error: ${e.message}`);
    }

    console.log(`Indexing ${data.length} documents into ${indexName}...`);

    const operations = data.flatMap(doc => [
        { index: { _index: indexName, _id: doc[idField] } }, // Using a unique ID if available, otherwise ES generates one
        doc
    ]);

    const bulkResponse = await client.bulk({ refresh: true, body: operations });

    if (bulkResponse.errors) {
        const erroredDocuments = [];
        bulkResponse.items.forEach((action, i) => {
            const operation = Object.keys(action)[0];
            if (action[operation].error) {
                erroredDocuments.push({
                    status: action[operation].status,
                    error: action[operation].error,
                    operation: operations[i * 2],
                    document: operations[i * 2 + 1]
                });
            }
        });
        console.log('Errors during bulk indexing:', erroredDocuments);
    } else {
        console.log(`Successfully indexed ${data.length} documents.`);
    }
}

async function searchIndex(indexName, { query = '', from = 0, size = 20 } = {}) {
    const body = (query && query !== '*')
        ? { query: { multi_match: { query, fields: ['title', 'company', 'location', 'specialty', 'description', 'agency'] } } }
        : { query: { match_all: {} } };

    const result = await client.search({
        index: indexName,
        from,
        size,
        sort: [{ postedDate: { order: 'desc', unmapped_type: 'date' } }],
        body,
    });

    return {
        total: result.hits.total?.value ?? result.hits.total,
        hits: result.hits.hits.map(h => h._source),
    };
}

module.exports = { client, bulkIndex, searchIndex, ensureAllMappings, ensureMapping };
