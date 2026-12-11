# DocuMind AI — Demo Script (3–4 Minutes)

## Setup Before Recording
1. Start MongoDB and Qdrant: `npm run docker:infra`
2. Ensure `.env` has a valid `GEMINI_API_KEY` and strong `JWT_SECRET`.
3. Start the full application: `npm run dev`
4. Open `http://localhost:3000`.

---

## Walkthrough Steps

1. **Registration (`/signup`)**
   - Create a new account (`Name`, `Email`, `Password`).
   - Show automatic redirect to `/dashboard` backed by an HTTP-only JWT cookie.

2. **Login (`/login`)**
   - Sign out from Settings or the sidebar, then sign back in on `/login` to verify session persistence.

3. **PDF Upload (`/documents`)**
   - Drag and drop one or more arbitrary PDFs (e.g., an internal policy PDF and a technical spec with a pricing/metrics table).
   - Point out the upload progress bar and MIME + `%PDF-` signature validation.

4. **Processing Status (`/documents`)**
   - Show the live status badge transitioning from `Processing` to `Ready`, plus extracted `pageCount`, `chunkCount`, and version history (`v1 · Active`).

5. **Asking a Real Question (`/chat`)**
   - Open `/chat`, select the uploaded document(s) in the Document Scope selector, and ask a factual question (including a question about tabular data inside the PDF).

6. **AI-Generated Answer (`/chat`)**
   - Show the grounded answer returned by Gemini (`gemini-4-hydrogen`) using vectors retrieved from Qdrant (`gemini-embedding-001`).

7. **Page-Level Citations (`/chat`)**
   - Click the inline citation badge (e.g., `[1]`) and inspect the right-hand **Source Citations** panel showing exact document name, document ID, page number, chunk index, and verbatim excerpt.

8. **Unsupported Question (`/chat`)**
   - Ask a question unrelated to any uploaded document (e.g., *"What was the company's Mars rover launch budget?"*).
   - Show the `Insufficient Document Evidence` badge and honest refusal with zero fabricated citations.

9. **Document Version Replacement (`/documents` -> `/chat`)**
   - Click **New Version** on the document, upload an updated PDF with a changed figure, wait for `v2` to become `Active` (and `v1` `superseded`), and re-ask the question in `/chat`.
   - Confirm the answer immediately reflects `v2` and excludes `v1`.

10. **Document Deletion (`/documents` -> `/chat`)**
    - Click the delete icon on the document, confirm permanent deletion, and verify the document disappears, its vectors are removed from Qdrant, and re-asking the question returns insufficient evidence.

---

## Closing Engineering Decision Defense

> **"Every answer must be grounded in authorized, version-correct document evidence, with verifiable source citations."**
>
> In multi-tenant RAG systems, the biggest failure modes are stale-version leakage, cross-user vector exposure, and hallucinated references. In DocuMind AI, MongoDB resolves only the authenticated user's `ready` `activeVersionId`s first, Qdrant enforces mandatory `userId` and `versionId` payload filters, new document versions are verified in Qdrant *before* atomic activation, and every returned citation is validated server-side against retrieved chunk IDs so the model can never invent a page number or leak another tenant's data.
