# DocuMind AI — Engineering & Development Decisions

## 1. Grounded-First Retrieval & Atomic Version Activation

**Decision**: Every answer must be grounded in authorized, version-correct document evidence, with verifiable source citations.

- **Implementation**:
  1. Active version IDs are resolved from MongoDB *for the authenticated user* before querying Qdrant.
  2. Qdrant search filters simultaneously on `userId` and `versionId IN activeVersionIds`.
  3. New document versions are processed, embedded, upserted, and verified in Qdrant *before* flipping `activeVersionId` in MongoDB.
  4. Citations returned to the user are bound to retrieved chunk IDs, guaranteeing exact `documentId`, `documentName`, and `pageNumber` provenance.
- **Why**: Prevents stale version leakage during updates, eliminates cross-tenant data leakage even if a single filter layer fails, and prevents the LLM from hallucinating page numbers.

## 2. Gemini Model Selection & Configurability

- **Embedding Model**: `gemini-embedding-001` (replacing retired `text-embedding-004`), configured at `768` dimensions via Matryoshka Representation Learning (`outputDimensionality`) with `RETRIEVAL_DOCUMENT` and `RETRIEVAL_QUERY` task types.
- **Generation Model**: `gemini-3.5-flash-lite` (replacing `gemini-4-hydrogen` after live evaluation showed `gemini-4-hydrogen` hits a 20 req/day Free Tier ceiling while `gemini-3.5-flash-lite` delivers ~1s RAG latency, 1M context window, and strong `[C#]`/refusal/injection compliance; configurable via `GEMINI_GENERATION_MODEL`).
- Both model names and dimensions are environment-configurable.

## 3. PDF Extraction with `pdfjs-dist` + Heuristic Table Detection + Optional OCR

- Instead of flat `pdf-parse` text dumps (which lose reliable page boundaries and table column alignment), DocuMind AI uses `pdfjs-dist` to extract positioned text items per page.
- Items sharing vertical bands are grouped into rows and aligned X-positions are formatted into Markdown tables so tabular figures remain coherent inside chunks.
- Pages with near-zero extractable text trigger OCR via `tesseract.js` + `@napi-rs/canvas` (configurable via `ENABLE_OCR`) when available.

## 4. Honest Evidence Thresholding (No Fake Confidence Percentages)

- Cosine similarity scores are used only as a configurable retrieval threshold (`RAG_SIMILARITY_THRESHOLD`) and ranking signal, never misrepresented to users as a calibrated "94% confidence" metric.
