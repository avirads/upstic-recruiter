# Upstic Recruiter System Architecture

Upstic Recruiter follows a modular, agentic architecture where **Elasticsearch** serves as the central reasoning and retrieval hub for specialized medical job data.

## System Diagram (High-Level)
```
[ User UI ] <---------------- SSE (Real-time Status) ----------------+
      |                                                              |
      v                                                              |
[ Node.js Portal (3002) ]                                            |
      |                                                              |
      |--> [ Elasticsearch ] <--- (Discovery & Interaction Hub) -----+
      |                                                              |
      v                                                              |
[ Map & Discovery Agents ]                                           |
      |                                                              |
      v                                                              |
[ Chat / Reasoning Agent ] ------------------------------------------+
      | (Local LLM / Ollama Interaction)
```

## Modular Breakdown

### 1. The Real-time Frontend (Vanilla JS + CSS)
A dark-themed, premium UI focused on interactive job discovery. It features dedicated modules for List search, Interactive Maps, and an AI Chat assistant.

### 2. Search & Discovery Engine (Elasticsearch)
The core "Brain" of the system.
- **Job Index**: Stores thousands of medical jobs (Reed/NHS) with rich metadata.
- **Discovery Hub**: Uses hybrid queries to connect user intent with relevant roles.
- **Geo-Processing**: Leveraging Elastic to calculate proximity and regional density for healthcare roles.

### 3. Interaction Agent (Node.js)
The bridge between user queries and AI reasoning.
- **Reasoning**: Uses local Ollama integration to translate natural language queries into Elastic-compatible parameters.
- **Contextual Awareness**: Maintains the conversational state for the Chat interface, allowing for iterative job refining.

## Data Flow
1. **Query**: User enters a natural language request (Jobs/Map/Chat).
2. **Translation**: The agent interprets the intent (e.g., "Find me nurse roles within 10 miles").
3. **Retrieval**: Elasticsearch performs high-speed hybrid and geo-keyword matching.
4. **Visualization**: Results are plotted on the interactive map or listed with AI-generated relevance summaries.
5. **Interactive Loop**: User continues the conversation in the Chat panel to refine or ask questions about the results.
