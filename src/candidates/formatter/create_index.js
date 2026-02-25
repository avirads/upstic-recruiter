const client = require('../../jobs/src/services/elasticClient');
const config = require('../../jobs/src/services/config');

const indexName = 'medical-candidates';

async function createIndex() {
    try {
        const exists = await client.indices.exists({ index: indexName });
        if (exists) {
            console.log(`Deleting existing index ${indexName}...`);
            await client.indices.delete({ index: indexName });
        }

        console.log(`Creating index ${indexName}...`);
        await client.indices.create({
            index: indexName,
            body: {
                mappings: {
                    properties: {
                        personal_details: {
                            properties: {
                                first_name: { type: "text" },
                                last_name: { type: "text" },
                                date_of_birth: {
                                    type: "date",
                                    format: "dd/MM/yyyy||MMM yyyy||MMMM yyyy||MM/yyyy||yyyy||strict_date_optional_time"
                                }
                            }
                        },
                        contact_and_location: {
                            properties: {
                                email: { type: "keyword" },
                                phone_number_1: { type: "keyword" },
                                phone_number_2: { type: "keyword" },
                                address: {
                                    properties: {
                                        address_line_1: { type: "text" },
                                        address_line_2: { type: "text" },
                                        address_line_3: { type: "text" },
                                        post_town: { type: "keyword" },
                                        county: { type: "keyword" },
                                        postcode: { type: "keyword" }
                                    }
                                }
                            }
                        },
                        employment_history: {
                            type: "nested",
                            properties: {
                                job_title: { type: "text" },
                                employer: { type: "text" },
                                start_date: {
                                    type: "date",
                                    format: "dd/MM/yyyy||MMM yyyy||MMMM yyyy||MM/yyyy||yyyy||strict_date_optional_time"
                                },
                                end_date: {
                                    type: "keyword"
                                },
                                responsibilities: { type: "text" }
                            }
                        },
                        education_history: {
                            type: "nested",
                            properties: {
                                qualification: { type: "text" },
                                institution: { type: "text" },
                                year: { type: "keyword" },
                                grade: { type: "keyword" }
                            }
                        },
                        notes: {
                            properties: {
                                section_1: { type: "text" },
                                section_2: { type: "text" },
                                section_3: { type: "text" }
                            }
                        }
                    }
                }
            }
        });

        console.log(`Index ${indexName} created successfully.`);
    } catch (e) {
        console.error(`Error: ${e.message}`);
    }
}

createIndex();
