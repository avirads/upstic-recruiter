const { readdir } = require("fs/promises");
const { join } = require("path");

// Fix path: go up 2 levels from src/uploader
const UPLOAD_DIR = join(process.cwd(), "..", "..", "data", "uploads");

async function check() {
    try {
        console.log(`Checking: ${UPLOAD_DIR}`);
        const files = await readdir(UPLOAD_DIR, { recursive: true });
        console.log("Files found:");
        files.forEach(f => console.log(`"${f}"`));
    } catch (e) {
        console.error(e);
    }
}

check();
