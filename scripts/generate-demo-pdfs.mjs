import fs from 'fs/promises';
import path from 'path';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const outDir = path.resolve(process.cwd(), 'demo-pdfs');

async function buildProjectAtlasV1() {
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Executive Summary, Budget, Launch Date, Duration
  const p1 = pdfDoc.addPage([612, 792]);
  p1.drawText('PRODUCT REQUIREMENTS SPECIFICATION (Version 1.0)', { x: 50, y: 740, size: 15, font: bold });
  p1.drawText('Product Name: Project Atlas', { x: 50, y: 705, size: 13, font: bold });
  p1.drawText('Launch Date: 15 March 2027', { x: 50, y: 678, size: 11, font: regular });
  p1.drawText('Project Budget: $120,000', { x: 50, y: 658, size: 11, font: regular });
  p1.drawText('Development Duration: 12 weeks', { x: 50, y: 638, size: 11, font: regular });
  p1.drawText('1. Executive Overview', { x: 50, y: 600, size: 12, font: bold });
  p1.drawText(
    'Project Atlas is an enterprise knowledge indexing portal designed to consolidate',
    { x: 50, y: 580, size: 10.5, font: regular }
  );
  p1.drawText(
    'engineering specifications, compliance handbooks, and architecture records into a',
    { x: 50, y: 564, size: 10.5, font: regular }
  );
  p1.drawText(
    'searchable, citation-verified RAG workspace within a 12-week delivery schedule.',
    { x: 50, y: 548, size: 10.5, font: regular }
  );

  // Page 2: Technology Requirements & Milestone Table
  const p2 = pdfDoc.addPage([612, 792]);
  p2.drawText('2. Technology Requirements', { x: 50, y: 740, size: 12, font: bold });
  p2.drawText(
    '- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS',
    { x: 50, y: 718, size: 10.5, font: regular }
  );
  p2.drawText(
    '- Backend & Data: Node.js, Express, MongoDB, Qdrant Vector DB, Google Gemini API',
    { x: 50, y: 700, size: 10.5, font: regular }
  );
  p2.drawText(
    '- Document Pipeline: PDF.js coordinate extraction, Markdown table detection, OCR fallback',
    { x: 50, y: 682, size: 10.5, font: regular }
  );

  p2.drawText('3. Delivery Milestones Schedule', { x: 50, y: 636, size: 12, font: bold });
  p2.drawText('Milestone', { x: 50, y: 606, size: 10.5, font: bold });
  p2.drawText('Target Date', { x: 265, y: 606, size: 10.5, font: bold });
  p2.drawText('Owner', { x: 420, y: 606, size: 10.5, font: bold });

  p2.drawText('Architecture Sign-off', { x: 50, y: 584, size: 10.5, font: regular });
  p2.drawText('10 Jan 2027', { x: 265, y: 584, size: 10.5, font: regular });
  p2.drawText('Engineering Lead', { x: 420, y: 584, size: 10.5, font: regular });

  p2.drawText('Beta Release', { x: 50, y: 564, size: 10.5, font: regular });
  p2.drawText('20 Feb 2027', { x: 265, y: 564, size: 10.5, font: regular });
  p2.drawText('QA Lead', { x: 420, y: 564, size: 10.5, font: regular });

  p2.drawText('Production Launch', { x: 50, y: 544, size: 10.5, font: regular });
  p2.drawText('15 Mar 2027', { x: 265, y: 544, size: 10.5, font: regular });
  p2.drawText('Release Manager', { x: 420, y: 544, size: 10.5, font: regular });

  // Page 3: Risk Management
  const p3 = pdfDoc.addPage([612, 792]);
  p3.drawText('4. Risk Management & Mitigations', { x: 50, y: 740, size: 12, font: bold });
  p3.drawText(
    '- Tenant Isolation Risk: Mitigated via server-derived JWT ownership and mandatory Qdrant filters.',
    { x: 50, y: 716, size: 10.5, font: regular }
  );
  p3.drawText(
    '- Stale Version Risk: Mitigated via atomic verify-before-activate version replacement.',
    { x: 50, y: 696, size: 10.5, font: regular }
  );
  p3.drawText(
    '- Hallucination Risk: Mitigated via evidence-gated retrieval and citation ID verification.',
    { x: 50, y: 676, size: 10.5, font: regular }
  );

  return Buffer.from(await pdfDoc.save());
}

async function buildProjectAtlasV2() {
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Revised Launch Date, Budget, and Change Explanation
  const p1 = pdfDoc.addPage([612, 792]);
  p1.drawText('UPDATED PRODUCT REQUIREMENTS SPECIFICATION (Version 2.0)', { x: 50, y: 740, size: 14, font: bold });
  p1.drawText('Product Name: Project Atlas', { x: 50, y: 705, size: 13, font: bold });
  p1.drawText('Revised Launch Date: 30 March 2027', { x: 50, y: 678, size: 11, font: regular });
  p1.drawText('Revised Project Budget: $135,000', { x: 50, y: 658, size: 11, font: regular });
  p1.drawText('Development Duration: 14 weeks', { x: 50, y: 638, size: 11, font: regular });

  p1.drawText('1. Summary of Changed Requirements', { x: 50, y: 600, size: 12, font: bold });
  p1.drawText(
    'This revision supersedes Version 1.0. The launch date has moved from 15 March 2027 to',
    { x: 50, y: 580, size: 10.5, font: regular }
  );
  p1.drawText(
    '30 March 2027 (a 2-week extension), and the total project budget increased from $120,000',
    { x: 50, y: 564, size: 10.5, font: regular }
  );
  p1.drawText(
    'to $135,000 (+$15,000) to fund expanded OCR accuracy testing and a pre-launch security audit.',
    { x: 50, y: 548, size: 10.5, font: regular }
  );

  // Page 2: Updated Milestones Table & Risk Notes
  const p2 = pdfDoc.addPage([612, 792]);
  p2.drawText('2. Updated Delivery Milestones Schedule', { x: 50, y: 740, size: 12, font: bold });
  p2.drawText('Milestone', { x: 50, y: 710, size: 10.5, font: bold });
  p2.drawText('Revised Date', { x: 265, y: 710, size: 10.5, font: bold });
  p2.drawText('Owner', { x: 420, y: 710, size: 10.5, font: bold });

  p2.drawText('Architecture Sign-off', { x: 50, y: 688, size: 10.5, font: regular });
  p2.drawText('10 Jan 2027', { x: 265, y: 688, size: 10.5, font: regular });
  p2.drawText('Engineering Lead', { x: 420, y: 688, size: 10.5, font: regular });

  p2.drawText('Security Audit & Beta', { x: 50, y: 668, size: 10.5, font: regular });
  p2.drawText('05 Mar 2027', { x: 265, y: 668, size: 10.5, font: regular });
  p2.drawText('Security Lead', { x: 420, y: 668, size: 10.5, font: regular });

  p2.drawText('Production Launch', { x: 50, y: 648, size: 10.5, font: regular });
  p2.drawText('30 Mar 2027', { x: 265, y: 648, size: 10.5, font: regular });
  p2.drawText('Release Manager', { x: 420, y: 648, size: 10.5, font: regular });

  return Buffer.from(await pdfDoc.save());
}

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'project-atlas-prs-v1.pdf'), await buildProjectAtlasV1());
await fs.writeFile(path.join(outDir, 'project-atlas-prs-v2.pdf'), await buildProjectAtlasV2());

console.log(`Generated Project Atlas demo PDFs in ${outDir}`);
