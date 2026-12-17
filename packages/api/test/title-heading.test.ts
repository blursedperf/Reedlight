import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { sameTitle, titleHeading } from '../src/inline-title';

const doc = (s: string) => Text.of(s.split('\n'));

describe('a first heading that repeats the note name', () => {
	it('is found after properties and blank lines, with the blank lines after it', () => {
		const d = doc('---\ncourse: Torts\n---\n\n# Contract  law\n\n\nText.');
		const r = titleHeading(d, 'Contract law');
		expect(r).not.toBeNull();
		expect(d.sliceString(r!.from, r!.to)).toBe('# Contract  law\n\n');
	});
	it('is found at the very top, and ignores case and closing hashes', () => {
		const d = doc('# contract LAW ##\nText.');
		expect(d.sliceString(...Object.values(titleHeading(d, 'Contract law')!) as [number, number])).toBe('# contract LAW ##');
	});
	it('is left alone when it differs, is not first, or is not a level 1 heading', () => {
		expect(titleHeading(doc('# Native title\n\nText.'), 'Contract law')).toBeNull();
		expect(titleHeading(doc('Text.\n\n# Contract law'), 'Contract law')).toBeNull();
		expect(titleHeading(doc('## Contract law\n'), 'Contract law')).toBeNull();
		expect(titleHeading(doc('---\nunclosed: yes\n# Contract law'), 'Contract law')).toBeNull();
	});
	it('compares as a reader would', () => {
		expect(sameTitle(' Contract   Law ', 'contract law')).toBe(true);
		expect(sameTitle('', '')).toBe(false);
	});
});
