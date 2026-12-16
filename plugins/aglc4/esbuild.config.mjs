import { buildPlugin, docxWithoutBase64 } from '../../scripts/plugin-build.mjs';

await buildPlugin(import.meta.url, { plugins: [docxWithoutBase64] });
