import { describe, expect, it } from 'vitest';
import { type Target, blackOut, exportLinks, exportNames, exportText, strip } from '../src/renderer/export-text';

const find = (p: string): Target => (/\.(png|pdf|mp3)$/.test(p) ? { attachment: `Files/${p.split('/').pop()}` } : p === 'All.base' || p === 'Note' ? 'other' : null);
const run = (text: string, words: string[] = []) => exportText(text, exportLinks(text, find), words, (l, shown) => (l.path ? `<${l.path}${l.subpath}|${shown}>` : `{${shown}}`));

describe('the text of an export', () => {
	it('finds attachments however they are linked, and leaves code and links to notes', () => {
		expect(run('![[a.png|300]] [[b.pdf#page=3|p 3]] ![pic](x/a.png) [[Note]] `![[a.png]]`')).toBe('<Files/a.png|> <Files/b.pdf#page=3|p 3> <Files/a.png|pic> [[Note]] `![[a.png]]`');
	});
	it('embeds of anything else are not links to follow', () => {
		expect(run('See ![[Note|that note]] and ![[All.base]]')).toBe('See {that note} and {}');
	});
	it('blacks out words round a link and in its caption, never where it leads', () => {
		expect(run('Smith: ![[Smith.png|Smith at work]]', ['smith'])).toBe('█████: <Files/Smith.png|█████ at work>');
		// The marks that stand for links cannot be written in the note.
		expect(run('a\ue000b ![[a.png]]')).toBe('ab <Files/a.png|>');
	});
	it('works with more links than there are marks', () => {
		const n = 13_000;
		expect(run('![[a.png]] '.repeat(n))).toBe('<Files/a.png|> '.repeat(n));
	});
	it('names the copies: their own, one each, and none that says a word blacked out', () => {
		expect([...exportNames(['x/a.png', 'y/A.png', 'z/Smith v Jones.pdf'], ['smith']).values()]).toEqual(['a.png', 'A 1.png', 'Attachment 1.pdf']);
	});
	it('leaves out comments and properties', () => {
		expect(strip('---\na: 1\n---\nText %%secret ![[a.png]]%% end', { comments: true, frontmatter: true, words: [] })).toBe('Text  end');
		expect(blackOut('Ann', ['ann'])).toBe('███');
	});
});
