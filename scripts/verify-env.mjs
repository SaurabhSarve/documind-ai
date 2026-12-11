import fs from 'fs';
import path from 'path';

const root = process.cwd();
const envPath = path.join(root, '.env');

console.log('=== DocuMind AI Environment Check ===');

if (!fs.existsSync(envPath)) {
  console.warn('Warning: .env file not found at repository root. Copy .env.example to .env first.');
  process.exitCode = 1;
} else {
  const content = fs.readFileSync(envPath, 'utf8');
  const hasGeminiKey =
    /^GEMINI_API_KEY=(.+)$/m.test(content) &&
    !/^GEMINI_API_KEY=(your_gemini_api_key_here|\s*)$/m.test(content);

  console.log(`.env file: found`);
  console.log(`GEMINI_API_KEY configured: ${hasGeminiKey ? 'yes' : 'no (AI endpoints require a valid key)'}`);
}
