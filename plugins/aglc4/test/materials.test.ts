import { describe, expect, it } from 'vitest';
import { analyseFootnote } from '../src/aglc/citation';
import { MATERIALS } from '../src/aglc/materials';

describe('kinds of source to cite', () => {
	it('has a unique id, a group and a correct AGLC4 example for each', () => {
		expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length);
		for (const m of MATERIALS) {
			const issues = analyseFootnote(`${m.example}.`, { showInfo: false }).issues;
			expect([m.id, issues.map((i) => i.rule)]).toEqual([m.id, []]);
		}
	});

	it('includes government, law reform and inquiry reports, interim and final', () => {
		const ids = MATERIALS.map((m) => m.id);
		for (const id of ['government-report', 'pc-inquiry', 'pc-draft', 'interim-report', 'final-report', 'royal-commission', 'law-reform-report', 'law-reform-paper', 'committee-report', 'submission']) {
			expect(ids).toContain(id);
		}
		const pc = MATERIALS.find((m) => m.id === 'pc-inquiry')!;
		expect(pc.template).toBe('Productivity Commission, *${Title}* (Inquiry Report No ${1}, ${1 January 2000})');
	});

	it('recognises reports and submissions as citations, so they are checked', () => {
		const kind = (t: string) => analyseFootnote(t).segments[0]!.kind;
		for (const id of ['government-report', 'pc-inquiry', 'pc-draft', 'interim-report', 'final-report', 'royal-commission', 'law-reform-report', 'law-reform-paper', 'committee-report']) {
			expect([id, kind(`${MATERIALS.find((m) => m.id === id)!.example}.`)]).toEqual([id, 'book']);
		}
		expect(kind(`${MATERIALS.find((m) => m.id === 'submission')!.example}.`)).toBe('submission');
		// A mistake in a report is found.
		expect(analyseFootnote('Productivity Commission, *Title* (Inquiry Report No 95, 30 June 2020), 12.').issues.map((i) => i.rule)).toContain('book-pinpoint-comma');
	});
});
