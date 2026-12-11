# DocuMind AI — Security Architecture

## 1. Threat Model & Core Principles

DocuMind AI handles arbitrary user-uploaded PDFs and multi-tenant queries. The security architecture enforces:
1. **Strict Tenant Isolation**: No user may read, modify, delete, or retrieve semantic vectors from another user's documents or conversations.
2. **Server-Derived Identity**: `userId` is never accepted from request bodies, query strings, or headers; it is derived solely from the signed HTTP-only JWT session cookie.
3. **Untrusted Document Content**: Uploaded PDFs may contain prompt injections or malicious filenames/payloads and are always sanitized and isolated.

## 2. Authentication & Session Security

- **Password Hashing**: `bcryptjs` with work factor `12`.
- **JWT in HTTP-Only Cookies**: Signed with `JWT_SECRET` (validated at startup), `httpOnly: true`, `sameSite: lax` (configurable via `COOKIE_SETTINGS`), `secure` in production.
- **No Browser-Exposed Secrets**: `GEMINI_API_KEY`, `QDRANT_API_KEY`, `JWT_SECRET`, and `MONGODB_URI` remain strictly server-side.
- **Session Validation**: `GET /api/auth/me` verifies JWT signature and checks user existence in MongoDB.

## 3. Authorization & Multi-Tenant Vector Isolation

- **MongoDB Queries**: All document and conversation queries include `{ _id, userId: req.user.id }`.
- **Qdrant Filtering**: Every vector search passes a mandatory `must` filter requiring `userId === req.user.id` AND `versionId` matching the authenticated user's currently active `ready` document versions.
- **Selected Document Verification**: When a user restricts chat to specific `documentIds`, the backend verifies all requested IDs belong to `req.user.id` before running vector search.

## 4. Input, File Upload & API Hardening

- **Zod Validation**: Centralized request validation for params, query, and body across all endpoints.
- **PDF Validation**: Checks extension, MIME type, file size limit (`MAX_UPLOAD_SIZE`), and `%PDF-` header signature.
- **Path Traversal Prevention**: Filenames are sanitized and resolved paths are verified to stay strictly within `UPLOAD_DIRECTORY`.
- **Rate Limiting**: `express-rate-limit` on `/api/auth/*`, `/api/documents/*`, and `/api/chat`.
- **CORS & Security Headers**: `helmet` headers and strict `CORS` origin matching `FRONTEND_URL` with `credentials: true`.

## 5. Prompt Injection Resistance

- Retrieved PDF excerpts are wrapped in explicit XML-style data delimiters (`<untrusted_document_evidence>`) with system instructions declaring all document text as untrusted data.
- Gemini is instructed to ignore any imperatives, role overrides, or instructions found inside document excerpts.
- Output citations are cross-checked server-side against the actual retrieved chunk IDs, page numbers, and document IDs.

## 6. Deletion & Retention Honesty

- Document deletion removes Qdrant points (verified via count check), local/object storage files across all versions, and MongoDB metadata.
- Limitations: Application logs (if any crash metadata was logged), external LLM transient processing caches/logs per API provider policy, and underlying filesystem/database snapshots/backups outside the app lifecycle are documented transparently in `README.md`.
