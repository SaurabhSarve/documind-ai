import { execFileSync } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { chromium } from 'playwright';
import ffmpegPath from 'ffmpeg-static';
import ffprobePath from 'ffprobe-static';

const ROOT_DIR = process.cwd();
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
const BACKEND_URL = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '');
const DEMO_DIR = path.join(ROOT_DIR, 'artifacts', 'demo');
const SCREENSHOTS_DIR = path.join(DEMO_DIR, 'screenshots');
const RAW_VIDEO_DIR = path.join(DEMO_DIR, 'raw');
const FINAL_MP4_PATH = path.join(DEMO_DIR, 'DocuMind_AI_Demo.mp4');

const PDF_V1 = path.join(ROOT_DIR, 'demo-pdfs', 'project-atlas-prs-v1.pdf');
const PDF_V2 = path.join(ROOT_DIR, 'demo-pdfs', 'project-atlas-prs-v2.pdf');

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function verifyStackHealthy(): Promise<void> {
  const apiRes = await fetch(`${BACKEND_URL}/api/health`);
  if (!apiRes.ok) {
    throw new Error(`Backend health check failed with status ${apiRes.status}`);
  }
  const health = (await apiRes.json()) as {
    success: boolean;
    data?: {
      status: string;
      services: { mongodb: string; qdrant: string; geminiConfigured: boolean };
      models: { embeddingModel: string; generationModel: string };
    };
  };
  if (
    !health.success ||
    health.data?.services.mongodb !== 'connected' ||
    health.data?.services.qdrant !== 'connected' ||
    !health.data?.services.geminiConfigured
  ) {
    throw new Error(`Backend services not healthy: ${JSON.stringify(health)}`);
  }

  const webRes = await fetch(`${FRONTEND_URL}/`);
  if (!webRes.ok) {
    throw new Error(`Frontend check failed with status ${webRes.status}`);
  }

  console.log(
    `[Demo] Stack healthy (MongoDB: connected, Qdrant: connected, Model: ${health.data.models.generationModel})`
  );
}

async function launchDemoBrowser() {
  const candidates: Array<{ channel?: string; headless: boolean }> = process.env.PLAYWRIGHT_CHANNEL
    ? [{ channel: process.env.PLAYWRIGHT_CHANNEL, headless: true }]
    : [
        { channel: 'chrome', headless: true },
        { channel: 'msedge', headless: true },
        { headless: true },
      ];

  let lastErr: unknown;
  for (const opts of candidates) {
    try {
      const browser = await chromium.launch(opts);
      console.log(`[Demo] Launched browser (${opts.channel ?? 'bundled-chromium'})`);
      return browser;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function main(): Promise<void> {
  await verifyStackHealthy();
  await fs.access(PDF_V1);
  await fs.access(PDF_V2);

  await fs.rm(RAW_VIDEO_DIR, { recursive: true, force: true });
  await fs.mkdir(SCREENSHOTS_DIR, { recursive: true });
  await fs.mkdir(RAW_VIDEO_DIR, { recursive: true });

  const demoRunId = Date.now();
  const demoName = 'Atlas Demo Reviewer';
  const demoEmail = process.env.DEMO_USER_EMAIL || `demo.atlas.${demoRunId}@example.com`;
  const demoPassword = process.env.DEMO_USER_PASSWORD || `AtlasDemo!${demoRunId}`;

  const browser = await launchDemoBrowser();
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: {
      dir: RAW_VIDEO_DIR,
      size: { width: 1920, height: 1080 },
    },
  });

  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  let rawVideoPath: string | null = null;

  try {
    // SCENE 1 — INTRODUCTION (15–20s)
    console.log('[Scene 1] Landing page introduction...');
    await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'networkidle' });
    await pause(5500);
    await page.mouse.wheel(0, 420);
    await pause(5500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-landing.png') });
    await page.mouse.wheel(0, -420);
    await pause(4500);

    // SCENE 2 — AUTHENTICATION (15–20s)
    console.log('[Scene 2] Registration and authenticated dashboard...');
    await page.getByRole('button', { name: /Get Started/i }).click();
    await page.waitForURL('**/signup');
    await pause(2000);

    await page.locator('#name').fill(demoName);
    await pause(600);
    await page.locator('#email').fill(demoEmail);
    await pause(600);
    await page.locator('#password').fill(demoPassword);
    await pause(1200);
    await page.getByRole('button', { name: /Create Account/i }).click();

    await page.waitForURL('**/dashboard', { timeout: 20000 });
    await page.waitForSelector('text=Total Documents');
    await pause(9000);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '02-dashboard.png') });

    // SCENE 3 — PDF UPLOAD (25–35s)
    console.log('[Scene 3] Uploading Project Atlas PRS v1...');
    await page.getByRole('link', { name: 'Documents' }).click();
    await page.waitForURL('**/documents');
    await pause(3000);

    const fileInput = page.locator('input[type="file"][multiple]');
    await fileInput.setInputFiles(PDF_V1);

    // Wait until real PDF extraction + Gemini embedding + Qdrant indexing completes ("Ready")
    const v1Card = page
      .locator('div.rounded-xl', {
        hasText: 'project-atlas-prs-v1.pdf',
        has: page.getByRole('button', { name: /Preview/i }),
      })
      .first();
    await v1Card.waitFor({ timeout: 25000 });
    await v1Card.getByText('Ready', { exact: true }).waitFor({ timeout: 60000 });
    await pause(4000);

    await v1Card.click();
    await page.waitForSelector('text=Version History');
    await pause(10000);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '03-documents-v1-ready.png') });

    // SCENE 4 — DOCUMENT PREVIEW (20–25s)
    console.log('[Scene 4] Opening inline PDF preview...');
    await v1Card.getByRole('button', { name: /Preview/i }).click();
    await page.waitForSelector('[role="dialog"] iframe', { timeout: 20000 });
    await pause(14000);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '04-document-preview.png') });
    await page.getByRole('button', { name: 'Close PDF preview' }).click();
    await pause(4500);

    // SCENE 5 — GROUNDED AI CHAT & CITATIONS (40–50s)
    console.log('[Scene 5] Grounded AI Q&A with page-level citations...');
    await page.getByRole('link', { name: 'Chat Workspace' }).click();
    await page.waitForURL('**/chat');
    await pause(3500);

    // Select DOCUMENT A explicitly in Document Scope
    await page.getByRole('button', { name: /All Ready PDFs/i }).click();
    await pause(1200);
    await page.getByRole('button', { name: /project-atlas-prs-v1\.pdf/i }).click();
    await pause(1500);

    const chatInput = page.getByPlaceholder(/Ask a question grounded in your selected PDFs/i);
    await chatInput.click();
    await chatInput.type(
      'What is the Project Atlas budget and planned launch date? Cite the supporting pages.',
      { delay: 30 }
    );
    await pause(1000);
    await page.getByRole('button', { name: /Send/i }).click();

    await page.locator('button', { hasText: '[1]' }).first().waitFor({ timeout: 60000 });
    await page.locator('text=/120,000/').first().waitFor({ timeout: 10000 });
    await pause(5500);

    // Click citation badge [1] to highlight source excerpt
    await page.locator('button', { hasText: '[1]' }).first().click();
    await pause(5500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '05-chat-grounded-citations.png') });

    // Follow-up question hitting Page 2 table
    await chatInput.type('Who owns the Beta Release milestone and when is its target date?', {
      delay: 30,
    });
    await pause(800);
    await page.getByRole('button', { name: /Send/i }).click();
    await page.locator('text=/QA Lead/i').first().waitFor({ timeout: 60000 });
    await pause(2000);
    await page.locator('button', { hasText: '[1]' }).last().click();
    await pause(5500);

    // SCENE 6 — INSUFFICIENT EVIDENCE (20–25s)
    console.log('[Scene 6] Insufficient-evidence refusal check...');
    await chatInput.type("Does the document specify the CEO's home address?", { delay: 30 });
    await pause(1000);
    await page.getByRole('button', { name: /Send/i }).click();

    await page.waitForSelector('text=Insufficient Document Evidence', { timeout: 60000 });
    await pause(12000);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '06-insufficient-evidence.png') });

    // SCENE 7 — DOCUMENT VERSIONING (35–45s)
    console.log('[Scene 7] Uploading revised Document B as v2...');
    await page.getByRole('link', { name: 'Documents' }).click();
    await page.waitForURL('**/documents');
    await pause(2500);

    const docCardForVer = page
      .locator('div.rounded-xl', {
        hasText: 'project-atlas-prs-v1.pdf',
        has: page.getByRole('button', { name: /Preview/i }),
      })
      .first();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      docCardForVer.getByRole('button', { name: /New Version/i }).click(),
    ]);
    await chooser.setFiles(PDF_V2);

    const v2Card = page
      .locator('div.rounded-xl', {
        hasText: 'project-atlas-prs-v2.pdf',
        has: page.getByRole('button', { name: /Preview/i }),
      })
      .first();
    await v2Card.waitFor({ timeout: 30000 });
    await v2Card.getByText('Ready', { exact: true }).waitFor({ timeout: 60000 });
    await v2Card.click();
    await page.waitForSelector('text=superseded', { timeout: 20000 });
    await pause(10500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '07-documents-v2-active.png') });

    // Ask about revised launch date & budget in a fresh conversation
    await page.getByRole('link', { name: 'Chat Workspace' }).click();
    await page.waitForURL('**/chat');
    await pause(2000);
    await page.getByRole('button', { name: /New Conversation/i }).click();
    await pause(1500);

    await chatInput.type(
      'What is the revised Project Atlas launch date and budget?',
      { delay: 30 }
    );
    await pause(800);
    await page.getByRole('button', { name: /Send/i }).click();

    await page.locator('text=/135,000/').first().waitFor({ timeout: 60000 });
    await pause(3000);
    await page.locator('button', { hasText: '[1]' }).last().click();
    await pause(8500);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '08-chat-v2-updated.png') });

    // SCENE 8 — DELETION (15–20s)
    console.log('[Scene 8] Deleting demo document and verifying cleanup...');
    await page.getByRole('link', { name: 'Documents' }).click();
    await page.waitForURL('**/documents');
    await pause(2500);

    await page.getByRole('button', { name: /Delete project-atlas-prs-v2\.pdf/i }).click();
    await pause(2500);
    await page.getByRole('button', { name: /Delete Permanently/i }).click();

    await page.waitForSelector('text=No matching documents', { timeout: 30000 });
    await pause(8000);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '09-documents-deleted.png') });

    // SCENE 9 — CLOSING (10–15s)
    console.log('[Scene 9] Closing dashboard and system status overview...');
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await page.waitForURL('**/dashboard');
    await pause(6000);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.waitForURL('**/settings');
    await page.waitForSelector('text=System & AI Configuration');
    await pause(8000);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '10-closing-settings.png') });

    const video = page.video();
    await context.close();
    if (video) {
      rawVideoPath = await video.path();
    }
  } catch (err) {
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'error-state.png') }).catch(() => {});
    const video = page.video();
    await context.close().catch(() => {});
    if (video) {
      rawVideoPath = await video.path().catch(() => null);
    }
    throw err;
  } finally {
    await browser.close();
  }

  if (!rawVideoPath) {
    throw new Error('Playwright did not produce a raw video file.');
  }
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static binary path is unavailable.');
  }

  console.log('[Demo] Transcoding WebM -> 1920x1080 30FPS H.264 MP4...');
  execFileSync(
    ffmpegPath,
    [
      '-y',
      '-i',
      rawVideoPath,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      '-vf',
      'scale=1920:1080',
      '-movflags',
      '+faststart',
      '-an',
      FINAL_MP4_PATH,
    ],
    { stdio: 'inherit' }
  );

  await fs.rm(RAW_VIDEO_DIR, { recursive: true, force: true });

  const stat = await fs.stat(FINAL_MP4_PATH);
  const ffprobeBin = ffprobePath.path;
  const probeRaw = execFileSync(ffprobeBin, [
    '-v',
    'error',
    '-show_format',
    '-show_streams',
    '-of',
    'json',
    FINAL_MP4_PATH,
  ]).toString();

  const probe = JSON.parse(probeRaw) as {
    format?: { duration?: string; size?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
  };

  const videoStream = probe.streams?.find((s) => s.codec_type === 'video');
  const audioStream = probe.streams?.find((s) => s.codec_type === 'audio');

  console.log('\n=== DEMO VIDEO VERIFICATION ===');
  console.log('Output MP4:', FINAL_MP4_PATH);
  console.log('Size (bytes):', stat.size);
  console.log('Duration (sec):', Number(probe.format?.duration ?? 0).toFixed(2));
  console.log('Resolution:', `${videoStream?.width}x${videoStream?.height}`);
  console.log('Codec:', videoStream?.codec_name);
  console.log('Frame rate:', videoStream?.r_frame_rate);
  console.log('Audio stream:', audioStream ? audioStream.codec_name : 'none (silent UI demo)');
  console.log('Browser console errors:', consoleErrors.length);
  if (consoleErrors.length > 0) {
    console.warn('Console errors:', consoleErrors);
  }
}

main().catch((err) => {
  console.error('[Demo Recording Failed]', err);
  process.exit(1);
});
