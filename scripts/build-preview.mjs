// Builds preview.html: the app (index.html) with the local mock runtime loaded first.
// Usage: node scripts/build-preview.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');
const tag = '<script src="dev/mock-runtime.js"></script>';
if (!html.includes('<head>')) throw new Error('index.html has no <head>');
writeFileSync('preview.html', html.replace('<head>', '<head>\n' + tag), 'utf8');
console.log('Wrote preview.html. Serve this folder (for example: npx serve .) and open /preview.html');
