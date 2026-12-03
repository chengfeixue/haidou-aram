import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.resolve(rootDir, '../haidou/dist');
const dstDir = path.resolve(rootDir, 'web');

if (!fs.existsSync(srcDir)) {
  console.error(`[sync-web] Source directory not found: ${srcDir}`);
  process.exit(1);
}

fs.rmSync(dstDir, { recursive: true, force: true });
fs.cpSync(srcDir, dstDir, {
  recursive: true,
  filter: (source) => path.basename(source) !== '.DS_Store',
});

console.log(`[sync-web] Synced ${srcDir} -> ${dstDir}`);
