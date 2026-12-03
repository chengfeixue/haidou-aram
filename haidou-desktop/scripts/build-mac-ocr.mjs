import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const swiftSrc = path.resolve(rootDir, 'src/main/ocr/mac-ocr.swift');
const binDir = path.resolve(rootDir, 'bin');
const outBin = path.resolve(binDir, 'mac-ocr');

if (process.platform !== 'darwin') {
  console.log('[build-mac-ocr] Non-macOS platform, skipping Swift Vision OCR build.');
  process.exit(0);
}

if (!fs.existsSync(swiftSrc)) {
  console.log('[build-mac-ocr] mac-ocr.swift not yet created, skipping.');
  process.exit(0);
}

fs.mkdirSync(binDir, { recursive: true });

try {
  const srcMtime = fs.statSync(swiftSrc).mtimeMs;
  if (fs.existsSync(outBin) && fs.statSync(outBin).mtimeMs >= srcMtime) {
    console.log('[build-mac-ocr] mac-ocr binary is up to date.');
    process.exit(0);
  }
  console.log('[build-mac-ocr] Compiling mac-ocr.swift with Apple Vision framework...');
  execFileSync('swiftc', ['-O', swiftSrc, '-o', outBin], { stdio: 'inherit' });
  console.log(`[build-mac-ocr] Built ${outBin}`);
} catch (err) {
  console.warn('[build-mac-ocr] Warning: failed to compile mac-ocr.swift:', err.message);
}
