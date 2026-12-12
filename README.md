# DocuMind AI

**Your Documents. Your Answers. Your Knowledge.**

DocuMind AI is a full-stack, multi-tenant Retrieval-Augmented Generation (RAG) document intelligence platform built with Next.js App Router, Express, TypeScript, MongoDB, Qdrant, and the Google Gemini API.

---

## 1. Product Introduction

DocuMind AI allows users to register securely, upload arbitrary PDF documents, extract page-level text and tables (with OCR fallback for scanned pages), index vector embeddings in Qdrant, and ask questions across single or multiple documents with verifiable page-level citations.

## 2. Problem Statement

General-purpose AI chatbots lack private document grounding, invent plausible-sounding citations, retain stale information when documents are revised, and risk cross-tenant leakage in multi-user environments. DocuMind AI enforces server-derived ownership, atomic version replacement, verified vector deletion, and citation-bound RAG generation.

## 3. Features

- **Authentication & Sessions**: User registration, login, logout, `bcryptjs` password hashing, and JWT sessions in HTTP-only cookies.
- **PDF Document Management**: Drag-and-drop multi-PDF upload, `%PDF-` signature validation, filename search, live processing status polling, secure inline PDF preview, and detail inspection.
- **Page-Level PDF, Table & OCR Extraction**: Coordinate-aware extraction (`pdfjs-dist`), Markdown table formatting, empty-page detection, and `tesseract.js` OCR fallback via `@napi-rs/canvas`.
- **Configurable Chunking & Gemini Embeddings**: Table-preserving, boundary-aware chunking with `gemini-embedding-001` (`768` dimensions via MRL) and exponential-backoff retries.
- **Tenant-Isolated Qdrant Vector Search**: Mandatory `userId` and active `versionId` filters on every query.
- **Grounded RAG & Source Citations**: Untrusted-data prompt isolation, honest insufficient-evidence refusals, contradiction synthesis, and server-verified `[1]` citations mapped to document IDs, page numbers, and verbatim excerpts.
- **Multi-Conversation Workspace**: Persistent conversation history, multi-document scoping, error retry actions, and conversation deletion.
- **Atomic Document Versioning & Verified Deletion**: Zero stale-version leakage during replacement and multi-layer verified cleanup on deletion.

## 4. Technology Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, shadcn-style UI primitives, Lucide icons
- **Backend**: Node.js 20+, Express.js, TypeScript, Zod validation, Multer 2.x, Helmet, Express Rate Limit
- **Primary Database**: MongoDB 7 + Mongoose
- **Vector Database**: Qdrant (`@qdrant/js-client-rest`)
- **AI & Embeddings**: Google Gemini API (`@google/genai`) — `gemini-embedding-001` and `gemini-3.5-flash-lite` (both env-configurable)
- **PDF & OCR**: `pdfjs-dist`, `@napi-rs/canvas`, `tesseract.js`
- **Testing & Infra**: Vitest, Supertest, `mongodb-memory-server`, `pdf-lib`, Docker Compose

## 5. System Architecture

```text
documind-ai/
├── apps/
│   ├── web/                  # Next.js App Router UI (Landing, Auth, Dashboard, Docs, Chat, Settings)
│   └── api/                  # Express REST API, PDF/OCR pipeline, Gemini/Qdrant services, RAG engine
│       └── src/
│           ├── config/       # Env validation (Zod) and MongoDB connection
│           ├── controllers/  # Thin HTTP controllers
│           ├── middleware/   # Auth (JWT cookie), Zod validation, Multer PDF upload, rate limiting
│           ├── models/       # Mongoose User, Document, and Conversation schemas
│           ├── routes/       # /api/health, /api/auth, /api/documents, /api/chat, /api/conversations
│           ├── services/     # Auth, Storage, PDF/OCR, Chunking, Gemini, Qdrant, Ingestion, RAG, Conversations
│           ├── utils/        # AppError & asyncHandler
│           └── validators/   # Zod request schemas
├── packages/
│   └── shared/               # Shared TypeScript DTOs and error codes (@documind/shared)
├── docs/                     # architecture.md, security.md, ai-rag.md, development-decisions.md, demo-script.md
├── scripts/                  # verify-env.mjs, generate-demo-pdfs.mjs
├── tests/                    # security-integration.test.ts & live-integration.test.ts
└── docker-compose.yml
```

See [docs/architecture.md](docs/architecture.md) for architectural details and [docs/ai-rag.md](docs/ai-rag.md) for the complete AI & RAG configuration, prompt design, and citation verification guide.

## 6. RAG Workflow

1. **Authenticate**: Middleware verifies the HTTP-only JWT cookie and sets `req.user.id`.
2. **Resolve Active Versions**: MongoDB loads `ready` documents owned by `req.user.id` (rejecting any unauthorized `documentIds` with `404`).
3. **Embed Question**: `gemini-embedding-001` embeds the user query with `taskType: 'RETRIEVAL_QUERY'`.
4. **Filtered Qdrant Search**: Queries Qdrant with mandatory `must` filters: `userId == req.user.id` AND `versionId IN activeVersionIds` (plus `documentId` scope when selected), filtered by `RAG_SIMILARITY_THRESHOLD` and `RAG_TOP_K`.
5. **Evidence Gating**: If 0 chunks pass the similarity threshold, DocuMind AI returns an `insufficient_evidence` response without fabricating facts or citations.
6. **Grounded Generation**: Retrieved chunks are wrapped in `<untrusted_document_evidence>` XML tags and passed to `gemini-3.5-flash-lite` (`temperature: 0.1`).
7. **Server-Side Citation Verification**: Returned `[C#]` tags are resolved against the retrieved chunk map and normalized to `[1]`, `[2]` badges with exact `documentId`, `documentName`, `pageNumber`, `chunkIndex`, and verbatim excerpt.

## 7. MongoDB Schema

- **Users (`users`)**: `name`, `email` (unique, lowercase), `passwordHash`, timestamps.
- **Documents (`documents`)**: `userId` (indexed), `fileName`, `fileSize`, `mimeType`, `storageReference`, `processingStatus` (`pending | processing | ready | failed | deleting`), `errorMessage`, `activeVersionId`, `pageCount`, `chunkCount`, `versionHistory[]` (`versionId`, `versionNumber`, `fileName`, `fileSize`, `storageReference`, `pageCount`, `chunkCount`, `ocrPagesCount`, `emptyPagesCount`, `status`, `errorMessage`, `uploadedAt`).
- **Conversations (`conversations`)**: `userId` (indexed), `title`, `selectedDocumentIds[]`, `messages[]` (`role`, `content`, `citations[]`, `evidenceStatus`, `createdAt`).

## 8. Qdrant Vector Structure

- **Collection**: `documind_chunks` (Cosine distance, vector dimension `768` matching `GEMINI_EMBEDDING_DIMENSION`).
- **Payload Indexes**: Keyword indexes on `userId`, `documentId`, `versionId`.
- **Payload Fields**: `userId`, `documentId`, `versionId`, `documentName`, `pageNumber`, `chunkIndex`, `text`, `contentHash`, `isTableChunk`.
- **Point IDs**: Deterministic UUIDv5 from `${documentId}:${versionId}:${pageNumber}:${chunkIndex}` for idempotent retries.

## 9. PDF Processing

- Coordinate-aware page-by-page extraction via `pdfjs-dist` (`x`, `y` text item positions).
- Rows are grouped by Y-tolerance (`<= 3.5` pts); consecutive multi-column rows with X-gaps are reconstructed as Markdown tables (`| col | col |`).
- Pages with fewer than `25` non-whitespace characters are flagged and rendered via `@napi-rs/canvas` for `tesseract.js` OCR when `ENABLE_OCR=true` (caching traineddata in the OS temp directory).

## 10. Chunking Strategy

- Configurable `CHUNK_SIZE` (default `1000` chars) and `CHUNK_OVERLAP` (default `200` chars).
- Markdown table blocks are preserved intact when `<= 1.25 * CHUNK_SIZE`; oversized tables split by row while repeating the Markdown table header on every split chunk.
- Prose splits along paragraph, sentence, line, and whitespace boundaries to avoid mid-word cuts.
- SHA-256 content-hash deduplication prevents duplicate chunks within a page.

## 11. Embedding Strategy

- Uses Google Gemini `gemini-embedding-001` via `@google/genai` (note: legacy `text-embedding-004` is retired and returns `404`).
- Configured with `outputDimensionality: 768` (Matryoshka Representation Learning) and L2-normalized vectors.
- Uses `RETRIEVAL_DOCUMENT` when indexing chunks (batched in groups of `20`) and `RETRIEVAL_QUERY` when embedding questions, with exponential-backoff retry on transient `429`/`5xx` errors.

## 12. Citation Strategy

- Every retrieved chunk receives an ephemeral reference tag (`C1`, `C2`, ...) inside `<untrusted_document_evidence>`.
- The server parses `[C#]` and `[C1, C2]` references from the model response, discards any unverified/hallucinated tags, strips internal tags from `INSUFFICIENT_EVIDENCE:` refusals, and binds every displayed citation (`[1]`, `[2]`) to exact Qdrant payload metadata (`documentId`, `documentName`, `pageNumber`, `chunkIndex`, `excerpt`).
- Raw cosine similarity scores are used only for threshold gating and ranking—never presented as calibrated confidence percentages.

## 13. Security & Privacy

- `bcryptjs` password hashing and signed JWT sessions in HTTP-only cookies.
- `helmet` security headers, strict `CORS` (`FRONTEND_URL` + `credentials: true`), and `express-rate-limit` on `/api/auth`, `/api`, and `/api/chat`.
- Zod validation for request bodies, params, and queries.
- PDF validation checks extension, MIME type, `MAX_UPLOAD_SIZE`, `%PDF-` magic bytes, and path-traversal-safe storage paths.
- Prompt injection resistance via `<untrusted_document_evidence>` data delimiters and explicit system rules.

See [docs/security.md](docs/security.md) for the complete security architecture.

## 14. User Isolation

- `userId` is never accepted from request bodies, queries, or headers; `req.user.id` comes exclusively from the verified JWT cookie.
- Every MongoDB query on documents and conversations scopes by `{ userId: req.user.id }`.
- Every Qdrant search enforces `{ key: 'userId', match: { value: req.user.id } }` alongside `versionId IN activeVersionIds`.
- Cross-user document, version, conversation, and vector access attempts are blocked (`404`) and covered by automated tests.

## 15. Version Management

1. Uploading a new version (`POST /api/documents/:id/versions`) creates a new `versionId` and saves the PDF while leaving `activeVersionId` pointing to the prior ready version.
2. The new version is extracted, chunked, embedded, upserted into Qdrant, and verified (`countByVersion >= chunks.length`).
3. Only after verification passes does MongoDB atomically flip `activeVersionId` to the new version and mark the prior version `superseded`.
4. Superseded Qdrant vectors and stored files are cleaned up immediately afterward. If indexing fails, partial vectors/files for the failed version are removed and the previous active version stays intact.

## 16. Deletion Strategy

1. `DELETE /api/documents/:id` sets `processingStatus = 'deleting'`, immediately excluding the document from listings and RAG searches.
2. All Qdrant points matching `(userId, documentId)` are deleted and verified (`countByDocument === 0`).
3. All version files and prefix folders are deleted via `StorageProvider`.
4. Stale `selectedDocumentIds` references are pulled from user conversations, and the MongoDB document record is removed.
5. If Qdrant fails mid-deletion, the request returns `503` and remains idempotently retryable while the document stays hidden.

**Retention Transparency**: Application deletion purges stored PDFs, MongoDB records, and Qdrant vectors. External LLM API transient processing logs (governed by Google Gemini API terms), infrastructure snapshots, or database backups outside the app lifecycle are not retroactively purged.

## 17. Installation

### Prerequisites
- Node.js `>= 20.0.0` and npm `>= 10`
- Docker & Docker Compose (for Qdrant and MongoDB)
- A Google Gemini API key (`GEMINI_API_KEY`)

```bash
git clone <your-repo-url> documind-ai
cd documind-ai
npm install
```

## 18. Environment Configuration

Copy `.env.example` to `.env` at the repository root and configure your values:

```bash
cp .env.example .env
```

Required variables:
- `MONGODB_URI` (e.g., `mongodb://localhost:27017/documind-ai`)
- `QDRANT_URL` (e.g., `http://localhost:6333`)
- `QDRANT_API_KEY` (optional for local Docker Qdrant, required for Qdrant Cloud)
- `GEMINI_API_KEY` (your Google Gemini API key)
- `GEMINI_EMBEDDING_MODEL` (`gemini-embedding-001`)
- `GEMINI_EMBEDDING_DIMENSION` (`768`)
- `GEMINI_GENERATION_MODEL` (`gemini-3.5-flash-lite`)
- `JWT_SECRET` (random secret, minimum 32 chars in production)
- `COOKIE_SETTINGS`, `FRONTEND_URL`, `BACKEND_URL`, `NEXT_PUBLIC_API_URL`, `UPLOAD_DIRECTORY`, `MAX_UPLOAD_SIZE`

Validate `.env` configuration:
```bash
npm run verify:env
```

## 19. Docker Setup

Start persistent MongoDB and Qdrant services (configured with healthchecks and named volumes `mongo_data` & `qdrant_data`):

```bash
npm run docker:infra
```

Or run the entire full-stack application in Docker Compose:

```bash
docker compose --profile fullstack up --build
```

Stop containers without destroying persistent volumes:

```bash
npm run docker:down
```

## 20. One-Command Startup

With MongoDB and Qdrant running (`npm run docker:infra`) and `.env` configured:

```bash
npm run dev
```

This builds `@documind/shared` and starts:
- Backend API: `http://localhost:4000`
- Frontend Web: `http://localhost:3000`

Generate sample demo PDFs locally (gitignored in `./demo-pdfs`):
```bash
npm run demo:pdfs
```

## 21. API Documentation

All responses follow `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`.

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | MongoDB, Qdrant, Gemini key status, and active models |
| `/api/auth/register` | `POST` | Public | Register user and set HTTP-only JWT cookie |
| `/api/auth/login` | `POST` | Public | Login and set HTTP-only JWT cookie |
| `/api/auth/logout` | `POST` | Public | Clear authentication cookie |
| `/api/auth/me` | `GET` | Required | Return authenticated user profile |
| `/api/documents/upload` | `POST` | Required | Upload one or more PDFs (`file` or `files`) |
| `/api/documents` | `GET` | Required | List user documents (`?search=&status=`) |
| `/api/documents/:id` | `GET` | Required | Get document metadata and version history |
| `/api/documents/:id/content` | `GET` | Required | Stream owned PDF binary for authorized inline preview |
| `/api/documents/:id` | `DELETE` | Required | Delete document, stored files, and Qdrant vectors |
| `/api/documents/:id/versions` | `POST` | Required | Upload a replacement PDF version |
| `/api/documents/:id/versions` | `GET` | Required | List version history for a document |
| `/api/chat` | `POST` | Required | Ask a question (`question`, `conversationId?`, `documentIds?`) |
| `/api/conversations` | `GET` | Required | List user conversations |
| `/api/conversations` | `POST` | Required | Create a conversation |
| `/api/conversations/:id` | `GET` | Required | Get conversation messages and citations |
| `/api/conversations/:id` | `DELETE` | Required | Delete conversation |

## 22. Testing Instructions

1. **TypeScript checks**:
   ```bash
   npm run typecheck
   ```
2. **Deterministic unit & API integration suite** (`mongodb-memory-server`, `InMemoryVectorStore`, deterministic test provider):
   ```bash
   npm test
   ```
3. **Full verification (shared build + typecheck + deterministic tests + API & Next.js production builds)**:
   ```bash
   npm run test:all
   ```
4. **Live end-to-end integration suite** (requires running MongoDB, Qdrant, and valid `GEMINI_API_KEY` in `.env`; tests real OCR, real Gemini embeddings/answers, Qdrant filtering, versioning, deletion, and cross-user isolation):
   ```bash
   npm run test:live
   ```

## 23. Engineering Decisions

- **Authoritative MongoDB Active-Version Resolution + Filtered Qdrant Search**: MongoDB resolves the authenticated user's `ready` `activeVersionId`s before Qdrant is queried with mandatory `userId` + `versionId` filters.
- **Verify-Before-Activate Versioning**: New PDF versions are parsed, embedded, and verified in Qdrant *before* flipping `activeVersionId` in MongoDB.
- **Server-Verified Citations**: Only retrieved chunk references are allowed in returned citations.
- **Deployment Readiness**: `apps/web` is ready for Vercel (`NEXT_PUBLIC_API_URL` pointing to the API URL), `apps/api` builds as a standalone Node/Docker container for Render/Railway/Fly.io alongside managed MongoDB Atlas and Qdrant Cloud (requiring production `FRONTEND_URL`, `COOKIE_SETTINGS=httpOnly=true;sameSite=none;secure=true;path=/` for cross-origin cookies, and `S3StorageProvider` wiring for ephemeral container disks).

See [docs/development-decisions.md](docs/development-decisions.md) and [GEMINI.md](GEMINI.md) (including the actual AI mistake log).

## 24. Trade-offs

- **Local Storage Default vs. S3**: Implemented `StorageProvider` defaulting to `LocalStorageProvider` for zero-config local testing; `S3StorageProvider` is stubbed for cloud object storage.
- **In-Process Background Ingestion vs. Redis Queue**: Runs async in-process without needing Redis/BullMQ, keeping `docker-compose.yml` lightweight.
- **Heuristic Table Detection**: Coordinate clustering in `pdfjs-dist` works well for standard digital PDFs without Python/ML dependencies, though complex merged cells may flatten to lines.

## 25. Features Intentionally Omitted

- Streaming token-by-token SSE chat responses (uses structured JSON responses to guarantee complete server-side citation verification before display).
- In-browser PDF page canvas rendering (citations display exact page numbers and verbatim excerpts directly in the Source Citations panel).
- Full AWS S3 SDK implementation (`S3StorageProvider` interface is in place; production multi-instance cloud hosting should implement S3).

## 26. Biggest Product and Engineering Risks

- **Scanned PDFs in Resource-Constrained Environments**: `tesseract.js` OCR uses significant CPU/RAM on large multi-page scanned PDFs and requires English traineddata caching.
- **In-Process Ingestion Durability**: A Node process crash mid-upload leaves a document in `processing` until re-uploaded or replaced via a new version.
- **Cross-Origin Production Cookies**: Deploying `web` and `api` on different domains requires HTTPS + `sameSite=none;secure=true` in `COOKIE_SETTINGS`.

## 27. Known Limitations

- OCR defaults to English (`eng`) via `tesseract.js`.
- Rate limiting uses in-memory stores (single-instance safe; multi-replica production clusters should configure a shared Redis store).
- Local `LocalStorageProvider` requires a persistent disk volume when running in containers (`api_uploads` in `docker-compose.yml`).
