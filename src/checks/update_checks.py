import os
import re
import shutil

CHECKS_DIR = '.'

directories = [
    'dbs-update-service',
    'right-to-work',
    'id-verification',
    'dvla',
    'employer-checking-service',
    'certificate-of-sponsorship',
    'hpan-checks',
    'ofqual-qualifications',
    'training-certificates',
    'ukvi-check'
]

professional_registers = {
    'nmc': ('NMC', 'Nurses (Nursing & Midwifery Council)'),
    'gmc': ('GMC', 'Doctors (General Medical Council)'),
    'hcpc': ('HCPC', 'Allied Health Professionals'),
    'gphc': ('GPhC', 'Pharmacists'),
    'gdc': ('GDC', 'Dentists'),
    'goc': ('GOC', 'Optometrists')
}

template_html = """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{title} Prototype</title>
    <link rel="stylesheet" href="../../jobs/src/public/style.css">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        body {{
            background-color: var(--bg);
            color: var(--text-main);
            font-family: 'Inter', sans-serif;
            padding: 40px;
        }}
        .card-header {{
            cursor: pointer;
            transition: background-color 0.2s;
        }}
        .card-header:hover {{
            background-color: rgba(255, 255, 255, 0.02);
        }}
    </style>
</head>
<body>
    <div class="panel active">
        <div class="card expanded-check-card check-item" style="border-color: #5865F2;">
            <div class="card-header" style="padding-bottom: 0px; border-bottom: none;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <div class="check-icon-badge" style="background: #5865F2; width: 48px; height: 48px; border-radius: 12px; display: flex; align-items: center; justify-content: center; color: white;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                        </svg>
                    </div>
                    <div>
                        <h2 class="card-title" style="font-size: 1.2rem; margin: 0;">{title}</h2>
                        <p class="card-desc" style="margin: 0; margin-top: 4px;">{desc}</p>
                    </div>
                </div>
            </div>

            <div class="check-details-grid" style="display: none; grid-template-columns: 2fr 1fr; gap: 20px; margin-top: 20px; border-top: 1px solid var(--border); padding-top: 20px;">
                <div class="form-section">
                    <div style="margin-bottom: 16px;">
                        <label style="display: block; font-size: 0.85rem; margin-bottom: 8px; color: var(--text-main);">Registration Number</label>
                        <input type="text" class="search-input" style="width: 100%; box-sizing: border-box; background: var(--bg); border: 1px solid var(--border); color: var(--text-main); padding: 10px; border-radius: 6px;" placeholder="e.g. 1234567">
                    </div>
                    <div style="margin-bottom: 16px;">
                        <label style="display: block; font-size: 0.85rem; margin-bottom: 8px; color: var(--text-main);">Last Name</label>
                        <input type="text" class="search-input" style="width: 100%; box-sizing: border-box; background: var(--bg); border: 1px solid var(--border); color: var(--text-main); padding: 10px; border-radius: 6px;" placeholder="Last name">
                    </div>
                    <button class="btn btn-jobs" style="width: 100%; justify-content: center; margin-top: 20px; background: #5865F2; border-color: #5865F2;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px;">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                            <path d="M9 12l2 2 4-4"></path>
                        </svg>
                        Verify
                    </button>
                </div>
                <div class="info-section card" style="background: rgba(88, 101, 242, 0.05); border-color: rgba(88, 101, 242, 0.2);">
                    <h3 style="color: #5865F2; margin-bottom: 12px; font-size: 1rem; display: flex; align-items: center; gap: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                        </svg>
                        Statutory Regulator: {title}
                    </h3>
                    <p class="card-desc" style="font-size: 0.85rem; margin-bottom: 16px;">{desc}.</p>
                    <p class="card-desc" style="font-size: 0.85rem; margin-bottom: 8px; font-weight: 500;">How it works:</p>
                    <ul style="padding-left: 20px; font-size: 0.8rem; color: var(--text-dim); margin-bottom: 16px; line-height: 1.5;">
                        <li>Connects to official regulatory body registers</li>
                        <li>Validates registration/PIN numbers</li>
                        <li>Checks status, restrictions, and expiry</li>
                        <li>Captures official verification proof</li>
                    </ul>
                </div>
            </div>

            <div class="check-results-grid" style="display: none; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px;">
                <div class="card result-pane" style="background: var(--bg); box-shadow: none;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                        <h4 style="font-size: 0.9rem; margin: 0;">Live Status Result</h4>
                    </div>
                    <div class="empty-state" style="background: var(--surface); padding: 30px 20px; border-radius: 8px; text-align: center; color: var(--muted); border: 1px dashed var(--border);">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 12px; opacity: 0.5;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                        <div style="font-weight: 500; margin-bottom: 4px;">No Verification Performed Yet</div>
                        <div style="font-size: 0.8rem;">Click 'Verify' to check.</div>
                    </div>
                </div>
                <div class="card compliance-pane" style="background: var(--bg); box-shadow: none;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#238636" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 10 0 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                        <h4 style="font-size: 0.9rem; margin: 0;">Compliance Outcome</h4>
                    </div>
                    <div class="empty-state" style="background: var(--surface); padding: 30px 20px; border-radius: 8px; text-align: center; color: var(--muted); border: 1px dashed var(--border);">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 12px; opacity: 0.5;"><circle cx="12" cy="12" r="10"></circle><path d="M8 12l2 2 4-4"></path></svg>
                        <div style="font-weight: 500; margin-bottom: 4px;">No verification performed yet</div>
                        <div style="font-size: 0.8rem;">Click 'Verify' to check.</div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    
    <script>
        document.addEventListener('DOMContentLoaded', () => {{
            const cardHeader = document.querySelector('.card-header');
            const detailsGrid = document.querySelector('.check-details-grid');
            const resultsGrid = document.querySelector('.check-results-grid');
            
            if (cardHeader && detailsGrid) {{
                cardHeader.addEventListener('click', () => {{
                    const isCollapsed = detailsGrid.style.display === 'none';
                    if (isCollapsed) {{
                        detailsGrid.style.display = 'grid';
                        if (resultsGrid) resultsGrid.style.display = 'grid';
                        cardHeader.style.paddingBottom = '16px';
                        cardHeader.style.borderBottom = '1px solid var(--border)';
                    }} else {{
                        detailsGrid.style.display = 'none';
                        if (resultsGrid) resultsGrid.style.display = 'none';
                        cardHeader.style.paddingBottom = '0px';
                        cardHeader.style.borderBottom = 'none';
                    }}
                }});
            }}
        }});
    </script>
</body>
</html>"""

for key, (title, desc) in professional_registers.items():
    folder = os.path.join(CHECKS_DIR, key)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(template_html.format(title=title, desc=desc))
    directories.append(key)

# Clean up professional-registers if it exists and delete its contents
prof_reg_dir = os.path.join(CHECKS_DIR, 'professional-registers')
if os.path.exists(prof_reg_dir):
    shutil.rmtree(prof_reg_dir)

for d in directories:
    html_path = os.path.join(CHECKS_DIR, d, 'index.html')
    if not os.path.exists(html_path):
        continue
    with open(html_path, 'r', encoding='utf-8') as f:
        html = f.read()

    html = re.sub(r'<!-- Footer / Collapse Action -->\s*<div[^>]*?>\s*<button[^>]*?>[\s\S]*?</button>\s*</div>', '', html)
    
    if '<style>' not in html:
        html = html.replace('</head>', '<style>\n.card-header {\ncursor: pointer;\ntransition: background-color 0.2s;\n}\n.card-header:hover {\nbackground-color: rgba(255, 255, 255, 0.02);\n}\n</style>\n</head>')
    else:
        if '.card-header {' not in html:
            html = html.replace('<style>', '<style>\n.card-header { cursor: pointer; transition: background-color 0.2s; }\n.card-header:hover { background-color: rgba(255, 255, 255, 0.02); }')
            
    html = re.sub(r'class="card-header"\s*style="margin-bottom: 20px; border-bottom: 1px solid var\(--border\); padding-bottom: 16px;"', 'class="card-header" style="padding-bottom: 0px; border-bottom: none;"', html)
    
    html = re.sub(r'class="check-details-grid"\s*style="display: grid; grid-template-columns: 2fr 1fr; gap: 20px;"', 'class="check-details-grid" style="display: none; grid-template-columns: 2fr 1fr; gap: 20px; margin-top: 20px; border-top: 1px solid var(--border); padding-top: 20px;"', html)
    html = re.sub(r'class="check-results-grid"\s*style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px;"', 'class="check-results-grid" style="display: none; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px;"', html)
    
    html = re.sub(r'<h2 class="card-title" (style="[^"]*)">', r'<h2 class="card-title" \1; margin: 0;">', html)
    html = re.sub(r'<p class="card-desc">', r'<p class="card-desc" style="margin: 0; margin-top: 4px;">', html)
    
    script = """
    <script>
        document.addEventListener('DOMContentLoaded', () => {
            const cardHeader = document.querySelector('.card-header');
            const detailsGrid = document.querySelector('.check-details-grid');
            const resultsGrid = document.querySelector('.check-results-grid');
            
            if (cardHeader && detailsGrid) {
                cardHeader.addEventListener('click', () => {
                    const isCollapsed = detailsGrid.style.display === 'none';
                    if (isCollapsed) {
                        detailsGrid.style.display = 'grid';
                        if (resultsGrid) resultsGrid.style.display = 'grid';
                        cardHeader.style.paddingBottom = '16px';
                        cardHeader.style.borderBottom = '1px solid var(--border)';
                    } else {
                        detailsGrid.style.display = 'none';
                        if (resultsGrid) resultsGrid.style.display = 'none';
                        cardHeader.style.paddingBottom = '0px';
                        cardHeader.style.borderBottom = 'none';
                    }
                });
            }
        });
    </script>
</body>"""
    if '<script>' not in html:
        html = html.replace('</body>', script)

    with open(html_path, 'w', encoding='utf-8') as f:
        f.write(html)
        
print("Updated all check prototypes to 16, and fixed their collapsed styles")
