# DocuMind AI

**Your Documents. Your Answers. Your Knowledge.**

DocuMind AI is a full-stack, multi-tenant Retrieval-Augmented Generation (RAG) document intelligence platform built with Next.js App Router, Express, TypeScript, MongoDB, Qdrant, and the Google Gemini API.

---

## 1. Project Introduction

DocuMind AI enables users to upload arbitrary PDF documents, extract page-level text and tables (with OCR fallback for scanned pages), index semantic embeddings in Qdrant, and converse with their documents through an AI workspace that backs every claim with verifiable page-level citations.

## 2. Problem Statement

General-purpose AI chatbots lack private document context, hallucinate citations, leak stale information when documents are revised, and fail multi-tenant isolation requirements when deployed naively. DocuMind AI solves this by enforcing strict user-level ownership, atomic version replacement, verified vector cleanup, and evidence-gated RAG generation.

## 3. Features

- **Secure Authentication**: Registration, login, logout, `bcryptjs` password hashing, and JWT sessions stored in HTTP-only cookies.
- **Multi-Document PDF Management**: Drag-and-drop multi-file upload, `%PDF-` signature validation, filename search, processing status polling, and detail inspection.
- **Page-Level PDF & Table Extraction**: Coordinate-aware extraction with `pdfjs-dist`, Markdown table reconstruction, empty-page detection, and `tesseract.js` OCR fallback.
- **Configurable Chunking & Gemini Embeddings**: Table-preserving, boundary-aware chunking with `gemini-embedding-001` (`768` dimensions via MRL) and exponential-backoff retries.
- **Tenant-Isolated Qdrant Vector Search**: Mandatory `userId` and `versionId` payload filters on every query.
- **Grounded RAG & Verifiable Citations**: Untrusted-evidence prompt isolation, insufficient-evidence honesty, contradiction awareness, and server-verified `[1]` citations mapped to exact document IDs, page numbers, and verbatim excerpts.
- **Multiple Conversations & Multi-Document Scoping**: Persistent conversation history, document scope selector, retry on error, and conversation deletion.
- **Atomic Document Versioning & Verified Deletion**: Zero stale-version leakage during updates and verified multi-layer cleanup on deletion.

## 4. Technology Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, shadcn-style UI primitives, Lucide icons
- **Backend**: Node.js 20+, Express.js, TypeScript, Zod validation, Multer 2.x, Helmet, Express Rate Limit
- **Primary Database**: MongoDB 7 + Mongoose
- **Vector Database**: Qdrant (`@qdrant/js-client-rest`)
- **AI / Embeddings**: Google Gemini API (`@google/genai`) — `gemini-embedding-001` & `gemini-4-hydrogen` (configurable via env)
- **PDF & OCR**: `pdfjs-dist`, `@napi-rs/canvas`, `tesseract.js`
- **Testing & Infra**: Vitest, Supertest, `mongodb-memory-server`, `pdf-lib`, Docker Compose

## 5. Architecture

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
├── docs/                     # architecture.md, security.md, development-decisions.md, demo-script.md
├── scripts/                  # verify-env.mjs
├── tests/                    # Cross-layer security & E2E integration tests
└── docker-compose.yml
```

See [docs/architecture.md](docs/architecture.md) for full architectural diagrams and flow details.

## 6. RAG Workflow

1. **Authenticate**: Middleware extracts and verifies the HTTP-only JWT cookie and sets `req.user`.
2. **Resolve Authorized Active Versions**: MongoDB loads `ready` documents owned by `req.user.id` (rejecting any unauthorized `documentIds` with `404`).
3. **Embed Query**: `gemini-embedding-001` embeds the question with `taskType: 'RETRIEVAL_QUERY'`.
4. **Filtered Qdrant Search**: Queries Qdrant with `must: [userId == req.user.id, versionId IN activeVersionIds]` and `scoreThreshold = RAG_SIMILARITY_THRESHOLD`.
5. **Evidence Gating**: If no chunks pass the threshold, DocuMind AI returns an honest `insufficient_evidence` response with `0` citations.
6. **Prompt-Injection-Resistant Generation**: Chunks are wrapped inside `<untrusted_document_evidence>` XML tags and sent to `gemini-4-hydrogen` (`temperature: 0.1`).
7. **Citation Verification**: Returned `[C#]` tags are resolved strictly against the retrieved chunk map—preventing fabricated document IDs or page numbers.

## 7. Database Design

- **Users** (`users`): `name`, `email` (unique), `passwordHash`, timestamps.
- **Documents** (`documents`): `userId` (indexed), `fileName`, `fileSize`, `mimeType`, `storageReference`, `processingStatus`, `activeVersionId`, `pageCount`, `chunkCount`, `versionHistory[]`.
- **Conversations** (`conversations`): `userId` (indexed), `title`, `selectedDocumentIds[]`, `messages[]` (`role`, `content`, `citations[]`, `evidenceStatus`, `createdAt`).
- **Qdrant Collection** (`documind_chunks`): Cosine vectors (`768` dims) with keyword payload indexes on `userId`, `documentId`, `versionId`, plus `documentName`, `pageNumber`, `chunkIndex`, `text`, `contentHash`.

## 8. PDF Processing

- Extracts text page-by-page using `pdfjs-dist` with `(x, y)` coordinates.
- Groups items into rows and detects multi-column tabular regions, converting them into Markdown tables so column context survives chunking.
- Detects empty/low-text pages (`< 25` non-whitespace chars) and renders them via `@napi-rs/canvas` for `tesseract.js` OCR when `ENABLE_OCR=true`.
- Splits prose at paragraph/sentence/whitespace boundaries (`CHUNK_SIZE=1000`, `CHUNK_OVERLAP=200`) and deduplicates identical chunks per page using deterministic UUIDv5 point IDs.

## 9. Security

- Server-derived `req.user.id` only—client-supplied `userId` values are ignored.
- `bcryptjs` password hashing, HTTP-only cookies, `helmet`, strict `CORS`, and per-route `express-rate-limit`.
- File validation checks `.pdf` extension, allowed MIME types, `MAX_UPLOAD_SIZE`, `%PDF-` magic bytes, and path-traversal-safe storage keys.
- Mandatory `userId` + `versionId` filtering on every Qdrant search.

See [docs/security.md](docs/security.md) for the complete security design.

## 10. Version Management

Uploading a new version creates a new `versionId`, stores the file, extracts and chunks it, generates embeddings, upserts vectors into Qdrant, and **verifies vector count** (`countByVersion >= chunks.length`) **before** atomically flipping `activeVersionId` in MongoDB and marking the prior version `superseded`. Superseded vectors and files are then deleted. If indexing fails at any stage, partial vectors are cleaned up and the existing active version remains untouched.

## 11. Deletion Strategy

Deleting a document marks `processingStatus = 'deleting'` (immediately hiding it from listings and RAG searches), deletes all document vectors in Qdrant, **verifies Qdrant vector count is `0`**, deletes all stored version files via `StorageProvider`, removes stale references from `Conversation.selectedDocumentIds`, and deletes the MongoDB document. If Qdrant is temporarily unreachable, the deletion fails safely and remains idempotently retryable.

**Retention Transparency**: Application deletion removes stored files, MongoDB records, and Qdrant vectors. External LLM API transient logs/retention (governed by Google Gemini API terms), external filesystem snapshots, or database backups taken outside the application are not retroactively purged by application deletes.

## 12. Installation

### Prerequisites
- Node.js `>= 20.0.0` and npm `>= 10`
- Docker & Docker Compose (for MongoDB and Qdrant)
- A Google Gemini API key (`GEMINI_API_KEY`) for live embedding and generation

```bash
git clone <your-repo-url> documind-ai
cd documind-ai
npm install
```

## 13. Environment Setup

Copy `.env.example` to `.env` at the repository root and configure your values:

```bash
cp .env.example .env
```

Key variables:
- `MONGODB_URI`: `mongodb://localhost:27017/documind-ai`
- `QDRANT_URL`: `http://localhost:6333`
- `GEMINI_API_KEY`: Your Google AI Studio / Gemini API key
- `GEMINI_EMBEDDING_MODEL`: `gemini-embedding-001`
- `GEMINI_EMBEDDING_DIMENSION`: `768`
- `GEMINI_GENERATION_MODEL`: `gemini-4-hydrogen`
- `JWT_SECRET`: Strong random secret (`>= 32` characters in production)

Verify environment readiness:
```bash
npm run verify:env
```

> If `GEMINI_API_KEY` is missing or left as the placeholder, the app starts and serves auth/UI/document listings, while embedding and RAG endpoints return `503 AI_NOT_CONFIGURED` with clear setup instructions.

## 14. Docker Setup

Start MongoDB and Qdrant infrastructure:
```bash
npm run docker:infra
```

Or run the entire stack (MongoDB, Qdrant, API, Web) in Docker Compose:
```bash
docker compose --profile fullstack up --build
```

## 15. One-Command Startup

With MongoDB and Qdrant running (via `npm run docker:infra`) and `.env` configured:

```bash
npm run dev
```

This builds `@documind/shared` and starts:
- Backend API: `http://localhost:4000`
- Frontend Web: `http://localhost:3000`

## 16. API Documentation

All responses use `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`.

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | MongoDB, Qdrant, Gemini config & active model status |
| `/api/auth/register` | `POST` | Public | Register user & set HTTP-only JWT cookie |
| `/api/auth/login` | `POST` | Public | Login & set HTTP-only JWT cookie |
| `/api/auth/logout` | `POST` | Public | Clear authentication cookie |
| `/api/auth/me` | `GET` | Required | Return authenticated user profile |
| `/api/documents/upload` | `POST` | Required | Upload one or more PDFs (`file` or `files`) |
| `/api/documents` | `GET` | Required | List user documents (`?search=&status=`) |
| `/api/documents/:id` | `GET` | Required | Get document metadata and version history |
| `/api/documents/:id` | `DELETE` | Required | Delete document, files, and Qdrant vectors |
| `/api/documents/:id/versions` | `POST` | Required | Upload a replacement PDF version |
| `/api/documents/:id/versions` | `GET` | Required | List version history for a document |
| `/api/chat` | `POST` | Required | Ask a question (`question`, `conversationId?`, `documentIds?`) |
| `/api/conversations` | `GET` | Required | List user conversations |
| `/api/conversations` | `POST` | Required | Create a new conversation |
| `/api/conversations/:id` | `GET` | Required | Get conversation messages and citations |
| `/api/conversations/:id` | `DELETE` | Required | Delete conversation |

## 17. Testing

Run TypeScript checks across all workspaces:
```bash
npm run typecheck
```

Run automated integration, PDF, RAG, lifecycle, and security tests (powered by `vitest`, `supertest`, `mongodb-memory-server`, and `pdf-lib`):
```bash
npm test
```

Run full verification (shared build + typecheck + tests + API/Web production build):
```bash
npm run test:all
```

## 18. Engineering Decisions

See [docs/development-decisions.md](docs/development-decisions.md) and [GEMINI.md](GEMINI.md) for detailed decision records and the actual AI mistake log.

## 19. Trade-offs

- **Local Storage Default vs. S3**: Implemented a `StorageProvider` interface defaulting to `LocalStorageProvider` for zero-config local evaluation; `S3StorageProvider` is stubbed for future cloud object storage wiring.
- **In-Process Background Ingestion vs. External Queue**: Ingestion runs asynchronously in-process with tracked promises instead of requiring Redis/BullMQ, reducing infrastructure complexity while still providing non-blocking uploads and status polling.
- **Heuristic Table Detection**: Coordinate-based row/column clustering in `pdfjs-dist` works cleanly for standard digital PDF tables without heavy Python/ML dependencies, though complex merged-cell layouts may flatten into plain lines.

## 20. Features Omitted

- Streaming token-by-token SSE chat responses (uses structured request/response JSON with loading states and verified post-generation citation resolution).
- In-browser PDF page canvas viewer (citations display verbatim retrieved chunk excerpts, document IDs, and exact page numbers).
- S3 SDK integration (abstracted behind `StorageProvider`, ready to wire `@aws-sdk/client-s3`).

## 21. Biggest Risks

- **Scanned PDFs in Offline/Low-Memory Environments**: `tesseract.js` requires English traineddata availability (cached or fetched on first OCR run) and higher CPU/RAM on large scanned PDFs.
- **In-Process Ingestion Durability**: If the Node process restarts mid-ingestion, documents in `processing` state require re-upload or a new version upload (no persistent job queue).

## 22. Known Limitations

- OCR currently defaults to English (`eng`) and assumes `tesseract.js` language data is accessible.
- Rate limiters use in-memory stores (appropriate for single-instance deployment; multi-replica deployments should use a Redis store).
- Live Gemini API calls and live Qdrant/MongoDB instances require running `npm run docker:infra` and configuring `GEMINI_API_KEY` in `.env` (automated tests use `mongodb-memory-server`, `InMemoryVectorStore`, and a deterministic embedding/generation test provider).
