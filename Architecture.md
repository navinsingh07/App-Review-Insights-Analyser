# Architecture: GROWW Weekly Pulse + Fee Explainer Pipeline

## 1) Goal
Build an automated Product Ops pipeline for **GROWW** that transforms raw App/Play Store reviews into a **"Weekly Product Pulse"** and a **"Fee Explainer"** utility.

1.  **Ingestion**: Fetch 8-12 weeks of GROWW reviews using `google-play-scraper`.
2.  **Cleaning**: Filter reviews < 5 words and remove all PII (usernames, IDs).
3.  **Classification (Groq - Llama 3.3 70B)**: Identify 3-5 themes and categorize reviews.
4.  **Synthesis (Gemini 1.5 Flash)**: Generate a <250-word weekly pulse and a "Fee Explainer" from a provided URL.
5.  **Action (MCP)**:
    *   **Google Docs MCP**: Append a structured JSON payload to a specific Doc.
    *   **Gmail MCP**: Create a formatted email draft for internal review.

## 2) System Overview
The pipeline is orchestrated as a phase-wise workflow:

1.  **Phase 1: Ingestion & PII Filtering**
    *   Target: `com.nextbillion.groww`
    *   Logic: Filter by date (last 8-12 weeks). Retain rating, text, and date. Remove title.
    *   Safety: Ensure `pii_filter` removes mentions of names or phone numbers.
2.  **Phase 2: Theme Analysis (Groq)**
    *   **Step 2a**: Analyze a stratified sample (150 reviews) to define 3-5 "Theme Slugs" (e.g., `kyc_issues`, `payment_failure`).
    *   **Step 2b**: Batch-process all reviews to map them to these slugs.
3.  **Phase 3: Pulse & Fee Generation (Gemini)**
    *   **Weekly Pulse**: 3 Top Themes + 3 Verbatim Quotes + 3 Action Ideas.
    *   **Fee Explainer**: Scrape/Parse a specific GROWW/INDMoney URL (e.g., Exit Load info). Generate 3 factual bullets, 2 source links, and a "Last Checked" timestamp.
4.  **Phase 4: Approval-Gated MCP Actions**
    *   **Combined JSON Construction**: Merge Pulse and Fee data into one JSON object.
    *   **MCP Execution**: Append to Google Doc and create Gmail draft (only after approval).

## 3) File Structure
The codebase follows this structure:

```text
/data
  /reviews: For raw and processed JSON reviews.
/src/phases: Modular scripts for each phase (Ingestion, Classification, Generation).
/src/mcp: Integration logic for the Model Context Protocol tools.
.env: Store GROQ_API_KEY, GEMINI_API_KEY, and GOOGLE_DOC_ID.
```

## 4) Required Data Models

### 4.1 `ReviewRecord`
```json
{
  "reviewId": "string",
  "rating": 1,
  "text": "string",
  "date": "YYYY-MM-DD"
}
```
*Note: `text` is PII sanitized.*

### 4.2 `WeeklyPulse`
```json
{
  "themes": ["string"],
  "quotes": ["string"],
  "action_ideas": ["string"]
}
```

### 4.3 `FeeScenario`
```json
{
  "scenario_name": "string",
  "bullets": ["string"],
  "source_links": ["string"],
  "last_checked": "ISO-8601"
}
```

### 4.4 `CombinedPayload`
```json
{
  "weekly_pulse": {
    "themes": ["string"],
    "quotes": ["string"],
    "action_ideas": ["string"]
  },
  "fee_scenario": {
    "scenario_name": "string",
    "bullets": ["string"],
    "source_links": ["string"],
    "last_checked": "ISO-8601"
  },
  "meta": {
    "package_id": "com.nextbillion.groww",
    "week_start": "YYYY-MM-DD",
    "week_end": "YYYY-MM-DD"
  }
}
```

## 5) Approval-Gated Logic
The pipeline must show the final outputs and ask, **"Shall I append to the Doc and create the email draft?"** before calling any MCP tools.

### MCP Execution Examples:
```javascript
call_tool("google_docs", "append_text", { doc_id: "...", content: json_string })
call_tool("gmail", "create_draft", { to: "user@example.com", subject: "...", body: "..." })
```

## 6) Constraints
- **PII removal is non-negotiable** before any data hits any LLM.
- **8-12 week timeframe** must be strictly followed.
- **Fees are facts-only** with no advice or recommendations.
- **Final outputs require manual approval** before external calls.
