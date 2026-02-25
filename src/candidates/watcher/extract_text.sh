#!/bin/bash
# Extract text using pdf_extract.py (for PDF) and headless LibreOffice (for DOC/DOCX/RTF)
# Usage: ./extract_text.sh <input_file> [output_base_dir]

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

input_file="$1"
output_dir="${2:-.}" # Default to current dir if not provided

# Server address for notifications
SERVER_URL="http://localhost:3000/status-update"

function notify_server() {
    local status="$1"
    local message="$2"
    curl -s -X POST "$SERVER_URL" \
        -H "Content-Type: application/json" \
        -d "{\"filename\": \"$basename\", \"status\": \"$status\", \"message\": \"$message\"}" > /dev/null
}

# Use the output directory directly, do not create subdirectories
mkdir -p "$output_dir"

ext=$(echo "${input_file##*.}" | tr '[:upper:]' '[:lower:]')
basename=$(basename -- "$input_file")
basename_noext="${basename%.*}"

output_file="$output_dir/${basename_noext}.${ext}.txt"

start_time=$(date +%s.%N)
notify_server "STARTING" "Extraction started for $basename"

if [ "$ext" == "pdf" ]; then
    # Use pdf_extract.py (pdfminer.six with CID resolution)
    echo "Processing PDF: $input_file"
    python3 "$SCRIPT_DIR/pdf_extract.py" "$input_file" "$output_file"
    exit_code=$?
else
    # Use LibreOffice for doc, docx, rtf
    echo "Processing $ext with LibreOffice: $input_file"
    libreoffice --headless --convert-to txt:Text "$input_file" --outdir "$output_dir"
    exit_code=$?

    # Rename to include extension in filename
    if [ -f "$output_dir/${basename_noext}.txt" ]; then
        mv "$output_dir/${basename_noext}.txt" "$output_file" 2>/dev/null
    fi
fi
end_time=$(date +%s.%N)
duration=$(echo "$end_time - $start_time" | bc)

if [ -f "$output_file" ]; then
    echo "Done: $output_file"
    notify_server "SUCCESS" "Extraction completed for $basename"
    
    # Run SCORE Benchmark with production duration
    BENCHMARKS_DIR="$SCRIPT_DIR/../../data/benchmarks"
    mkdir -p "$BENCHMARKS_DIR"
    echo "Running SCORE Benchmark (Duration: ${duration}s)..."
    python3 "$SCRIPT_DIR/score_compare.py" "$input_file" "$output_file" "$BENCHMARKS_DIR/${basename}_score.html" "$duration"
else
    echo "Error: Extraction failed for $input_file"
    notify_server "ERROR" "Extraction failed for $basename"
    exit ${exit_code:-1}
fi
