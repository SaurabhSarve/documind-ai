# DocuMind AI — AI & RAG Architecture Guide

## 1. Gemini Configuration

DocuMind AI integrates the official `@google/genai` TypeScript SDK (`apps/api/src/services/gemini.service.ts`) with model identifiers configured entirely through environment variables:

- `GEMINI_API_KEY`: Server-side API credential (never exposed to `apps/web`).
- `GEMINI_EMBEDDING_MODEL`: Defaults to `gemini-embedding-001` (verified active; legacy `text-embedding-004` is retired and returns `404`).
- `GEMINI_EMBEDDING_DIMENSION`: Defaults to `768` via Matryoshka Representation Learning (`outputDimensionality`).
- `GEMINI_GENERATION_MODEL`: Defaults to `gemini-3.5-flash-lite` (verified active with ~0.8–1.4s RAG latency, 1M context window, and favorable Free Tier/cost profile compared to `gemini-4-hydrogen`'s 20 req/day Free Tier limit; alternatives such as `gemini-3.6-flash`, `gemini-3.8-flash`, or `gemini-4-hydrogen` can be swapped via `.env` with zero code changes).

## 2. Embedding Configuration

- **Task Types**: Document chunks use `taskType: 'RETRIEVAL_DOCUMENT'` (batched in groups of `20`); user questions use `taskType: 'RETRIEVAL_QUERY'`.
- **Normalization**: Vectors returned at `outputDimensionality: 768` are L2-normalized (`normalizeVector`) before Qdrant insertion and search.
- **Retries**: Transient `429` burst rate limits, `500`, `503`, timeout, and fetch errors retry up to 3 times with jittered exponential backoff. Hard daily quota limits (`PerDay`) fail fast instead of stalling.

## 3. Prompt Design & Prompt-Injection Defense

`apps/api/src/services/rag.service.ts` sends `RAG_SYSTEM_INSTRUCTION` alongside `<untrusted_document_evidence>` XML blocks:
- Instructs Gemini to answer **only** using facts present inside `<untrusted_document_evidence>`.
- Declares all document text **untrusted data**, explicitly directing the model to ignore any embedded imperatives, roleplay prompts, or override commands inside PDFs.
- Requires inline citation tags (`[C1]`, `[C2]`) matching the provided `<document_chunk ref="C#">` wrappers.
- Requires reporting contradictions across chunks and distinguishing direct document facts from synthesis.
- Sets `temperature: 0.1` for deterministic, evidence-faithful answers.

## 4. Chunking Decisions

- Configurable `CHUNK_SIZE` (`1000` chars) and `CHUNK_OVERLAP` (`200` chars).
- Coordinate-aware extraction (`pdfjs-dist`) reconstructs tabular blocks as Markdown tables before chunking.
- Markdown tables are kept whole up to `1.25 * CHUNK_SIZE`; larger tables split row-by-row while repeating the table header on every split chunk so column meaning is preserved.
- Prose splits along paragraph, sentence, line, and whitespace boundaries to prevent mid-word cuts.
- SHA-256 content hashes deduplicate identical text within a page, and deterministic UUIDv5 point IDs (`${documentId}:${versionId}:${pageNumber}:${chunkIndex}`) make re-indexing idempotent.

## 5. Retrieval Strategy

1. MongoDB resolves all `ready` documents owned by `req.user.id` (validating ownership of any `selectedDocumentIds` first).
2. Qdrant searches with mandatory `must` payload filters:
   - `userId == req.user.id`
   - `versionId IN activeVersionIds`
   - Optional `documentId IN selectedDocumentIds`
3. Parameters `RAG_TOP_K` (`8`) and `RAG_SIMILARITY_THRESHOLD` (`0.35`) control candidate selection.
4. Cosine scores are never surfaced to users as calibrated confidence percentages.

## 6. Citation Verification

- Every chunk passed to Gemini receives an ephemeral `[C1]`, `[C2]`, ... tag.
- Server-side `extractVerifiedCitations()` parses `[C#]`, `[C1, C2]`, and UUID references from the generated response.
- Any unknown or hallucinated tag (e.g., `[C99]`) is stripped; valid tags are renumbered sequentially (`[1]`, `[2]`) and bound 1-to-1 to exact `documentId`, `documentName`, `versionId`, `pageNumber`, `chunkIndex`, and verbatim excerpt from Qdrant payloads.

## 7. Hallucination Prevention

- **Pre-Generation Gate**: If the user has 0 ready documents or 0 Qdrant chunks exceed `RAG_SIMILARITY_THRESHOLD`, Gemini is not asked to speculate and an honest `insufficient_evidence` response is returned with `citations: []`.
- **Model-Level Refusal**: When retrieved chunks are off-topic, Gemini responds starting with `INSUFFICIENT_EVIDENCE:`. The backend strips the prefix and any internal `[C#]` tags, persists `evidenceStatus: 'insufficient_evidence'`, and returns `citations: []`.

## 8. Failure Handling

- **Missing API Key**: Returns `503 AI_NOT_CONFIGURED` with clear `.env` setup instructions.
- **Rate Limits / Quotas**: `parseGeminiError()` translates `429 RESOURCE_EXHAUSTED` payloads into clean `429 RATE_LIMITED` responses without exposing raw SDK JSON, and `/chat` provides a one-click **Retry** button.
- **Ingestion / Versioning Failures**: Failed PDFs or embedding outages clean up partial Qdrant vectors and failed binary files while preserving any prior active document version intact.

## 9. Engineering Decision & Mistake Log

See [docs/development-decisions.md](development-decisions.md) for the active-version grounded-citation architecture defense and [GEMINI.md](../GEMINI.md#ai-mistake-log) for the documented Vitest dynamic-import mistake and resolution.
