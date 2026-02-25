const dotenv = require('dotenv');
const dotenvExpand = require('dotenv-expand');
const path = require('path');

// Load environment variables from root .env
const myEnv = dotenv.config({ path: path.join(__dirname, '..', '..', '..', '.env') });
dotenvExpand.expand(myEnv);

module.exports = {
    PORT: process.env.PORT || 3002,
    ELASTICSEARCH_NODE: process.env.ELASTICSEARCH_NODE || 'http://localhost:9200',
    ELASTIC_USER: process.env.ELASTIC_USER || 'elastic',
    ELASTIC_PASSWORD: process.env.ELASTIC_PASSWORD || 'kpVKEkqu',
    OLLAMA_HOST: process.env.OLLAMA_HOST || 'localhost',
    OLLAMA_PORT: process.env.OLLAMA_PORT || 11434,
    LLM_MODEL: process.env.LLM_MODEL || 'qwen2.5:7b-instruct',
    AGENT_ID: process.env.AGENT_ID || 'agent_recruiter',
    REED_API_KEY: process.env.REED_API_KEY,
    REED_CLIENT_ID: process.env.REED_CLIENT_ID,
    KIBANA_URL: process.env.KIBANA_URL || 'http://localhost:5601',
    DATA_DIR: path.join(__dirname, '..', '..', '..', '..', 'data')
};
