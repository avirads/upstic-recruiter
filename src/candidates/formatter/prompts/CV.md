Fill the yaml file CV.yaml in the templates directory with the data from the extracted file adhering to the below rules:

1. Map all relevant professional information from the source text to the corresponding elements in the YAML structure.
2. If there are multiple jobs or qualifications beyond the 3 slots in the template, prioritize the 3 most recent/relevant ones in the main sections, and move the rest of the professional history into the 'notes' section.
3. If specific professional details do not fit in the predefined 'personal_details', 'contact_and_location', 'employment_history', or 'education_history' sections, extract them cleanly into the 'notes' section.
4. You may add custom keys under the 'notes' section to categorize additional data (e.g., 'skills', 'certifications', 'volunteer_work').
5. If data for an element is missing, omit the element or leave it null. Do not use placeholders like "N/A".
6. Do not omit any significant professional content from the source; ensure it is captured either in the specific sections or in 'notes'.
7. Output only the final YAML content without conversational text.
8. Never hallucinate data that is not present in the source.