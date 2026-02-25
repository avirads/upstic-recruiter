import os
import sys
import shutil
import subprocess
import time
import json
import requests
import platform
import logging
import tempfile

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

SERVER_URL = "http://localhost:3002/api/candidates/status-update"

def notify_server(filename, status, message, metrics=None):
    try:
        payload = {
            "filename": filename,
            "status": status,
            "message": message,
            "service": "extraction_watcher"
        }
        if metrics:
            payload["metrics"] = metrics
        requests.post(SERVER_URL, json=payload, timeout=2)
    except requests.exceptions.RequestException as e:
        logger.warning(f"Failed to notify server: {e}")

def get_libreoffice_command():
    """Detects LibreOffice executable based on the operating system."""
    system = platform.system()
    
    if system == "Windows":
        # Check specific paths first
        common_paths = [
            r"C:\Program Files\LibreOffice\program\soffice.exe",
            r"C:\Program Files (x86)\LibreOffice\program\soffice.exe"
        ]
        for path in common_paths:
            if os.path.exists(path):
                return path
        # Fallback to PATH
        return "soffice"
        
    elif system == "Darwin": # macOS
        mac_path = "/Applications/LibreOffice.app/Contents/MacOS/soffice"
        if os.path.exists(mac_path):
            return mac_path
        return "soffice"
        
    else: # Linux and others
        return "libreoffice"

def extract_document(input_file, output_dir):
    import base64
    start_time = time.time()
    basename = os.path.basename(input_file)
    filename_noext, ext = os.path.splitext(basename)
    ext = ext.lower().lstrip('.')
    
    # Detect template from path
    abs_path = os.path.abspath(input_file)
    path_parts = abs_path.replace('\\', '/').split('/')
    template = "UNKNOWN"
    for part in ["CV"]:
        if part in path_parts:
            template = part
            break
    
    # Prepend template to output filename for formatter_watcher.js
    # Avoid double-prefixing if basename already starts with template_
    if basename.startswith(f"{template}_"):
        output_filename = f"{basename}.txt"
    else:
        output_filename = f"{template}_{basename}.txt"
    output_file = os.path.join(output_dir, output_filename)
    
    notify_server(basename, "STARTING", f"Processing {template}...")
    logging.info(f"Template detected: {template} | Processing {input_file} -> {output_file}")
    
    try:
        if ext == 'pdf':
            script_dir = os.path.dirname(os.path.abspath(__file__))
            pdf_extract_script = os.path.join(script_dir, "pdf_extract.py")
            
            if os.path.exists(pdf_extract_script):
                subprocess.run([sys.executable, pdf_extract_script, input_file, output_file], check=True)
            else:
                logging.error(f"pdf_extract.py not found at {pdf_extract_script}")
                raise FileNotFoundError("pdf_extract.py not found")
                
        elif ext in ['doc', 'docx', 'rtf']:
            # Use LibreOffice for conversion
            soffice_cmd = get_libreoffice_command()
            
            with tempfile.TemporaryDirectory() as temp_dir:
                cmd = [
                    soffice_cmd,
                    "--headless",
                    "--convert-to", "txt:Text",
                    input_file,
                    "--outdir", temp_dir
                ]
                
                logging.info(f"Running LibreOffice command: {' '.join(cmd)}")
                subprocess.run(cmd, check=True, timeout=30)
                
                generated_file_temp = os.path.join(temp_dir, f"{filename_noext}.txt")
                
                if os.path.exists(generated_file_temp):
                    if os.path.exists(output_file):
                        os.remove(output_file)
                    shutil.move(generated_file_temp, output_file)
                else:
                    raise FileNotFoundError(f"LibreOffice failed to generate {generated_file_temp}")
                
        else:
            logging.warning(f"Unsupported file type: {ext}")
            return False

        end_time = time.time()
        duration = end_time - start_time
        
        if os.path.exists(output_file):
            notify_server(basename, "SUCCESS", f"Extraction completed for {basename}", metrics={"extraction_time": int(duration * 1000)})
            
                

                
        return True

    except Exception as e:
        logging.error(f"Extraction failed: {e}", exc_info=True)
        notify_server(basename, "ERROR", f"Extraction failed: {str(e)}")
        
        # Quarantine the file to prevent blocking the queue
        try:
            failed_dir = os.path.join(os.path.dirname(output_dir), "failed_elastic_requests")
            if not os.path.exists(failed_dir):
                os.makedirs(failed_dir, exist_ok=True)
            
            quarantine_path = os.path.join(failed_dir, basename)
            logging.info(f"Quarantining failed file to: {quarantine_path}")
            shutil.move(input_file, quarantine_path)
        except Exception as qe:
            logging.error(f"Failed to quarantine file: {qe}")
            
        return False

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python extractor.py <input_file> <output_dir>")
        sys.exit(1)
        
    in_file = sys.argv[1]
    out_dir = sys.argv[2]
    extract_document(in_file, out_dir)
