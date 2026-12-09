/**
 * One-time MathLive configuration. Must run before any math field is created.
 */
import { MathfieldElement } from 'mathlive';
import 'mathlive/static.css';

MathfieldElement.soundsDirectory = null; // no keypress sounds
// Fonts are copied into public/ by scripts/copy-mathlive-assets.mjs. BASE_URL keeps
// this working when the app is served from a sub-folder (e.g. GitHub Pages).
MathfieldElement.fontsDirectory = `${import.meta.env.BASE_URL}mathlive-fonts`;

export { MathfieldElement };
