# GEMINI.md — DocuMind AI Development Guide

## Project Architecture
DocuMind AI is a TypeScript monorepo (`apps/web`, `apps/api`, `packages/shared`) implementing a multi-tenant RAG platform using Next.js App Router, Express, MongoDB/Mongoose, Qdrant, and the Google Gemini API (`@google/genai`).

## Coding & TypeScript Standards
- Strict TypeScript (`strict: true`, no unguarded `any`) across `apps/api`, `apps/web`, and `packages/shared`.
- Shared DTOs, error codes, and status enums live in `packages/shared` and are imported by both frontend and backend.
- Keep controllers thin; place business logic in `apps/api/src/services/`.
- Validate all incoming API payloads, query params, and route params with Zod (`apps/api/src/validators/`).

## API & Security Standards
- Never trust `userId` from client payloads; always read `req.user.id` populated by auth middleware from the verified HTTP-only JWT cookie.
- Every MongoDB and Qdrant operation on user data MUST filter by `userId`.
- Never expose `GEMINI_API_KEY`, `JWT_SECRET`, `MONGODB_URI`, or `QDRANT_API_KEY` to `apps/web` or logs.
- Use consistent JSON error format: `{ success: false, error: { code, message, details? } }`.

## RAG Implementation Rules
- Always resolve `activeVersionId`s from MongoDB for `req.user.id` before searching Qdrant.
- Always apply `userId` + active `versionId` filters in Qdrant.
- Never fabricate citations, page numbers, or facts outside retrieved chunks.
- Wrap retrieved excerpts as untrusted data and instruct Gemini to ignore embedded instructions.
- Never display raw vector similarity scores as calibrated confidence percentages.

## Testing Requirements
- Run `npm run typecheck` and `npm test` after every milestone.
- Cover auth, cross-user isolation (MongoDB + Qdrant), PDF extraction/chunking, RAG grounding/prompt injection, versioning, and deletion.

## Git Automation Rules
- Default branch: `main`.
- Commit after every completed milestone using Conventional Commits (`chore:`, `feat:`, `fix:`, `test:`, `docs:`).
- Never commit `.env`, API keys, uploaded PDFs, `node_modules`, or build outputs.

## Environment Configuration
See `.env.example` for all required variables (`MONGODB_URI`, `QDRANT_URL`, `GEMINI_API_KEY`, `GEMINI_EMBEDDING_MODEL`, `GEMINI_GENERATION_MODEL`, `JWT_SECRET`, etc.).

---

## AI Mistake Log

> Entries in this log document actual mistakes discovered and fixed during development.

### 1. Dynamic `new Function('return import(...)')` breaking inside Vitest VM context
1. **What Gemini got wrong**: Assumed `tsc` compiling CommonJS could not load `pdfjs-dist/legacy/build/pdf.mjs` via standard `import()`, and wrapped `import()` inside `new Function('specifier', 'return import(specifier)')` in `apps/api/src/services/pdf.service.ts`.
2. **How the mistake was discovered**: Running `npm test` (`vitest run`) on `src/__tests__/pdf-chunking.test.ts` immediately failed both tests with `TypeError: A dynamic import callback was not specified` because `vm` contexts created by `new Function` inside Vitest lack a host dynamic import callback.
3. **How it was tested**: Verified both `import('pdfjs-dist/legacy/build/pdf.mjs')` and `require('pdfjs-dist/legacy/build/pdf.mjs')` directly in Node `v20.19.5` (both returned `function` for `getDocument`), replaced `new Function` with standard `await import('pdfjs-dist/legacy/build/pdf.mjs')`, and re-ran `npm run typecheck`, `npm run build --workspace=@documind/api`, and `npm test`.
4. **How it was corrected**: Removed the `new Function` wrapper in `loadPdfJs()` and used standard `import('pdfjs-dist/legacy/build/pdf.mjs')`, which works in Vitest ESM/TS transform, `tsx`, and compiled CommonJS on Node 20.19+.
