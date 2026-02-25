const { Client } = require('@elastic/elasticsearch');
const config = require('./config');

const client = new Client({
    node: config.ELASTICSEARCH_NODE,
    auth: {
        username: config.ELASTIC_USER,
        password: config.ELASTIC_PASSWORD
    },
    tls: {
        rejectUnauthorized: false
    },
    tls: {
        rejectUnauthorized: false
    },
    maxRetries: 3,
    requestTimeout: 30000,
    connectionTimeout: 30000
});

module.exports = client;
