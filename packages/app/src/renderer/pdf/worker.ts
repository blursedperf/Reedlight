/**
 * pdf.js's parser, in a worker of its own: reedlight://app/pdf/worker.js, one for each open PDF (engine.ts). A PDF is the
 * most complex file Reedlight reads and often comes from someone else, so it is read where there is no `window.reedlight`:
 * no way to the notes, the clipboard or the settings. Its content policy (build.mjs) lets it load its two picture
 * decoders and nothing else. Importing the module starts it.
 */
import 'pdfjs-dist/build/pdf.worker.mjs';
