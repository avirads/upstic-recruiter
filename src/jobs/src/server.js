const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { ensureAllMappings } = require('./services/elasticService');
const config = require('./services/config');

// Routers
const systemRouter = require('./routes/system');
const jobsRouter = require('./routes/jobs');
const candidatesRouter = require('./routes/candidates');

const app = express();
const PORT = config.PORT;

const cron = require('node-cron');
const { updateAllJobs } = require('./jobs/update_all_jobs');

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Mount Routers
app.use('/api', systemRouter.router);
app.use('/api', jobsRouter);
app.use('/api/candidates', candidatesRouter);

// Static files
app.use(express.static(path.join(__dirname, 'public')));

// Root redirect or serve index
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Cron tasks
cron.schedule('0 0 * * *', () => {
    updateAllJobs();
});

// Start Server
async function start() {
    try {
        console.log("Checking Elasticsearch mappings...");
        await ensureAllMappings();

        const server = app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });

        // Prevention of premature exit
        process.on('SIGTERM', () => server.close());
    } catch (error) {
        console.error("Failed to start server:", error);
        process.exit(1);
    }
}

start();
