import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitepress';

/** The version the download links point at: the app's, as released from this commit. */
const version: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
/** Follow the GitHub repository automatically in CI (works both before and after a repo rename). */
const repoSlug = process.env.GITHUB_REPOSITORY || 'blursedperf/Reedlight';
const [owner, repoName] = repoSlug.split('/');
const repo = `https://github.com/${repoSlug}`;
const base = `/${repoName}/`;
/** The name the installers of that version carry: releases up to 0.25.4 came out as Docketeer, and up to 1.10.0 as Fen. */
const older = (a: string, b: string) => {
	const [x, y] = [a, b].map((v) => v.split('.').map(Number));
	for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
	return false;
};
const assetName = older('1.10.0', version) ? 'Reedlight' : older('0.25.4', version) ? 'Fen' : 'Docketeer';

export default defineConfig({
	title: 'Reedlight',
	description: 'A quiet, offline place to keep your notes: plain Markdown in a folder of your own, the Jetty one key away, tiling panes, encryption, and optional plugins for tasks, flashcards, outlines and citations. Free for macOS, Windows and Linux.',
	lang: 'en-AU',
	base,
	cleanUrls: true,
	lastUpdated: true,
	head: [
		['link', { rel: 'icon', type: 'image/png', href: `${base}favicon.png` }],
		// On an iPhone's home screen: the app's own full-bleed icon (iOS rounds it).
		['link', { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` }],
		['meta', { property: 'og:title', content: 'Reedlight — a quiet, offline place to keep your notes' }],
		['meta', { property: 'og:description', content: 'Plain Markdown in a folder of your own, the Jetty one key away, tiling panes, local encryption and optional plugins for tasks, flashcards, outlines and citations. Nothing goes online.' }],
		['meta', { property: 'og:image', content: `https://${owner}.github.io${base}screenshots/01-main-crisp-light.png` }],
	],
	vite: {
		define: { __VERSION__: JSON.stringify(version), __ASSET_NAME__: JSON.stringify(assetName), __REPO__: JSON.stringify(repo) },
	},
	themeConfig: {
		// Beside the site's name, so it says nothing more to a screen reader.
		logo: { src: '/logo.png', alt: '' },
		nav: [
			{ text: 'Why Reedlight', link: '/why' },
			{ text: 'Guide', link: '/guide/getting-started' },
			{ text: 'Privacy', link: '/privacy' },
			{ text: 'Support', link: '/support' },
			{ text: 'Download', link: '/download' },
			{ text: `v${version} beta`, items: [
				{ text: 'What’s new', link: `${repo}/blob/master/CHANGELOG.md` },
				{ text: 'All releases', link: `${repo}/releases` },
			] },
		],
		sidebar: [
			{
				text: 'Start here',
				items: [
					{ text: 'Why Reedlight', link: '/why' },
					{ text: 'Download and install', link: '/download' },
					{ text: 'Getting started', link: '/guide/getting-started' },
					{ text: 'Keyboard shortcuts', link: '/guide/shortcuts' },
				],
			},
			{
				text: 'Using Reedlight',
				items: [
					{ text: 'The Jetty', link: '/guide/jetty' },
					{ text: 'Writing notes', link: '/guide/writing' },
					{ text: 'Ponds and stashes', link: '/guide/ponds' },
					{ text: 'Panes and layouts', link: '/guide/panes' },
					{ text: 'PDFs and recordings', link: '/guide/sources' },
					{ text: 'Locking notes', link: '/guide/locking' },
					{ text: 'Appearance', link: '/guide/appearance' },
				],
			},
			{
				text: 'Plugins and study',
				items: [
					{ text: 'Tasks', link: '/guide/tasks' },
					{ text: 'Daily planner', link: '/guide/daily-planner' },
					{ text: 'Databases', link: '/guide/database' },
					{ text: 'Flashcards and the timer', link: '/guide/study' },
					{ text: 'Searching outlines', link: '/guide/outlines' },
					{ text: 'AGLC4 citations', link: '/guide/aglc4' },
					{ text: 'Bluebook citations', link: '/guide/bluebook' },
				],
			},
			{
				text: 'More',
				items: [
					{ text: 'Privacy', link: '/privacy' },
					{ text: 'No warranty', link: '/disclaimer' },
					{ text: 'Writing plugins', link: '/plugins' },
					{ text: 'Support Reedlight', link: '/support' },
				],
			},
		],
		socialLinks: [{ icon: 'github', link: repo }],
		search: { provider: 'local' },
		editLink: { pattern: `${repo}/edit/master/site/:path`, text: 'Suggest a change to this page' },
		footer: {
			message: 'Reedlight runs entirely offline. This website is the only part of it on the internet.',
			copyright: `Free and open source, under the MIT licence. Provided as is, with no warranty: <a href="${base}disclaimer">see the disclaimer</a>.`,
		},
	},
});
