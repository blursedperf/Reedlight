/**
 * Pictures on the page, as in AGLC4's: the preview, Word, HTML and PDF draw a picture embedded on a line of its own
 * (`![[path]]`, as expandEmbeds leaves it) at its own size, made smaller to fit the text's width and most of a page.
 */
import type { PagePicture } from '@reedlight/api';
import { pageGeometry } from '../layout/metrics';

/** Pictures by their path in the trove. */
export type Pictures = Record<string, PagePicture>;

/** A picture's path, when the line is only a picture embed. */
export function pictureLine(line: string): string | null {
	const m = /^\s*!\[\[([^\]|\n]+)\]\]\s*$/.exec(line);
	return m && /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(m[1]!) ? m[1]! : null;
}

/** The size to draw a picture at, in points: its own (at 96 pixels to the inch), no wider than the text, no taller than 60% of a page. */
export function pictureSize(p: PagePicture, paper: 'letter' | 'a4'): { width: number; height: number } {
	const g = pageGeometry(paper);
	const w = p.width * 0.75;
	const h = p.height * 0.75;
	const scale = Math.min(1, g.contentWidth / w, (g.contentHeight * 0.6) / h);
	return { width: w * scale, height: h * scale };
}
