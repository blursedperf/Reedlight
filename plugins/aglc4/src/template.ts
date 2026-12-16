/**
 * The AGLC4 assignment template, offered by "New note from template…", "Insert template…", the New note dialog and
 * the "/" menu. It sets every property the plugin reads, at the plugin's defaults, with the other values each takes;
 * a property removed falls back to the settings.
 */
import { DEFAULT_SETTINGS } from './settings';
import { NOTE_PROPERTIES, ON_PROPERTY } from './scope';
import { PROMPTS_PROPERTY } from './prompts/engine';
import { BUILT_IN_SETS } from './prompts/sets';

/** The settings each note property overrides, at their defaults, with AGLC4 headings. */
function propertyLines(): string[] {
	const d = DEFAULT_SETTINGS as unknown as Record<string, unknown>;
	const lines = [`${ON_PROPERTY}: true # AGLC4 checks this note, whatever "Use AGLC4 in" says (false: off)`];
	for (const [prop, def] of Object.entries(NOTE_PROPERTIES)) {
		const value = def.key === 'headingScheme' ? 'aglc' : d[def.key];
		lines.push(`${prop}: ${String(value)} # ${def.values}`);
	}
	const sets = BUILT_IN_SETS.map((s) => s.id).join(', ');
	lines.push(`${PROMPTS_PROPERTY}: # paragraph prompts: ${sets}, or the name of your own set (empty: none)`);
	return lines;
}

export function assignmentTemplate(): string {
	return [
		'---',
		...propertyLines(),
		'---',
		'',
		'# {{title}}',
		'',
		'## Introduction',
		'',
		'{{cursor}}',
		'',
		'## Conclusion',
		'',
	].join('\n');
}
