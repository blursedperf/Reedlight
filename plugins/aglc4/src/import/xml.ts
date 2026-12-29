/** Finding things in the XML of a .docx file. Reading it, with its limits, is the app's (parseWordXml). */
import { type XmlElement, type XmlNode, parseWordXml } from '@reedlight/api';

export { type XmlElement, type XmlNode, parseWordXml as parseXml };

export function isElement(n: XmlNode | undefined): n is XmlElement {
	return typeof n === 'object' && n !== null;
}

/** Direct children with the given name. */
export function kids(el: XmlElement | undefined, name?: string): XmlElement[] {
	if (!el) return [];
	return el.children.filter((c): c is XmlElement => isElement(c) && (name === undefined || c.name === name));
}

export function kid(el: XmlElement | undefined, name: string): XmlElement | undefined {
	return el?.children.find((c): c is XmlElement => isElement(c) && c.name === name);
}

/** First descendant with the given name, depth first. */
export function find(el: XmlElement | undefined, name: string): XmlElement | undefined {
	if (!el) return undefined;
	for (const c of el.children) {
		if (!isElement(c)) continue;
		if (c.name === name) return c;
		const f = find(c, name);
		if (f) return f;
	}
	return undefined;
}

export function findAll(el: XmlElement | undefined, name: string, out: XmlElement[] = []): XmlElement[] {
	if (!el) return out;
	for (const c of el.children) {
		if (!isElement(c)) continue;
		if (c.name === name) out.push(c);
		findAll(c, name, out);
	}
	return out;
}

export function textOf(el: XmlElement): string {
	return el.children.map((c) => (isElement(c) ? textOf(c) : c)).join('');
}
