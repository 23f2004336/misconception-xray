// Copies MathLive's math fonts into public/ so they are served identically in
// development and in the production build. (Vite's dependency optimiser moves
// MathLive's code, which breaks the library's default relative font path.)
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', 'mathlive', 'fonts');
const target = join(root, 'public', 'mathlive-fonts');

if (!existsSync(source)) {
  console.error(`MathLive fonts not found at ${source}. Run "npm install" first.`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
console.log(`Copied MathLive fonts -> ${target}`);
