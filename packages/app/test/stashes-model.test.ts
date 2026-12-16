import { describe, expect, it } from 'vitest';
import { deleteStashTags, parseStashTags, renameStashTags, suggestedStashTags, taggedParent, stashChildren, stashRoots } from '../src/renderer/stashes-model';

const tags = { 'Torts': 'stash', 'Torts/Negligence': 'topic', 'Torts/Negligence/Duty': 'topic', 'Uni/2026/Contracts': 'stash', 'Loose topic': 'topic' } as const;

describe('stash tags', () => {
	it('reads the file, dropping what is not a stash or topic', () => {
		expect(parseStashTags('{"Torts":"stash","Torts/Negligence":"topic","Odd":"client","":"stash"}')).toEqual({ Torts: 'stash', 'Torts/Negligence': 'topic' });
		expect(parseStashTags('not json')).toEqual({});
		expect(parseStashTags('[1,2]')).toEqual({});
	});
	it('finds the nearest tagged folder above, whatever lies between', () => {
		expect(taggedParent(tags, 'Torts/Negligence/Duty')).toBe('Torts/Negligence');
		expect(taggedParent(tags, 'Torts/Untagged/Deep')).toBe('Torts');
		expect(taggedParent(tags, 'Uni/2026/Contracts')).toBeNull();
	});
	it('puts folders with nothing tagged above them at the top, and the rest under their nearest', () => {
		expect(stashRoots(tags).sort()).toEqual(['Loose topic', 'Torts', 'Uni/2026/Contracts']);
		expect(stashChildren(tags, 'Torts')).toEqual(['Torts/Negligence']);
		expect(stashChildren(tags, 'Torts/Negligence')).toEqual(['Torts/Negligence/Duty']);
	});
	it('follows a folder renamed or moved, with the folders inside it, and drops a deleted one', () => {
		expect(renameStashTags(tags, 'Torts', 'Law of Torts')).toEqual({ 'Law of Torts': 'stash', 'Law of Torts/Negligence': 'topic', 'Law of Torts/Negligence/Duty': 'topic', 'Uni/2026/Contracts': 'stash', 'Loose topic': 'topic' });
		expect(renameStashTags(tags, 'Tort', 'X')).toEqual(tags);
		expect(deleteStashTags(tags, 'Torts/Negligence')).toEqual({ 'Torts': 'stash', 'Uni/2026/Contracts': 'stash', 'Loose topic': 'topic' });
	});
	it('suggests what Stashes showed before tags: top folders as stashes, folders in them as topics', () => {
		const folders = ['Torts', 'Torts/Negligence', 'Torts/Negligence/Deep', 'attachments', 'attachments/x', 'Archive', 'Archive/Old', '.hidden', 'Contracts'];
		const skip = (p: string) => p === 'attachments' || p === 'Archive' || p.startsWith('Archive/');
		expect(suggestedStashTags(folders, skip)).toEqual({ Torts: 'stash', 'Torts/Negligence': 'topic', Contracts: 'stash' });
	});
});
