import fs from 'fs/promises';
import path from 'path';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const outDir = path.resolve(process.cwd(), 'demo-pdfs');

async function buildHandbookV1() {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const p1 = pdfDoc.addPage([600, 800]);
  p1.drawText('Aurora Technologies Employee Handbook (Version 1)', { x: 50, y: 740, size: 16, font });
  p1.drawText('Section 1: Paid Time Off & Mileage', { x: 50, y: 700, size: 13, font });
  p1.drawText('Full-time employees receive 22 days of paid time off per calendar year.', { x: 50, y: 675, size: 11, font });
  p1.drawText('Standard mileage reimbursement rate is $0.58 per mile.', { x: 50, y: 650, size: 11, font });

  const p2 = pdfDoc.addPage([600, 800]);
  p2.drawText('Section 2: 2026 Department Allocations', { x: 50, y: 740, size: 13, font });
  p2.drawText('Department', { x: 50, y: 690, size: 11, font });
  p2.drawText('Annual Budget', { x: 240, y: 690, size: 11, font });
  p2.drawText('Headcount', { x: 430, y: 690, size: 11, font });

  p2.drawText('Platform Engineering', { x: 50, y: 668, size: 11, font });
  p2.drawText('$1,450,000', { x: 240, y: 668, size: 11, font });
  p2.drawText('14', { x: 430, y: 668, size: 11, font });

  p2.drawText('AI Research', { x: 50, y: 646, size: 11, font });
  p2.drawText('$2,100,000', { x: 240, y: 646, size: 11, font });
  p2.drawText('11', { x: 430, y: 646, size: 11, font });

  const p3 = pdfDoc.addPage([600, 800]);
  p3.drawText('Section 3: Corporate Travel Policy', { x: 50, y: 740, size: 13, font });
  p3.drawText('International business class flights are approved for flights exceeding 8 hours.', {
    x: 50,
    y: 710,
    size: 11,
    font,
  });

  return Buffer.from(await pdfDoc.save());
}

async function buildHandbookV2() {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const p1 = pdfDoc.addPage([600, 800]);
  p1.drawText('Aurora Technologies Employee Handbook (Version 2 - Updated)', { x: 50, y: 740, size: 16, font });
  p1.drawText('Section 1: Paid Time Off & Mileage', { x: 50, y: 700, size: 13, font });
  p1.drawText('Full-time employees receive 25 days of paid time off per calendar year.', { x: 50, y: 675, size: 11, font });
  p1.drawText('Standard mileage reimbursement rate has been updated to $0.70 per mile.', { x: 50, y: 650, size: 11, font });

  const p2 = pdfDoc.addPage([600, 800]);
  p2.drawText('Section 2: 2026 Department Allocations (Revised)', { x: 50, y: 740, size: 13, font });
  p2.drawText('Department', { x: 50, y: 690, size: 11, font });
  p2.drawText('Annual Budget', { x: 240, y: 690, size: 11, font });
  p2.drawText('Headcount', { x: 430, y: 690, size: 11, font });
  p2.drawText('AI Research', { x: 50, y: 668, size: 11, font });
  p2.drawText('$2,400,000', { x: 240, y: 668, size: 11, font });
  p2.drawText('13', { x: 430, y: 668, size: 11, font });

  return Buffer.from(await pdfDoc.save());
}

async function buildSlaAddendum() {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const p1 = pdfDoc.addPage([600, 800]);
  p1.drawText('Aurora Cloud SLA Addendum B', { x: 50, y: 740, size: 16, font });
  p1.drawText('Enterprise tier guaranteed monthly uptime is 99.99% with 15-minute RPO.', {
    x: 50,
    y: 700,
    size: 11,
    font,
  });
  return Buffer.from(await pdfDoc.save());
}

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'aurora-handbook-v1.pdf'), await buildHandbookV1());
await fs.writeFile(path.join(outDir, 'aurora-handbook-v2.pdf'), await buildHandbookV2());
await fs.writeFile(path.join(outDir, 'aurora-sla-addendum.pdf'), await buildSlaAddendum());

console.log(`Generated sample demo PDFs in ${outDir}`);
