import { buildPlugin } from '../../scripts/plugin-build.mjs';

await buildPlugin(import.meta.url);
