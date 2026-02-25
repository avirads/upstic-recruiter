# Upstic Recruiter: Smart Medical Job Discovery & Interaction Agent

## The Problem
Navigating the healthcare job market is complex for both recruiters and candidates. Traditional platforms often rely on rigid keyword matching, failing to account for the nuanced skills required in medical roles or the critical importance of geographic proximity. Furthermore, the volume of available roles across different trusts and private providers makes it difficult for seekers to find truly relevant opportunities through a unified, intelligent interface.

## The Solution
**Upstic Recruiter** transforms the job discovery process into an interactive, agent-led experience. By positioning Elasticsearch as the central "Reasoning Engine," the platform focuses on three high-impact agentic pillars:

1.  **Intelligent Discovery Agent (Jobs)**: Moving beyond simple filters, our discovery agent uses **Elasticsearch Hybrid Search** (Semantic + Keyword) to interpret natural language intent. Searching for "Specialized nursing roles in London with competitive pay" triggers a multi-layered query that understands context, not just tokens.
2.  **Geo-Aware Reasoning Agent (Map)**: Our geospatial agent visualizes the healthcare landscape in real-time. It doesn't just plot points; it calculates job density, clusters and allows users to "Ask the Map" queries like "NHS roles near transport hubs," leveraging Elastic's powerful geo-processing capabilities.
3.  **Conversational Interaction Agent (Chat)**: A dedicated AI chat interface allows users to interact with the job pool using raw reasoning. The agent acts as a recruiter's assistant, summarizing job requirements and helping bridge the gap between candidate inquiries and job metadata.

## Elasticsearch Features Used
- **Hybrid Search**: Combining vector-like semantic relevance with traditional keyword filtering.
- **Geographic Search**: Sorting and filtering candidates based on distance from medical facilities.
- **Fast Analytics**: Real-time status tracking and extraction activity monitoring.

## 2-3 Features We Liked
- **Elasticsearch Mapping Permissiveness**: During the hackathon, we appreciated how easily we could adjust index mappings (like disabling date detection for messy legacy data) to get prototypes running quickly.
- **Performance**: The sub-second retrieval of candidates even with complex filtering allows for a truly interactive, real-time matching experience.

## Challenges Overcome
- **Data Standardization**: Mapping diverse resume dates into strictly formatted ISO dates for Elasticsearch was a major challenge. We solved this by using the LLM as a "pre-processor" to normalize formats before they hit the index.
- **Processing Timeouts**: Heavy professional resumes often triggered LLM timeouts. We optimized our pipeline by increasing timeout margins and refining prompt rules to gracefully handle excessive professional overflow into a dedicated `notes` section.
