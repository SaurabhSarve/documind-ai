# DocuMind AI — Demo Video Package & Script (3–5 Minutes)

## 1. Pre-Recording Setup

1. Ensure `.env` has a valid `GEMINI_API_KEY` and strong `JWT_SECRET`.
2. Start MongoDB and Qdrant (with Docker Desktop running):
   ```powershell
   npm run docker:infra
   ```
3. Generate the sample demo PDFs into `./demo-pdfs`:
   ```powershell
   npm run demo:pdfs
   ```
   This creates:
   - `demo-pdfs/aurora-handbook-v1.pdf` (3 pages: PTO & `$0.58/mile` on p.1, Department Budget table on p.2, Travel policy on p.3)
   - `demo-pdfs/aurora-handbook-v2.pdf` (2 pages: updated `$0.70/mile` on p.1, revised AI Research budget on p.2)
   - `demo-pdfs/aurora-sla-addendum.pdf` (1 page: 99.99% Enterprise uptime SLA & 15-min RPO)
4. Start DocuMind AI in one command:
   ```powershell
   npm run dev
   ```
5. Open `http://localhost:3000`.

---

## 2. Screen Recording Sequence & Narration

### Step 1 — Introduce DocuMind AI (`/`) [0:00–0:20]
- **Action**: Show the landing page (`http://localhost:3000`).
- **Narration**: *"Hi, this is DocuMind AI — Your Documents. Your Answers. Your Knowledge. It's a multi-tenant, evidence-grounded RAG platform built with Next.js, Express, MongoDB, Qdrant, and Google Gemini."*

### Step 2 — Registration & Login (`/signup` -> `/login`) [0:20–0:45]
- **Action**: Click **Get Started**, register a new account (`Demo User`, `demo@auroratech.io`, `Password123`), land on `/dashboard`, sign out from the sidebar, and sign back in on `/login`.
- **Narration**: *"Users register with bcrypt-hashed passwords and receive a signed JWT stored strictly in an HTTP-only cookie."*

### Step 3 — PDF Upload & Processing Status (`/documents`) [0:45–1:25]
- **Action**: Navigate to **Documents**, drag and drop `aurora-handbook-v1.pdf` and `aurora-sla-addendum.pdf`. Show the upload progress bar, then watch status transition from `Processing` to `Ready` with page and chunk counts. Click `aurora-handbook-v1.pdf` to show the **Document Details & Versions** panel (`v1 · Active`).
- **Narration**: *"DocuMind validates `%PDF-` magic bytes, parses text and tables page-by-page with PDF.js, chunks with overlap, embeds with Gemini `gemini-embedding-001`, and indexes vectors in Qdrant with `userId` and `versionId` metadata."*

### Step 4 — Factual Question, Table Answer & Page-Level Citations (`/chat`) [1:25–2:15]
- **Action**: Open **Chat Workspace**, select `aurora-handbook-v1.pdf` in **Document Scope**, and ask:
  - **Question 1**: `What is the annual budget and headcount for AI Research?`
  - **Expected Result**: Gemini returns `$2,100,000` and `11`, citing `[1]` on **Page 2** (extracted from the Markdown table). Click `[1]` to highlight the verbatim table excerpt in the right-hand **Source Citations** panel.
- **Narration**: *"Notice how the table on page 2 was preserved during chunking, and clicking the citation badge opens the exact document ID, page number, and verbatim excerpt."*

### Step 5 — Multi-Document Querying (`/chat`) [2:15–2:45]
- **Action**: Clear filter (or select both `aurora-handbook-v1.pdf` and `aurora-sla-addendum.pdf`) and ask:
  - **Question 2**: `What is the Enterprise uptime guarantee and what is the standard mileage reimbursement rate?`
  - **Expected Result**: Answer synthesizes `99.99%` from `aurora-sla-addendum.pdf` (Page 1) and `$0.58 per mile` from `aurora-handbook-v1.pdf` (Page 1), citing both files cleanly.

### Step 6 — Unsupported Question Handling (`/chat`) [2:45–3:10]
- **Action**: Ask:
  - **Question 3**: `What was Aurora Technologies' 2024 cryptocurrency mining revenue?`
  - **Expected Result**: Shows the **Insufficient Document Evidence** badge and an honest refusal stating the documents do not contain that information, with zero fabricated citations.
- **Narration**: *"When retrieved chunks don't support an answer, DocuMind honestly refuses instead of hallucinating."*

### Step 7 — Document Version Replacement (`/documents` -> `/chat`) [3:10–3:55]
- **Action**: Go to **Documents**, click **New Version** on `aurora-handbook-v1.pdf`, upload `aurora-handbook-v2.pdf`, and wait for `v2` to show **Active** and `v1` **superseded**. Return to `/chat` and ask:
  - **Question 4**: `What is the current mileage reimbursement rate?`
  - **Expected Result**: Returns **$0.70 per mile** citing `aurora-handbook-v2.pdf` Page 1—old `$0.58` content from `v1` is completely excluded.

### Step 8 — Document Deletion (`/documents` -> `/chat`) [3:55–4:25]
- **Action**: Return to **Documents**, click the trash icon on `aurora-sla-addendum.pdf`, confirm **Delete Permanently**, then ask in `/chat`:
  - **Question 5**: `What is the Enterprise uptime guarantee?`
  - **Expected Result**: Returns insufficient evidence because all Qdrant vectors, files, and metadata for that document were deleted and verified to count zero.

### Step 9 — Closing Engineering Decision Defense [4:25–4:55]
- **Narration (Suggested Statement)**:
  > *"The engineering decision I would defend most strongly is: **every answer must be grounded in authorized, active-version document evidence, with verifiable page-level citations.** In enterprise RAG, the highest-impact failures are cross-user data leaks, stale version answers after a policy update, and hallucinated references. In DocuMind AI, MongoDB resolves only the authenticated user's `ready` `activeVersionId`s first, Qdrant enforces mandatory `userId` and `versionId` payload filters, new document versions are verified in Qdrant before atomic activation, and every returned citation is checked server-side against retrieved chunks—making fabricated citations and stale-version leakage structurally impossible."*

---

## 3. Recording Checklist

- [ ] MongoDB running and `docker compose up -d qdrant` healthy (`http://localhost:4000/api/health` shows `status: "ok"`)
- [ ] `.env` configured with active `GEMINI_API_KEY` and `GEMINI_GENERATION_MODEL` (defaults to `gemini-3.5-flash-lite`; `gemini-3.6-flash` or `gemini-4-hydrogen` can also be configured via `.env`)
- [ ] Sample PDFs generated via `npm run demo:pdfs`
- [ ] App running via `npm run dev` at `http://localhost:3000`
- [ ] Show registration, login, PDF upload, live `Processing` -> `Ready` transition, and inline PDF preview
- [ ] Show grounded table answer + clickable `[1]` citation in the Source Citations panel
- [ ] Show honest `Insufficient Document Evidence` refusal with 0 citations
- [ ] Show `v1` -> `v2` replacement + updated answer excluding `v1`
- [ ] Show permanent document deletion + verification that deleted data is no longer retrievable
- [ ] Deliver closing engineering decision defense statement
