import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitepress';

/** The version the download links point at: the app's, as released from this commit. */
const version: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
/** Follow the GitHub repository automatically in CI (works both before and after a repo rename). */
const repoSlug = process.env.GITHUB_REPOSITORY || 'blursedperf/ragstone';
const [owner, repoName] = repoSlug.split('/');
const repo = `https://github.com/${repoSlug}`;
const base = `/${repoName}/`;

export default defineConfig({
	title: 'Ragstone',
	description: 'Notes that stay on your computer: plain Markdown in a folder of your own, the Jetty one key away, tiling panes, encryption, and optional plugins for tasks, flashcards, outlines and citations. Free for Windows, macOS and Linux.',
	lang: 'en-AU',
	base,
	cleanUrls: true,
	lastUpdated: true,
	head: [
		['link', { rel: 'icon', type: 'image/png', href: `${base}favicon.png` }],
		// On an iPhone's home screen: the app's own full-bleed icon (iOS rounds it).
		['link', { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` }],
		['meta', { property: 'og:title', content: 'Ragstone: notes that stay on your computer' }],
		['meta', { property: 'og:description', content: 'Plain Markdown in a folder of your own, the Jetty one key away, tiling panes, local encryption and optional plugins for tasks, flashcards, outlines and citations. Nothing goes online.' }],
		['meta', { property: 'og:image', content: `https://${owner}.github.io${base}screenshots/01-main-light.png` }],
	],
	vite: {
		define: { __VERSION__: JSON.stringify(version), __REPO__: JSON.stringify(repo) },
	},
	themeConfig: {
		// Beside the site's name, so it says nothing more to a screen reader.
		logo: { src: '/logo.png', alt: '' },
		nav: [
			{ text: 'Why Ragstone', link: '/why' },
			{ text: 'Guide', link: '/guide/getting-started' },
			{ text: 'Privacy', link: '/privacy' },
			{ text: 'Support', link: '/support' },
			{ text: 'Download', link: '/download' },
			{ text: `v${version} alpha`, items: [
				{ text: 'What’s new', link: `${repo}/blob/master/CHANGELOG.md` },
				{ text: 'Moving from Reedlight', link: '/upgrading' },
				{ text: 'All releases', link: `${repo}/releases` },
			] },
		],
		sidebar: [
			{
				text: 'Start here',
				items: [
					{ text: 'Why Ragstone', link: '/why' },
					{ text: 'Download and install', link: '/download' },
					{ text: 'Getting started', link: '/guide/getting-started' },
					{ text: 'Keyboard shortcuts', link: '/guide/shortcuts' },
				],
			},
			{
				text: 'Using Ragstone',
				items: [
					{ text: 'The Jetty', link: '/guide/jetty' },
					{ text: 'Writing notes', link: '/guide/writing' },
					{ text: 'Troves', link: '/guide/troves' },
					{ text: 'Panes and layouts', link: '/guide/panes' },
					{ text: 'PDFs and recordings', link: '/guide/sources' },
					{ text: 'Encrypting notes', link: '/guide/locking' },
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
					{ text: 'Code signing', link: '/code-signing' },
					{ text: 'Writing plugins', link: '/plugins' },
					{ text: 'Support Ragstone', link: '/support' },
				],
			},
		],
		socialLinks: [{ icon: 'github', link: repo }],
		search: { provider: 'local' },
		editLink: { pattern: `${repo}/edit/master/site/:path`, text: 'Suggest a change to this page' },
		footer: {
			message: 'Ragstone runs entirely offline. This website is the only part of it on the internet.',
			copyright: `Free and open source, under the MIT licence. Provided as is, with no warranty: <a href="${base}disclaimer">see the disclaimer</a>.`,
		},
	},
});
