#!/bin/bash
# Ensures we are in the correct directory first
cd "$(dirname "$0")"

# Relative paths (resolved by watch_folder.sh via realpath)
WATCH_DIR="../../data/uploads/"
EXTRACTINFO_SCRIPT="$(pwd)/extract_text.sh"
OUTPUT_DIR="../../data/extracted"

# Ensure execute permission
chmod +x "$EXTRACTINFO_SCRIPT"

# Run the watcher - it takes 3 args: <dir_to_watch> <script_to_run> <output_dir>
./watch_folder.sh "$WATCH_DIR" "$EXTRACTINFO_SCRIPT" "$OUTPUT_DIR" &
