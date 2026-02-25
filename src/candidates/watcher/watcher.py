import sys
import time
import os
import logging

from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
from extractor import extract_document

# Configure logging
# Redirecting to stdout so use of stderr doesn't cause false [ERROR] flags in the orchestrator
logging.basicConfig(level=logging.INFO,
                    format='%(asctime)s - %(message)s',
                    datefmt='%Y-%m-%d %H:%M:%S',
                    stream=sys.stdout)

class DocumentHandler(FileSystemEventHandler):
    def __init__(self, output_dir):
        self.output_dir = output_dir

    def on_created(self, event):
        if not event.is_directory:
            self.process(event.src_path)

    def on_moved(self, event):
        if not event.is_directory:
            self.process(event.dest_path)

    def process(self, file_path):
        filename = os.path.basename(file_path)
        # Skip temporary files or hidden files
        if filename.startswith('.') or filename.startswith('~') or filename.endswith('.tmp'):
            return

        logging.info(f"New file detected: {file_path}")
        
        # Detect template from path
        abs_root = os.path.dirname(os.path.abspath(file_path))
        path_parts = abs_root.replace('\\', '/').split('/')
        template = "UNKNOWN"
        for part in ["CV"]:
            if part in path_parts:
                template = part
                break
        
        if filename.startswith(f"{template}_"):
            output_filename = f"{filename}.txt"
        else:
            output_filename = f"{template}_{filename}.txt"
        output_path = os.path.join(self.output_dir, output_filename)
        
        if os.path.exists(output_path):
            logging.info(f"Skipping {filename}: Already extracted at {output_path}")
            return

        extract_document(file_path, self.output_dir)

def sync_existing_files(watch_dir, output_dir):
    """Process files that already exist in the directory."""
    logging.info("Syncing existing files...")
    for root, _, files in os.walk(watch_dir):
        for file in files:
            file_path = os.path.join(root, file)
            filename = os.path.basename(file_path)
            
            # Skip hidden/temp files
            if filename.startswith('.') or filename.startswith('~') or filename.endswith('.tmp'):
                continue

            # Detect template from path
            abs_root = os.path.abspath(root)
            path_parts = abs_root.replace('\\', '/').split('/')
            template = "UNKNOWN"
            for part in ["CV"]:
                if part in path_parts:
                    template = part
                    break
            
            if filename.startswith(f"{template}_"):
                output_filename = f"{filename}.txt"
            else:
                output_filename = f"{template}_{filename}.txt"
            output_path = os.path.join(output_dir, output_filename)
            
            if not os.path.exists(output_path):
                logging.info(f"Found unextracted file: {filename} (Template: {template})")
                extract_document(file_path, output_dir)

if __name__ == "__main__":
    # Default paths (relative to script location)
    # Assumes structure: src/watcher/watcher.py
    # Data uploads: ../../data/uploads
    # Data extracted: ../../data/extracted
    
    script_dir = os.path.dirname(os.path.abspath(__file__))
    default_watch_dir = os.path.join(script_dir, "..", "..", "..", "data", "uploads")
    default_output_dir = os.path.join(script_dir, "..", "..", "..", "data", "extracted")
    
    # Allow override via args
    watch_dir = sys.argv[1] if len(sys.argv) > 1 else default_watch_dir
    output_dir = sys.argv[2] if len(sys.argv) > 2 else default_output_dir
    
    # Ensure absolute paths
    watch_dir = os.path.abspath(watch_dir)
    output_dir = os.path.abspath(output_dir)
    
    if not os.path.exists(watch_dir):
        logging.error(f"Watch directory does not exist: {watch_dir}")
        sys.exit(1)
        
    os.makedirs(output_dir, exist_ok=True)
    
    logging.info(f"Starting watcher on: {watch_dir}")
    logging.info(f"Output directory: {output_dir}")
    
    # 2. Start watching
    event_handler = DocumentHandler(output_dir)
    observer = Observer()
    observer.schedule(event_handler, watch_dir, recursive=True)
    observer.start()
    
    try:
        # Initial sync and periodic retry for unfinished files
        sync_existing_files(watch_dir, output_dir)
        while True:
            time.sleep(30)
            sync_existing_files(watch_dir, output_dir)
    except KeyboardInterrupt:
        observer.stop()
    observer.join()
