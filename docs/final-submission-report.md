# DocuMind AI — Final Submission Report

## 1. Project Overview

**DocuMind AI** (*Your Documents. Your Answers. Your Knowledge.*) is a multi-tenant, evidence-grounded Retrieval-Augmented Generation (RAG) document intelligence platform built for the ViralLens Full Stack Engineer take-home assignment.

- **Workspace**: `C:\Users\Saurabh\.gemini\antigravity\scratch\documind-ai`
- **Repository**: `https://github.com/SaurabhSarve/documind-ai` (`PRIVATE`, branch `main`)

## 2. Implemented Features

- User registration, login, logout, and session persistence via HTTP-only JWT cookies.
- Multi-PDF drag-and-drop upload, `%PDF-` signature validation, MIME & size limits, filename search, and live processing status polling.
- Authenticated inline PDF preview (`GET /api/documents/:id/content` + modal viewer).
- Coordinate-aware page-by-page PDF extraction (`pdfjs-dist`), Markdown table reconstruction, empty-page detection, and `tesseract.js` OCR fallback.
- Boundary-preserving, table-aware chunking with SHA-256 deduplication and deterministic UUIDv5 Qdrant point IDs.
- Semantic vector indexing and retrieval in Qdrant (`gemini-embedding-001` at `768` dimensions).
- Evidence-grounded RAG answer generation (`gemini-3.5-flash-lite`) with server-verified `[1]`/`[2]` page-level citations and Source Citations inspection panel.
- Honest `insufficient_evidence` refusal when retrieved chunks lack supporting facts, plus contradictory-document synthesis.
- Multi-conversation history, multi-document scoping, error retry actions, and conversation deletion.
- Atomic verify-before-activate document version replacement (`v1` -> `v2`) with automatic `superseded` marking and old vector/file cleanup.
- Multi-layer verified document deletion across MongoDB, Qdrant (`count === 0`), disk storage, and conversation document references.

## 3. Technology Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, shadcn-style UI components, Lucide icons
- **Backend**: Node.js 20, Express.js, TypeScript, Zod, Multer 2.x, Helmet, Express Rate Limit
- **Database**: MongoDB + Mongoose
- **Vector Store**: Qdrant (`@qdrant/js-client-rest`)
- **AI**: Google Gemini API (`@google/genai`) — `gemini-embedding-001` (`768` dims) and `gemini-3.5-flash-lite` (env-configurable)
- **PDF & OCR**: `pdfjs-dist`, `@napi-rs/canvas`, `tesseract.js`
- **Testing & Demo**: Vitest, Supertest, `mongodb-memory-server`, `pdf-lib`, Playwright, `ffmpeg-static`, `ffprobe-static`

## 4. Authentication & Security

- Passwords hashed with `bcryptjs`; JWT signed with `JWT_SECRET` and delivered in HTTP-only cookies.
- Server-derived `req.user.id` enforced on every route; client-supplied `userId` fields are ignored.
- All MongoDB queries filter by `userId`; all Qdrant vector searches enforce `userId` AND `versionId IN activeVersionIds`.
- Prompt-injection defense isolates retrieved document excerpts inside `<untrusted_document_evidence>` tags and validates citations server-side against retrieved chunk IDs.
- Automated tests verify cross-user isolation (`404` / `0` vector hits), path-traversal sanitization, and invalid file rejection.

## 5. Document Processing, RAG & Citation Mechanism

1. PDFs are validated, saved via `StorageProvider`, parsed page-by-page (`pdfjs-dist`), converted to Markdown tables where column gaps exist, and OCR-processed via `tesseract.js` on raster-only pages.
2. Chunks (`CHUNK_SIZE=1000`, `CHUNK_OVERLAP=200`) are embedded with `gemini-embedding-001` (`RETRIEVAL_DOCUMENT`, `768` dims, L2-normalized) and upserted to Qdrant.
3. At query time, `gemini-embedding-001` (`RETRIEVAL_QUERY`) embeds the question, Qdrant searches only the authenticated user's active `ready` document versions above `RAG_SIMILARITY_THRESHOLD` (`0.35`), and `gemini-3.5-flash-lite` answers strictly from `<untrusted_document_evidence>`.
4. `extractVerifiedCitations()` maps `[C#]` tags to sequential `[1]`, `[2]` badges bound to exact Qdrant payload metadata and strips internal tags from `INSUFFICIENT_EVIDENCE:` refusals.

## 6. Versioning & Deletion

- **Versioning**: New versions are extracted, embedded, and verified in Qdrant (`countByVersion >= chunks.length`) *before* `activeVersionId` flips in MongoDB. Prior versions become `superseded` and their vectors/files are cleaned up. Failed replacements clean up partial artifacts while leaving the existing active version untouched.
- **Deletion**: Sets `processingStatus = 'deleting'`, deletes and verifies `0` remaining Qdrant vectors, removes all stored version files, cleans `Conversation.selectedDocumentIds`, and deletes the MongoDB document.

## 7. Verification Summary (Separated by Execution Type)

### A. Deterministic Unit & API Integration Tests (`npm test`)
- **Command**: `npm test` (via `npm run test:all`)
- **Infrastructure**: `mongodb-memory-server`, `InMemoryVectorStore`, `DeterministicTestGeminiProvider`
- **Result**: **PASS** — **9 test files, 21 tests passed, 0 failed**.
  - Covers auth (`4`), document upload/preview/isolation (`2`), PDF/table/OCR/25-page chunking (`3`), Gemini error mapping (`2`), ingestion & vector isolation (`2`), RAG grounding & citation normalization (`3`), conversations (`1`), versioning & partial-deletion recovery (`2`), cross-user security (`2`).

### B. Live Infrastructure Integration Tests (`npm run test:live`)
- **Command**: `npm run test:live`
- **Infrastructure**: Real MongoDB (`127.0.0.1:27017`), Real Docker Qdrant (`127.0.0.1:6333`), Real Gemini API (`gemini-embedding-001` + `gemini-3.5-flash-lite`), Real Tesseract OCR
- **Result**: **PASS** — **1 test file, 4 tests passed, 0 failed** (Duration: `20.36s`).
  - Covers Qdrant `768`-dim collection & `/api/health`, real OCR on a raster-only invoice PDF (`usedOcr: true`), 6-page handbook table/page-6 citations, `insufficient_evidence` refusal, contradictory SLA synthesis, prompt-injection resistance, cross-user isolation, `v1`->`v2` replacement, and verified `0`-vector deletion.

### C. TypeScript & Production Builds (`npm run test:all`)
- **Result**: **PASS** — `tsc --noEmit` (`@documind/shared`, `@documind/api`, `@documind/web`) and production builds (`shared` + `api` + `web` `next build`, 10 routes) completed with 0 errors.

### D. Automated End-to-End Browser Demo & Recording (`npm run demo:record`)
- **Infrastructure**: Live built API (`http://localhost:4000`), live Next.js web (`http://localhost:3000`), live MongoDB, live Docker Qdrant, live Gemini API, headless Chrome via Playwright, `ffmpeg-static`, `ffprobe-static`.
- **Result**: **PASS** — Recorded full 9-scene workflow (`artifacts/demo/DocuMind_AI_Demo.mp4`: `1920x1080`, `30 FPS`, `h264`, `191.20s` / `3m 11.20s`, `4,207,982` bytes, verified via `ffprobe` and extracted PNG frame inspection).

## 8. Known Limitations

- The recorded demo MP4 is a silent UI demonstration (`audio: none`); no synthetic audio track was added.
- OCR defaults to English (`eng`) via `tesseract.js`.
- In-process background ingestion and in-memory rate limiting target single-instance deployments (Redis recommended for multi-replica scaling).
- `S3StorageProvider` is stubbed behind `StorageProvider` (`LocalStorageProvider` is active).
- Cloud hosting (Vercel/Atlas/Qdrant Cloud) is documented in `README.md` but not deployed externally in this assignment environment.
