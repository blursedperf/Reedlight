import { describe, expect, it } from 'vitest';
// The YAML reader the app reads properties with.
import { parse as parseYaml } from 'yaml';
import { assignmentTemplate } from '../src/template';
import { NOTE_PROPERTIES, ON_PROPERTY, noteSettings } from '../src/scope';
import { PROMPTS_PROPERTY } from '../src/prompts/engine';
import { DEFAULT_SETTINGS } from '../src/settings';

describe('AGLC4 assignment template', () => {
	const [, yaml, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(assignmentTemplate())!;
	const props = parseYaml(yaml!) as Record<string, unknown>;

	it('sets every property the plugin reads', () => {
		expect(Object.keys(props).sort()).toEqual([ON_PROPERTY, PROMPTS_PROPERTY, ...Object.keys(NOTE_PROPERTIES)].sort());
		expect(props[ON_PROPERTY]).toBe(true);
		expect(props[PROMPTS_PROPERTY]).toBeNull();
	});

	it('gives each a value the plugin accepts: the defaults, with AGLC4 headings', () => {
		for (const [prop, def] of Object.entries(NOTE_PROPERTIES)) expect([prop, def.parse(props[prop]) !== undefined]).toEqual([prop, true]);
		expect(noteSettings({ ...DEFAULT_SETTINGS, headingScheme: 'plain', font: 'Arial' }, props)).toEqual({ ...DEFAULT_SETTINGS, headingScheme: 'aglc' });
	});

	it('names the other values each property takes', () => {
		for (const [prop, def] of Object.entries(NOTE_PROPERTIES)) expect(assignmentTemplate()).toMatch(new RegExp(`^${prop}: .* # ${def.values}$`, 'm'));
		expect(assignmentTemplate()).toMatch(/aglc-prompts: # paragraph prompts: irac, ilac/);
	});

	it('starts with the title and a place for the cursor', () => {
		expect(body).toContain('# {{title}}');
		expect(body).toContain('{{cursor}}');
	});
});
