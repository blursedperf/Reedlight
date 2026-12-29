/** Finding things in the XML of a .docx file. Reading it, with its limits, is the app's (parseWordXml). */
import { type XmlElement as XmlNode, parseWordXml } from '@reedlight/api';

export { type XmlNode, parseWordXml as parseXml };

export function localName(tag: string): string {
	const i = tag.indexOf(':');
	return i >= 0 ? tag.slice(i + 1) : tag;
}

export function childNodes(node: XmlNode, name?: string): XmlNode[] {
	const out: XmlNode[] = [];
	for (const c of node.children) {
		if (typeof c === 'string') continue;
		if (!name || localName(c.name) === name) out.push(c);
	}
	return out;
}

export function firstChild(node: XmlNode, name: string): XmlNode | null {
	return childNodes(node, name)[0] ?? null;
}

export function textContent(node: XmlNode): string {
	let out = '';
	for (const c of node.children) {
		out += typeof c === 'string' ? c : textContent(c);
	}
	return out;
}
