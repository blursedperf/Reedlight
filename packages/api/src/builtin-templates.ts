/**
 * Templates that plugins provide (Plugin.registerTemplate), offered beside the notes in the templates folder: by
 * "New note from template…", "Insert template…", the New note dialog and the "/" menu. AGLC4, for one, provides an
 * assignment template with every property it reads.
 */

/** A template a plugin provides. Its text uses the same {{title}}, {{date}}, {{time}} and {{cursor}} as a template note. */
export interface BuiltinTemplate {
	/** Unique among the plugin's templates; the registry prefixes the plugin's id. */
	id: string;
	/** The name shown in the lists, eg "AGLC4 assignment". */
	name: string;
	/** A line saying what it is for, shown beside it where there is room. */
	description?: string;
	/** The template's text, properties included. */
	content: string;
}

const templates = new Map<string, BuiltinTemplate>();

/** Add a template; the returned function takes it away again. */
export function addBuiltinTemplate(t: BuiltinTemplate): () => void {
	templates.set(t.id, t);
	return () => { if (templates.get(t.id) === t) templates.delete(t.id); };
}

/** The templates plugins provide, by name. */
export function builtinTemplates(): BuiltinTemplate[] {
	return [...templates.values()].sort((a, b) => a.name.localeCompare(b.name));
}
