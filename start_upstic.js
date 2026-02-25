const dotenv = require('dotenv');
const dotenvExpand = require('dotenv-expand');
const myEnv = dotenv.config();
dotenvExpand.expand(myEnv);
const { spawn, execSync } = require('child_process');
const path = require('path');
const os = require('os');

// Querying the OS at runtime
const platform = os.platform();
const isWin = platform === 'win32';
const isMac = platform === 'darwin';
const isLinux = platform === 'linux';

console.log('\x1b[1m\x1b[34m%s\x1b[0m', '🔍 Environment Detection:');
console.log(`- Operating System: ${os.type()} (${platform})`);
console.log(`- Architecture: ${os.arch()}`);
console.log(`- Processor: ${os.cpus()[0].model}`);
console.log('-------------------------------------------');

// Command resolution based on OS
const pythonCmd = isWin ? 'python' : 'python3';

// Optional: Dependency check
function checkCommand(cmd) {
    try {
        execSync(`${cmd} --version`, { stdio: 'ignore' });
        return true;
    } catch (e) {
        return false;
    }
}

const hasBun = checkCommand('bun');
if (!hasBun) {
    console.log('\x1b[33m[WARNING]\x1b[0m Bun.js not found. AI Formatter might fail to start if it requires Bun.');
}

const services = [
    {
        name: 'Portal (Port 3002)',
        command: 'node',
        args: ['src/jobs/src/server.js'],
        cwd: process.cwd(),
        color: '\x1b[36m' // Cyan
    },
    {
        name: 'AI Formatter',
        command: hasBun ? 'bun' : 'node',
        args: hasBun
            ? ['run', 'src/candidates/formatter/formatter_watcher.js']
            : ['src/candidates/formatter/formatter_watcher.js'], // Fallback if it's node compatible
        cwd: process.cwd(),
        color: '\x1b[35m' // Magenta
    },
    {
        name: 'Extraction Watcher',
        command: pythonCmd,
        args: ['src/candidates/watcher/watcher.py'],
        cwd: process.cwd(),
        color: '\x1b[32m' // Green
    }
];

console.log('\x1b[1m\x1b[34m%s\x1b[0m', '🚀 Starting Upstic Recruiter Services...');
console.log('-------------------------------------------');

services.forEach(service => {
    console.log(`${service.color}[${service.name}]\x1b[0m Starting...`);

    const proc = spawn(service.command, service.args, {
        cwd: service.cwd,
        shell: true,
        env: process.env
    });

    proc.stdout.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
            if (line.trim()) {
                console.log(`${service.color}[${service.name}]\x1b[0m ${line}`);
            }
        });
    });

    proc.stderr.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
            if (line.trim()) {
                // Heuristic to check if this is a false error (e.g. Python logging to stderr by default)
                const isActuallyLog = line.includes('INFO') || line.includes('DEBUG') || line.includes('WARN');
                if (isActuallyLog) {
                    console.log(`${service.color}[${service.name}]\x1b[0m ${line}`);
                } else {
                    console.error(`${service.color}[${service.name}]\x1b[31m [ERROR] ${line}\x1b[0m`);
                }
            }
        });
    });

    proc.on('close', (code) => {
        console.log(`${service.color}[${service.name}]\x1b[0m Exited with code ${code}`);
    });
});

process.on('SIGINT', () => {
    console.log('\n\x1b[1m\x1b[33m%s\x1b[0m', '🛑 Shutting down all services...');
    process.exit();
});
