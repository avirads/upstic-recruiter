# Hackathon Challenges and Learnings

During the development of **Upstic Recruiter**, we focused on creating a seamless agentic experience for medical job discovery.

### 1. Natural Language to Semantic Search
Traditional search bars often fail when users provide descriptive queries.
- **The Challenge**: How to translate "High paying night-shift nurse roles in London" into a precise database query.
- **The Solution**: We integrated **Elasticsearch Hybrid Search**. By combining vector-based semantic relevance with traditional keyword filters, we ensure that the recruiter's intent is understood even when exact tags are missing.

### 2. Geo-Reasoning in Real-Time
Visualizing the healthcare market requires more than just plotting coordinates.
- **The Challenge**: Managing thousands of job points on a map without degrading performance.
- **The Solution**: We used **Elasticsearch Geo-Aggregation**. This allows us to cluster results dynamically based on the map's viewport, providing a high-level view of job density while allowing deep dives into specific hospital trusts.

### 3. Maintaining Conversational Context
A truly agentic chat interface must remember the "path" of a search.
- **The Challenge**: If a user asks "Show me those nurses again," the agent needs to know what "those" refers to.
- **The Solution**: We implemented a **contextual buffer** in the Chat agent. It tracks the previous Elasticsearch query parameters, allowing users to iteratively refine their searches (e.g., "...and now filter for just the NHS roles") through simple dialogue.

### 4. System Coordination
Connecting disparate UI events with the LLM and the Elasticsearch hub.
- **The Challenge**: Ensuring the "Map" and "Jobs" list stay in sync as the Chat agent modifies the search state.
- **The Solution**: We centralized our state management around the **Elasticsearch Index**, using it as the single source of truth for all discovery components.
