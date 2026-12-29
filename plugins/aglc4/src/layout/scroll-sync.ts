/**
 * Scrolling the page preview and the note together. Whichever is scrolled by hand (a wheel, a trackpad, a scroll bar,
 * or the keys on the pages) leads, and the other keeps to the same paragraph. Scrolling the app does itself leads
 * nothing, so writing never sets the two chasing each other.
 */
import type { EditorView } from '@codemirror/view';
import { type FootnoteScan, scanFootnotes } from '../footnotes';
import { type Anchor, between, paragraphSources } from './sync';

/** How long after a wheel turn or a drag a scroll still counts as made by hand. */
const BY_HAND_MS = 250;

export class ScrollSync {
	private handled = -Infinity;
	private held = false;
	/** What the hand is on. The other side scrolls because of it, and must not lead in turn. */
	private leader: 'pages' | 'note' | null = null;
	private frame = 0;
	private sources: { text: string; words: string[]; scan: FootnoteScan; at: (number | null)[] } | null = null;

	/** `note` gives the editor showing the note in its main pane, or null; `words` each paragraph's, as the pages show it. */
	constructor(private scroller: HTMLElement, private pages: HTMLElement, private note: () => EditorView | null, private words: () => string[]) {}

	/** Listen, and return what stops it. */
	start(): () => void {
		const doc = this.scroller.ownerDocument;
		const lead = (e: Event) => {
			const on = e.target as Node;
			this.leader = this.scroller.contains(on) ? 'pages' : this.note()?.scrollDOM.contains(on) ? 'note' : null;
		};
		const hand = (e: Event) => { lead(e); this.handled = performance.now(); };
		const down = (e: Event) => { lead(e); this.held = true; };
		const up = () => { if (this.held) this.handled = performance.now(); this.held = false; };
		const scrolled = (e: Event) => {
			if (!this.held && performance.now() - this.handled > BY_HAND_MS) return;
			const pagesLead = this.leader === 'pages';
			if (!this.leader || e.target !== (pagesLead ? this.scroller : this.note()?.scrollDOM)) return;
			cancelAnimationFrame(this.frame);
			this.frame = requestAnimationFrame(() => { if (pagesLead) this.toNote(); else this.toPages(); });
		};
		// Scroll events do not bubble, so they are caught on their way down.
		const on = { capture: true, passive: true };
		doc.addEventListener('wheel', hand, on);
		doc.addEventListener('touchmove', hand, on);
		this.scroller.addEventListener('keydown', hand, on);
		doc.addEventListener('pointerdown', down, on);
		doc.addEventListener('pointerup', up, on);
		doc.addEventListener('pointercancel', up, on);
		doc.addEventListener('scroll', scrolled, on);
		return () => {
			cancelAnimationFrame(this.frame);
			doc.removeEventListener('wheel', hand, on);
			doc.removeEventListener('touchmove', hand, on);
			this.scroller.removeEventListener('keydown', hand, on);
			doc.removeEventListener('pointerdown', down, on);
			doc.removeEventListener('pointerup', up, on);
			doc.removeEventListener('pointercancel', up, on);
			doc.removeEventListener('scroll', scrolled, on);
		};
	}

	/** Each paragraph's place in the note and in the pages, in order down both. */
	private anchors(cm: EditorView): Anchor[] {
		const words = this.words();
		const text = cm.state.doc.toString();
		if (this.sources?.text !== text || this.sources.words !== words) {
			const scan = scanFootnotes(text);
			this.sources = { text, words, scan, at: paragraphSources(text, words, scan) };
		}
		const top = this.scroller.getBoundingClientRect().top - this.scroller.scrollTop;
		const out: Anchor[] = [];
		const seen = new Set<number>();
		for (const el of this.pages.querySelectorAll<HTMLElement>('.aglc-pv-clip[data-block]')) {
			const block = Number(el.dataset.block);
			const offset = this.sources.at[block];
			// A paragraph carried over a page is in two parts: the first counts.
			if (seen.has(block) || offset === null || offset === undefined) continue;
			seen.add(block);
			out.push({ offset, y: el.getBoundingClientRect().top - top });
		}
		return out;
	}

	private toPages(): void {
		const cm = this.note();
		if (!cm) return;
		const { scrollTop } = cm.scrollDOM;
		if (scrollTop <= 0) { this.scroller.scrollTop = 0; return; }
		const anchors = this.anchors(cm);
		const line = cm.lineBlockAtHeight(this.top(cm) + scrollTop);
		// Among the footnotes at the foot of the note, the pages stay where they are.
		if (this.sources?.scan.defs.some((d) => line.from >= d.from && line.from <= d.to)) return;
		const part = line.height > 0 ? Math.min(1, Math.max(0, (this.top(cm) + scrollTop - line.top) / line.height)) : 0;
		const y = between(anchors, 'offset', 'y', line.from + part * line.length);
		if (y !== null) this.scroller.scrollTop = y;
	}

	private toNote(): void {
		const cm = this.note();
		if (!cm) return;
		if (this.scroller.scrollTop <= 0) { cm.scrollDOM.scrollTop = 0; return; }
		const at = between(this.anchors(cm), 'y', 'offset', this.scroller.scrollTop);
		if (at === null) return;
		const line = cm.lineBlockAt(Math.min(cm.state.doc.length, Math.round(at)));
		const part = line.length > 0 ? Math.min(1, (at - line.from) / line.length) : 0;
		cm.scrollDOM.scrollTop = line.top + part * line.height - this.top(cm);
	}

	/** How far down the document the editor's view starts when it is not scrolled (less than 0 with a title above it). */
	private top(cm: EditorView): number {
		return cm.scrollDOM.getBoundingClientRect().top - cm.documentTop - cm.scrollDOM.scrollTop;
	}
}
