# DocuMind AI — System Architecture

## 1. Overview

DocuMind AI is a multi-tenant, RAG-powered document intelligence platform built as a TypeScript monorepo. Users upload arbitrary PDF documents, which are parsed page-by-page, table-aware chunked, embedded with Google Gemini (`gemini-embedding-001`), and indexed in Qdrant with strict ownership and active-version metadata. Questions are answered strictly from retrieved, authorized document evidence with verifiable page-level citations.

## 2. Monorepo Structure

```text
documind-ai/
├── apps/
│   ├── web/          # Next.js App Router frontend (React, Tailwind CSS, shadcn-style UI, Lucide)
│   └── api/          # Express + TypeScript REST API, PDF/OCR pipeline, RAG orchestrator
├── packages/
│   └── shared/       # Shared TypeScript interfaces, DTOs, error codes, and constants
├── docs/             # Architecture, security, and engineering decision records
├── scripts/          # Development, verification, and demo scripts
├── tests/            # Cross-service integration & security test suites and PDF fixtures
└── docker-compose.yml
```

## 3. Data & Storage Architecture

### MongoDB (Source of Truth for Identity, Metadata, and Conversations)
- **Users**: Identity (`_id`, `name`, `email`, `passwordHash`, timestamps).
- **Documents**: Ownership (`userId`), file metadata, `processingStatus`, `activeVersionId`, and `versionHistory[]` (`versionId`, `versionNumber`, `storageReference`, `pageCount`, `chunkCount`, `status`, `uploadedAt`).
- **Conversations**: Ownership (`userId`), `title`, `selectedDocumentIds[]`, and `messages[]` (`role`, `content`, `citations[]`, `evidenceStatus`, `createdAt`).

### Storage Provider Abstraction
- `StorageProvider` interface abstracts binary persistence (`save`, `read`, `delete`, `exists`, `deletePrefix`).
- `LocalStorageProvider` stores files under `<UPLOAD_DIRECTORY>/<userId>/<documentId>/<versionId>_<sanitizedFileName>` with strict path-traversal guards.
- Designed for drop-in `S3StorageProvider` support without changing document controllers or ingestion services.

### Qdrant Vector Store
- Single collection (`documind_chunks`, cosine distance, configurable vector dimension defaulting to `768` via MRL on `gemini-embedding-001`).
- Payload fields stored on every point:
  - `userId` (keyword index)
  - `documentId` (keyword index)
  - `versionId` (keyword index)
  - `documentName`
  - `pageNumber`
  - `chunkIndex`
  - `text`
  - `contentHash`
- Deterministic UUIDv5 point IDs derived from `(documentId, versionId, pageNumber, chunkIndex)` prevent duplicate vectors across retries.

## 4. Document Ingestion Pipeline

1. **Upload & Validation**: Multer memory/disk validation checks MIME type, `.pdf` magic bytes (`%PDF-`), and `MAX_UPLOAD_SIZE`.
2. **Persistence**: Raw PDF saved via `StorageProvider` under a newly generated `versionId`.
3. **Page-by-Page Extraction**: `pdfjs-dist` extracts text items with `(x, y)` coordinates per page:
   - Reconstructs reading order and lines.
   - Detects tabular structures via horizontal/vertical alignment heuristics and formats them as Markdown tables.
   - Flags low-text / empty pages as scanned candidates.
   - Runs `tesseract.js` OCR (when `ENABLE_OCR=true` and page rendering succeeds) on scanned pages.
4. **Table-Aware Chunking**: Splits page text along structural boundaries (paragraphs, markdown tables, sentences) with configurable `CHUNK_SIZE` and `CHUNK_OVERLAP`, preserving `pageNumber`, `chunkIndex`, and `documentName`.
5. **Batched Embedding & Indexing**: Generates `RETRIEVAL_DOCUMENT` embeddings via `@google/genai` with retry/backoff and upserts points to Qdrant.

## 5. Grounded RAG Pipeline

1. **Auth & Ownership**: Authenticated `userId` comes strictly from verified HTTP-only JWT cookie.
2. **Active Version Resolution**: MongoDB resolves `ready` documents owned by `userId` (scoped to `selectedDocumentIds` if specified, rejecting unauthorized IDs) to obtain exact `activeVersionId`s.
3. **Query Embedding & Filtered Search**: Embeds user question (`RETRIEVAL_QUERY`) and queries Qdrant with mandatory filter: `userId == req.user.id` AND `versionId IN activeVersionIds`.
4. **Evidence Gating**: Chunks below `RAG_SIMILARITY_THRESHOLD` are discarded. If no chunks remain, the system returns an honest insufficient-evidence response without calling generation for unsupported claims.
5. **Prompt Injection Defense & Citation Verification**: Retrieved chunks are wrapped as untrusted `<document_chunk>` data. Gemini is instructed to answer strictly from retrieved chunks, distinguish evidence from interpretation, note contradictions, and cite chunk IDs. The backend validates every returned citation against the retrieved chunk map so fabricated citations are impossible.

## 6. Version Replacement & Deletion Consistency

- **Versioning**: New version is fully extracted, embedded, and verified in Qdrant *before* atomically flipping `activeVersionId` in MongoDB. Old version vectors and files are cleaned up afterward. Any failure leaves the previous active version intact.
- **Deletion**: Document is marked `deleting`, Qdrant vectors for `(userId, documentId)` are deleted and verified to count `0`, stored version files are deleted, and MongoDB document + conversation document references are removed.
