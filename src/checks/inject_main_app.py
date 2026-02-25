import os
import re

html_file = r'd:\balu\ATSAI\agentic_recruiter\src\jobs\src\public\index.html'

with open(html_file, 'r', encoding='utf-8') as f:
    html = f.read()

checks_dir = r'd:\balu\ATSAI\agentic_recruiter\src\checks'

# The user specifically highlighted 16 checks by separating Professional Registers:
subdirs = [
    'dbs-update-service',
    'right-to-work',
    'id-verification',
    'dvla',
    'employer-checking-service',
    'certificate-of-sponsorship',
    'hpan-checks',
    'ofqual-qualifications',
    'training-certificates',
    'ukvi-check',
    'hcpc'
]

combined_checks = ''
for d in subdirs:
    path = os.path.join(checks_dir, d, 'index.html')
    if os.path.exists(path):
        with open(path, 'r', encoding='utf-8') as f:
            content = f.read()
            # Extract the actual inner container block `div.card.expanded-check-card ...`
            # and ignore body, head, etc. 
            match = re.search(r'(<div class="card expanded-check-card[\s\S]*?)<script>', content)
            if not match:
                # Fallback if the regex doesn't hit <script>
                match = re.search(r'(<div class="card expanded-check-card[\s\S]*?)</body>', content)
            
            if match:
                extract = match.group(1).strip()
                # Remove the extra closing panel div from the prototype
                if extract.endswith('</div>'):
                    extract = extract.rsplit('</div>', 1)[0].strip()
                
                # Wrap it loosely so it stacks nicely
                combined_checks += '<div class="check-item container" style="margin-bottom: 20px;">\n' + extract + '\n</div>\n'
            else:
                print(f"Skipped {d} - pattern not found")
    else:
         print(f"Skipped {d} - file not found")

start_marker = r'<!-- ── CHECKS PANEL ── -->'
end_marker = r'<!-- FOOTER -->'

# Remove everything from section-desc closing div to FOOTER
# The container usually looks like:
# <div class="panel" id="panel-checks">
#   <div class="section-header">...</div>
#   ... checks here ...
# <!-- FOOTER -->

html_out = re.sub(
    r'(<div class="panel" id="panel-checks">[\s\S]*?<p class="section-desc">.*?</p>\s*</div>\s*)([\s\S]*?)(\s*</main>)', 
    rf'\1\n' + combined_checks.replace('\\', '\\\\') + r'\n</div>\n\3', 
    html
)

script_addition = """
<script>
    document.addEventListener("DOMContentLoaded", () => {
        document.body.addEventListener("click", (e) => {
            const cardHeader = e.target.closest(".card-header");
            if (cardHeader) {
                const card = cardHeader.closest(".expanded-check-card");
                if (card) {
                    const detailsGrid = card.querySelector(".check-details-grid");
                    const resultsGrid = card.querySelector(".check-results-grid");
                    
                    if (detailsGrid) {
                        const isCollapsed = getComputedStyle(detailsGrid).display === "none";
                        if (isCollapsed) {
                            detailsGrid.style.display = "grid";
                            if (resultsGrid) resultsGrid.style.display = "grid";
                            cardHeader.style.paddingBottom = "16px";
                            cardHeader.style.borderBottom = "1px solid var(--border)";
                        } else {
                            detailsGrid.style.display = "none";
                            if (resultsGrid) resultsGrid.style.display = "none";
                            cardHeader.style.paddingBottom = "0px";
                            cardHeader.style.borderBottom = "none";
                        }
                    }
                }
            }

            // Tab switching logic for Professional Registers
            const tab = e.target.closest(".reg-tab");
            if (tab) {
                e.preventDefault();
                e.stopPropagation();
                
                const card = tab.closest(".expanded-check-card");
                const targetBody = tab.getAttribute("data-body");
                
                // Update tabs
                const tabs = card.querySelectorAll(".reg-tab");
                tabs.forEach(t => t.classList.remove("active"));
                tab.classList.add("active");
                
                // Update forms
                const forms = card.querySelectorAll(".reg-body-form");
                forms.forEach(f => f.style.display = "none");
                const targetForm = card.querySelector("#form-" + targetBody);
                if (targetForm) targetForm.style.display = "block";
            }
        });
    });
</script>
"""

if "cardHeader.closest" not in html_out:
    html_out = html_out.replace('</body>', script_addition + '\n</body>')

with open(html_file, 'w', encoding='utf-8') as f:
    f.write(html_out)

print("Injected 16 check prototypes back into main app HTML.")
