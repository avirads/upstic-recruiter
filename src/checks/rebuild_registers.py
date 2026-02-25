import os

CHECKS_DIR = 'src/checks'

prof_bodies = [
    {
        'key': 'hcpc', 
        'title': 'HCPC', 
        'desc': 'Allied Health Professionals: Radiographers, Occupational Therapists, Paramedics, etc.',
        'fields': [
            {'label': 'Profession', 'type': 'select', 'options': ['Select profession', 'Radiographer', 'Paramedic', 'Physiotherapist', 'Occupational Therapist']},
            {'label': 'Registration Number', 'type': 'text', 'placeholder': 'e.g. PH12345'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'nmc', 
        'title': 'NMC', 
        'desc': 'Nurses (Nursing & Midwifery Council): Validates registration for nurses and midwives in the UK.',
        'fields': [
            {'label': 'NMC PIN', 'type': 'text', 'placeholder': 'e.g. 12A3456B'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'gmc', 
        'title': 'GMC', 
        'desc': 'Doctors (General Medical Council): Checks the List of Registered Medical Practitioners for doctors.',
        'fields': [
            {'label': 'GMC Number', 'type': 'text', 'placeholder': '7 digits'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'gphc', 
        'title': 'GPhC', 
        'desc': 'Pharmacists (General Pharmaceutical Council): Verifies registration for pharmacists and pharmacy technicians.',
        'fields': [
            {'label': 'Search Type', 'type': 'select', 'options': ['Select search type', 'Pharmacist', 'Pharmacy Technician']},
            {'label': 'Registration Number', 'type': 'text', 'placeholder': '7 digits'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'gdc', 
        'title': 'GDC', 
        'desc': 'Dentists (General Dental Council): Validates registration for dentists and dental care professionals.',
        'fields': [
            {'label': 'GDC Registration Number', 'type': 'text', 'placeholder': '4-6 digits'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'goc', 
        'title': 'GOC', 
        'desc': 'Optometrists (General Optical Council): Checks the register for optometrists and dispensing opticians.',
        'fields': [
            {'label': 'Registration Number', 'type': 'text', 'placeholder': 'e.g. 01-12345'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'gcc', 
        'title': 'GCC', 
        'desc': 'Chiropractors (General Chiropractic Council): Verifies registration for chiropractors.',
        'fields': [
            {'label': 'Registration Number', 'type': 'text', 'placeholder': '5 digits'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'gosc', 
        'title': 'GOsC', 
        'desc': 'Osteopaths (General Osteopathic Council): Validates registration for osteopaths.',
        'fields': [
            {'label': 'Registration Number', 'type': 'text', 'placeholder': '4-5 digits'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'swe', 
        'title': 'SWE', 
        'desc': 'Social Workers (Social Work England): Checks the register for qualified social workers in England.',
        'fields': [
            {'label': 'Registration Number', 'type': 'text', 'placeholder': 'e.g. SW90486'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'psni', 
        'title': 'PSNI', 
        'desc': 'Pharmacists in NI (Pharmaceutical Pharmacists in Northern Ireland): Verifies registration for pharmacists in Northern Ireland.',
        'fields': [
            {'label': 'PSNI Number', 'type': 'text', 'placeholder': 'Enter PSNI number'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    },
    {
        'key': 'nhs', 
        'title': 'NHS', 
        'desc': 'NHS Performers List: A mandatory secondary check for GPs, Optometrists, and Dentists wanting to work in NHS primary care.',
        'fields': [
            {'label': 'NPL Registration Number', 'type': 'text', 'placeholder': 'Enter NPL registration number'},
            {'label': 'First Name', 'type': 'text', 'placeholder': 'First Name'},
            {'label': 'Last Name', 'type': 'text', 'placeholder': 'Last Name'}
        ]
    }
]

def generate_fields_html(fields):
    html = ""
    for field in fields:
        html += f'<div style="margin-bottom: 16px;">\n'
        html += f'    <label style="display: block; font-size: 0.85rem; margin-bottom: 8px; color: var(--text-main); font-weight: 500;">{field["label"]}</label>\n'
        if field['type'] == 'select':
            html += f'    <select class="search-input" style="width: 100%; box-sizing: border-box; background: var(--bg); border: 1px solid var(--border); color: var(--text-main); padding: 10px; border-radius: 6px;">\n'
            for opt in field['options']:
                html += f'        <option>{opt}</option>\n'
            html += f'    </select>\n'
        else:
            html += f'    <input type="text" class="search-input" style="width: 100%; box-sizing: border-box; background: var(--bg); border: 1px solid var(--border); color: var(--text-main); padding: 10px; border-radius: 6px;" placeholder="{field["placeholder"]}">\n'
        html += f'</div>\n'
    return html

# Generate the master single-page Professional Registers component
tabs_html = ""
for b in prof_bodies:
    active_class = " active" if b['key'] == 'hcpc' else ""
    # We use data attributes instead of href to avoid page navigations
    tabs_html += f'<button class="reg-tab{active_class}" data-body="{b["key"]}">{b["title"]}</button>\n                            '

forms_html = ""
for b in prof_bodies:
    display_style = "block" if b['key'] == 'hcpc' else "none"
    fields_html = generate_fields_html(b['fields'])
    forms_html += f"""
    <div id="form-{b['key']}" class="reg-body-form" style="display: {display_style};">
        <div class="form-section-container">
            <div class="form-section">
                {fields_html}
                <button class="btn btn-jobs" style="width: 100%; justify-content: center; margin-top: 20px; background: #5865F2; border-color: #5865F2;">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px;">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                        <path d="M9 12l2 2 4-4"></path>
                    </svg>
                    Verify
                </button>
            </div>
            <div class="info-section card" style="background: rgba(88, 101, 242, 0.05); border-color: rgba(88, 101, 242, 0.2); margin-top: 0; padding: 20px; border-radius: 10px;">
                <h3 style="color: #5865F2; margin-bottom: 12px; font-size: 1rem; display: flex; align-items: center; gap: 8px;">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                    </svg>
                    Statutory Regulator: {b['title']}
                </h3>
                <p class="card-desc" style="font-size: 0.85rem; margin-bottom: 16px; color: var(--text-dim); line-height: 1.5;">{b['desc']}</p>
                <p class="card-desc" style="font-size: 0.85rem; margin-bottom: 8px; font-weight: 500;">How it works:</p>
                <ul style="padding-left: 20px; font-size: 0.8rem; color: var(--text-dim); margin-bottom: 16px; line-height: 1.5;">
                    <li>Connects to official regulatory body registers</li>
                    <li>Validates registration/PIN numbers</li>
                    <li>Checks status, restrictions, and expiry</li>
                    <li>Captures official verification proof</li>
                </ul>
            </div>
        </div>
    </div>"""

# Single HTML structure for hcpc/index.html which is injected
master_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Professional Registers Prototype</title>
    <link rel="stylesheet" href="../../jobs/src/public/style.css">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        .reg-tab {{
            background: var(--surface);
            border: 1px solid var(--border);
            color: var(--text-main);
            padding: 8px 16px;
            cursor: pointer;
            border-radius: 6px;
            font-size: 0.85rem;
            text-align: center;
            text-decoration: none;
            display: inline-block;
            font-family: inherit;
        }}
        .reg-tab.active {{
            background: #5865F2;
            border-color: #5865F2;
            color: #fff;
        }}
        .form-section-container {{
            display: grid;
            grid-template-columns: 2fr 1fr;
            gap: 20px;
        }}
        @media (max-width: 768px) {{
            .form-section-container {{
                grid-template-columns: 1fr;
            }}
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
                        <h2 class="card-title" style="font-size: 1.2rem; margin: 0;">Professional Registers</h2>
                        <p class="card-desc" style="margin: 0; margin-top: 4px;">NMC, GMC, HCPC and other professional bodies</p>
                    </div>
                </div>
            </div>

            <div class="check-details-grid" style="display: none; grid-template-columns: 1fr; gap: 20px; margin-top: 20px; border-top: 1px solid var(--border); padding-top: 20px;">
                <div style="margin-bottom: 16px;">
                    <label style="display: block; font-size: 0.85rem; margin-bottom: 8px; color: var(--text-main); font-weight: 500;">Regulatory Body</label>
                    <div style="display: flex; flex-wrap: wrap; gap: 8px;" class="reg-tabs-container">
                        {tabs_html}
                    </div>
                </div>
                
                <div class="reg-forms-container">
                    {forms_html}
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
</body>
</html>"""

# ONLY save the master version to hcpc/index.html (which is what inject_main_app.py uses)
folder = os.path.join(CHECKS_DIR, 'hcpc')
os.makedirs(folder, exist_ok=True)
with open(os.path.join(folder, 'index.html'), 'w', encoding='utf-8') as f:
    f.write(master_html)

print("Reverted Professional Register to the previous functional single-page state.")
