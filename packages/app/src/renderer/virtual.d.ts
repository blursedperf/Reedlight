declare module 'virtual:phosphor-icons' {
	/** Generated at build time from @phosphor-icons/core: one path per icon and weight. */
	const data: { weights: string[]; icons: Record<string, string[]> };
	export default data;
}

declare module 'virtual:changelog' {
	/** CHANGELOG.md, bundled at build time. */
	const text: string;
	export default text;
}

declare module 'virtual:privacy' {
	/** The website's privacy page, bundled at build time. */
	const text: string;
	export default text;
}

declare module 'virtual:build-date' {
	/** The date of the commit this version is built from (ISO), written at build time. */
	const text: string;
	export default text;
}

declare module 'pdfjs-dist/build/pdf.worker.mjs' {
	/** pdf.js's parser, run on the page's own thread (see pdf/engine.ts). */
	export const WorkerMessageHandler: unknown;
}
