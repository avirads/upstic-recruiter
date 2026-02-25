# Medical Jobs & Candidates Indexing Pipeline

This project manages the data pipeline for indexing UK medical jobs and candidates into Elasticsearch.

## Prerequisites

- Node.js
- Elasticsearch running locally (default: `http://localhost:9200`)

## Setup

1.  Install dependencies:
    ```bash
    npm install
    ```
2.  Configure `.env` file:
    ```
    ELASTICSEARCH_NODE=http://localhost:9200
    ```

## Usage

- **Refresh Jobs**: `npm run refresh:jobs`
- **Refresh Candidates**: `npm run refresh:candidates`
- **Start Control Server**: `npm start`
