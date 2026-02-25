#!/bin/bash
# Usage:   ./watch_folder.sh "/path/to/your/folder" "/full/path/to/extract_text.sh" "/path/to/output/folder"
# Example: ./watch_folder.sh "~/Documents/Incoming"  "$(pwd)/extract_text.sh" "~/Documents/Extracted"

if [ $# -ne 3 ]; then
    echo "Usage: $0 <watch_directory> <extract_script_path> <output_directory>"
    echo "Example:"
    echo "   $0 ~/Documents/Incoming  $(pwd)/extract_text.sh ~/Documents/Extracted"
    exit 1
fi

WATCH_DIR="$1"
EXTRACT_SCRIPT="$2"
OUTPUT_DIR="$3"

# Make sure paths are absolute
WATCH_DIR=$(realpath "$WATCH_DIR")
EXTRACT_SCRIPT=$(realpath "$EXTRACT_SCRIPT")
mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR=$(realpath "$OUTPUT_DIR")

if [ ! -d "$WATCH_DIR" ]; then
    echo "Error: See directory does not exist: $WATCH_DIR"
    exit 1
fi

if [ ! -x "$EXTRACT_SCRIPT" ]; then
    echo "Error: Script not found or not executable: $EXTRACT_SCRIPT"
    exit 1
fi

echo "Starting watcher on:   $WATCH_DIR"
echo "Will run:               $EXTRACT_SCRIPT <newfile> \"$OUTPUT_DIR\""
echo "Output to:             $OUTPUT_DIR"

# Step 1: Sync existing files
echo "Syncing existing files..."
function sync_existing_files() {
    find "$WATCH_DIR" -type f | while read -r existing_file; do
        filename=$(basename "$existing_file")
        # Checking if corresponding .txt exists (e.g. CV_test.pdf -> CV_test.pdf.txt)
        if [ ! -f "$OUTPUT_DIR/${filename}.txt" ]; then
            echo "   [RESUME] Found unextracted file: $filename"
            "$EXTRACT_SCRIPT" "$existing_file" "$OUTPUT_DIR"
        fi
    done
}
sync_existing_files

echo "Live watcher active. Press Ctrl+C to stop..."
echo ""

inotifywait -m -r -q \
    --event close_write \
    --event moved_to \
    --format '%w%f' \
    "$WATCH_DIR" \
    | while read -r newfile; do
        # Absolute path for the extract script to avoid issues
        current_script=$(realpath "$0")
        current_dir=$(dirname "$current_script")
        
        # Skip directories (only act on files)
        if [ -f "$newfile" ]; then
            echo "[$(date '+%Y-%m-%d %H:%M:%S')] New file detected: $newfile"
            echo "   → Running: $EXTRACT_SCRIPT \"$newfile\" \"$OUTPUT_DIR\""
            "$EXTRACT_SCRIPT" "$newfile" "$OUTPUT_DIR"
            echo "   → Finished"
            echo ""
        fi
    done