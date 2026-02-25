#!/bin/bash
# Upstic Recruiter - Cross-platform Startup Script (Linux/macOS)
# This script launches the unified Node.js startup controller.

echo "-------------------------------------------"
echo "🚀 Starting Upstic Recruiter Services..."
echo "-------------------------------------------"

# Check if Node.js is installed
if ! command -v node &> /dev/null
then
    echo "❌ Error: Node.js is not installed. Please install Node.js to continue."
    exit 1
fi

# Run the unified startup script
node start_upstic.js
