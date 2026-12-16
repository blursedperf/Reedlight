/**
 * The expressions a database's filters and formulas are written in: the same shape as Obsidian's Bases, so a
 * `.base` file reads the same in either app. Parsed by hand and evaluated over a note's values: no code is ever
 * generated or run from the text.
 *
 *   status == "done"                 note.due < today()          file.inFolder("Torts")
 *   topics.contains("duty")          !file.hasTag("draft")       year >= 1990 && court == "HCA"
 */

/** What an expression sees of one note. */
export interface Row {
	path: string;
	name: string;
	/** The folder's path, "" at the top of the trove. */
	folder: string;
	ext: string;
	mtime: number;
	ctime: number;
	size: number;
	/** Tags in the text and the properties, without "#". */
	tags: string[];
	/** Link targets as written. */
	links: string[];
	props: Record<string, unknown>;
}

export class ExprError extends Error {
	constructor(message: string, readonly at: number) { super(message); }
}

type Node =
	| { k: 'lit'; v: unknown }
	| { k: 'id'; name: string; at: number }
	| { k: 'list'; items: Node[] }
	| { k: 'member'; obj: Node; name: string; at: number }
	| { k: 'index'; obj: Node; index: Node }
	| { k: 'call'; fn: Node; args: Node[]; at: number }
	| { k: 'un'; op: '!' | '-'; arg: Node }
	| { k: 'bin'; op: string; a: Node; b: Node; at: number };

interface Tok { t: 'num' | 'str' | 'id' | 'op' | 'end'; v: string; at: number }

const OPS = ['==', '!=', '>=', '<=', '&&', '||', '>', '<', '!', '+', '-', '*', '/', '%', '(', ')', '[', ']', '.', ','];

function tokens(src: string): Tok[] {
	const out: Tok[] = [];
	let i = 0;
	while (i < src.length) {
		const c = src[i]!;
		if (/\s/.test(c)) { i++; continue; }
		if (/[0-9]/.test(c)) {
			const m = /^\d+(?:\.\d+)?/.exec(src.slice(i))!;
			out.push({ t: 'num', v: m[0], at: i });
			i += m[0].length;
			continue;
		}
		if (c === '"' || c === "'") {
			let j = i + 1;
			let s = '';
			while (j < src.length && src[j] !== c) {
				if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; } else s += src[j++];
			}
			if (j >= src.length) throw new ExprError('A quote is not closed', i);
			out.push({ t: 'str', v: s, at: i });
			i = j + 1;
			continue;
		}
		if (/[\p{L}_$]/u.test(c)) {
			// A name with other characters ("due-date", "hearing date") is written note["due-date"].
			const name = /^[\p{L}\p{N}_$]*/u.exec(src.slice(i))![0];
			out.push({ t: 'id', v: name, at: i });
			i += name.length;
			continue;
		}
		const op = OPS.find((o) => src.startsWith(o, i));
		if (!op) throw new ExprError(`"${c}" is not understood`, i);
		out.push({ t: 'op', v: op, at: i });
		i += op.length;
	}
	out.push({ t: 'end', v: '', at: src.length });
	return out;
}

/** Parse an expression; throws ExprError, with where it went wrong, for text it cannot read. */
export function parse(src: string): Node {
	const ts = tokens(src);
	let p = 0;
	const peek = () => ts[p]!;
	const isOp = (v: string) => peek().t === 'op' && peek().v === v;
	const expect = (v: string) => {
		if (!isOp(v)) throw new ExprError(`Expected "${v}"`, peek().at);
		p++;
	};
	const binary = (next: () => Node, ops: string[]): (() => Node) => () => {
		let a = next();
		while (peek().t === 'op' && ops.includes(peek().v)) {
			const { v: op, at } = ts[p++]!;
			a = { k: 'bin', op, a, b: next(), at };
		}
		return a;
	};
	const args = (close: string): Node[] => {
		const out: Node[] = [];
		if (isOp(close)) { p++; return out; }
		for (;;) {
			out.push(or());
			if (isOp(',')) { p++; continue; }
			expect(close);
			return out;
		}
	};
	const primary = (): Node => {
		const tok = ts[p++]!;
		if (tok.t === 'num') return { k: 'lit', v: Number(tok.v) };
		if (tok.t === 'str') return { k: 'lit', v: tok.v };
		if (tok.t === 'id') {
			if (tok.v === 'true' || tok.v === 'false') return { k: 'lit', v: tok.v === 'true' };
			if (tok.v === 'null') return { k: 'lit', v: null };
			return { k: 'id', name: tok.v, at: tok.at };
		}
		if (tok.t === 'op' && tok.v === '(') { const e = or(); expect(')'); return e; }
		if (tok.t === 'op' && tok.v === '[') return { k: 'list', items: args(']') };
		throw new ExprError(tok.t === 'end' ? 'The expression ends too soon' : `"${tok.v}" is not expected here`, tok.at);
	};
	const postfix = (): Node => {
		let n = primary();
		for (;;) {
			if (isOp('.')) {
				p++;
				const tok = ts[p++]!;
				if (tok.t !== 'id') throw new ExprError('Expected a name after "."', tok.at);
				n = { k: 'member', obj: n, name: tok.v, at: tok.at };
			} else if (isOp('[')) {
				p++;
				n = { k: 'index', obj: n, index: or() };
				expect(']');
			} else if (isOp('(')) {
				const at = peek().at;
				p++;
				n = { k: 'call', fn: n, args: args(')'), at };
			} else return n;
		}
	};
	const unary = (): Node => {
		if (isOp('!') || isOp('-')) { const op = ts[p++]!.v as '!' | '-'; return { k: 'un', op, arg: unary() }; }
		return postfix();
	};
	const mul = binary(unary, ['*', '/', '%']);
	const add = binary(mul, ['+', '-']);
	const cmp = binary(add, ['==', '!=', '>', '<', '>=', '<=']);
	const and = binary(cmp, ['&&']);
	const or = binary(and, ['||']);
	const tree = or();
	if (peek().t !== 'end') throw new ExprError(`"${peek().v}" is not expected here`, peek().at);
	return tree;
}

// -------------------------------------------------------------------------------------------------
// Values

const DAY = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/;

/** A date value: a Date, or text that starts with an ISO date. */
export function asDate(v: unknown): Date | null {
	if (v instanceof Date) return v;
	if (typeof v === 'string' && ISO_DATE.test(v)) {
		const d = new Date(v.length === 10 ? `${v}T00:00:00` : v);
		return Number.isNaN(d.getTime()) ? null : d;
	}
	return null;
}

function today(): Date {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d;
}

/** "1 week", "3d", "2 months" as a step to add to a date, or null. */
function duration(s: string): { months: number; ms: number } | null {
	const m = /^\s*(-?\d+)\s*([a-zA-Z]+)\s*$/.exec(s);
	if (!m) return null;
	const n = Number(m[1]);
	const u = m[2]!;
	const unit = u === 'M' ? 'month' : u.toLowerCase();
	if (/^(y|yr|yrs|year|years)$/.test(unit)) return { months: 12 * n, ms: 0 };
	if (/^(month|months|mo)$/.test(unit)) return { months: n, ms: 0 };
	if (/^(w|wk|wks|week|weeks)$/.test(unit)) return { months: 0, ms: 7 * DAY * n };
	if (/^(d|day|days)$/.test(unit)) return { months: 0, ms: DAY * n };
	if (/^(h|hr|hrs|hour|hours)$/.test(unit)) return { months: 0, ms: 3_600_000 * n };
	if (/^(m|min|mins|minute|minutes)$/.test(unit)) return { months: 0, ms: 60_000 * n };
	if (/^(s|sec|secs|second|seconds)$/.test(unit)) return { months: 0, ms: 1000 * n };
	return null;
}

function shift(d: Date, step: { months: number; ms: number }, sign: 1 | -1): Date {
	const out = new Date(d.getTime() + sign * step.ms);
	if (step.months) out.setMonth(out.getMonth() + sign * step.months);
	return out;
}

/** Empty: nothing, "", or an empty list. */
export function isEmpty(v: unknown): boolean {
	return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

/** The value as text, as a cell or a group heading shows it. */
export function text(v: unknown): string {
	if (v === null || v === undefined) return '';
	if (v instanceof Date) return v.toISOString().slice(0, 10);
	if (Array.isArray(v)) return v.map(text).join(', ');
	if (typeof v === 'object') return JSON.stringify(v);
	return String(v);
}

function truthy(v: unknown): boolean {
	return !isEmpty(v) && v !== false && v !== 0;
}

/** Order two values: numbers as numbers, dates as dates, text naturally ("Week 2" before "Week 10"). */
export function compare(a: unknown, b: unknown): number {
	if (typeof a === 'number' && typeof b === 'number') return a - b;
	if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
	const da = asDate(a);
	const db = asDate(b);
	if (da && db) return da.getTime() - db.getTime();
	if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '' && !Number.isNaN(Number(b))) return a - Number(b);
	if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '' && !Number.isNaN(Number(a))) return Number(a) - b;
	return text(a).localeCompare(text(b), undefined, { numeric: true, sensitivity: 'base' });
}

function equal(a: unknown, b: unknown): boolean {
	if (isEmpty(a) || isEmpty(b)) return isEmpty(a) && isEmpty(b);
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		return a.every((x, i) => equal(x, b[i]));
	}
	if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase();
	return compare(a, b) === 0;
}

function contains(hay: unknown, needle: unknown): boolean {
	if (Array.isArray(hay)) return hay.some((x) => equal(x, needle) || (typeof x === 'string' && typeof needle === 'string' && linkName(x) === needle.toLowerCase()));
	return text(hay).toLowerCase().includes(text(needle).toLowerCase());
}

/** "[[Torts/Duty|duty]]" → "duty" (the note's name, lower case); other text as it is, lower case. */
function linkName(s: string): string {
	const m = /^\[\[([^\]|#]+)/.exec(s.trim());
	const target = m ? m[1]! : s;
	return target.slice(target.lastIndexOf('/') + 1).replace(/\.md$/, '').trim().toLowerCase();
}

/** A function bound to the value it was called on: `topics.contains("x")`. */
interface Method { method: (args: unknown[]) => unknown; name: string }
const isMethod = (v: unknown): v is Method => typeof v === 'object' && v !== null && 'method' in v;
const method = (name: string, fn: (args: unknown[]) => unknown): Method => ({ name, method: fn });

/** A file as an expression sees it: `file.name`, `file.inFolder("x")`. */
function fileObject(row: Row): Record<string, unknown> {
	const folder = row.folder;
	return {
		name: row.name,
		basename: row.name,
		path: row.path,
		folder,
		ext: row.ext,
		mtime: new Date(row.mtime),
		ctime: new Date(row.ctime),
		size: row.size,
		tags: row.tags,
		links: row.links,
		properties: row.props,
		inFolder: method('inFolder', ([f]) => {
			const want = text(f).replace(/^\/+|\/+$/g, '').toLowerCase();
			const have = folder.toLowerCase();
			return want === '' || have === want || have.startsWith(`${want}/`);
		}),
		hasTag: method('hasTag', (tags) => tags.some((t) => {
			const want = text(t).replace(/^#/, '').toLowerCase();
			return row.tags.some((h) => { const x = h.toLowerCase(); return x === want || x.startsWith(`${want}/`); });
		})),
		hasProperty: method('hasProperty', ([k]) => Object.prototype.hasOwnProperty.call(row.props, text(k))),
		hasLink: method('hasLink', ([n]) => row.links.some((l) => linkName(l) === linkName(text(n)))),
	};
}

/** The methods every value has. */
function valueMember(v: unknown, name: string): unknown {
	switch (name) {
		case 'length': return Array.isArray(v) ? v.length : text(v).length;
		case 'contains': return method(name, ([x]) => contains(v, x));
		case 'containsAny': return method(name, (xs) => xs.some((x) => contains(v, x)));
		case 'containsAll': return method(name, (xs) => xs.every((x) => contains(v, x)));
		case 'startsWith': return method(name, ([x]) => text(v).toLowerCase().startsWith(text(x).toLowerCase()));
		case 'endsWith': return method(name, ([x]) => text(v).toLowerCase().endsWith(text(x).toLowerCase()));
		case 'isEmpty': return method(name, () => isEmpty(v));
		case 'lower': return method(name, () => text(v).toLowerCase());
		case 'upper': return method(name, () => text(v).toUpperCase());
		case 'trim': return method(name, () => text(v).trim());
		case 'toString': return method(name, () => text(v));
		case 'round': return method(name, ([d]) => { const f = 10 ** (Number(d) || 0); return Math.round(Number(v) * f) / f; });
		case 'toFixed': return method(name, ([d]) => Number(v).toFixed(Number(d) || 0));
		case 'year': return asDate(v)?.getFullYear() ?? null;
		case 'month': { const d = asDate(v); return d ? d.getMonth() + 1 : null; }
		case 'day': return asDate(v)?.getDate() ?? null;
		case 'date': return method(name, () => { const d = asDate(v); if (!d) return null; const x = new Date(d); x.setHours(0, 0, 0, 0); return x; });
		default: return undefined;
	}
}

const GLOBALS: Record<string, (args: unknown[]) => unknown> = {
	today: () => today(),
	now: () => new Date(),
	date: ([s]) => asDate(s),
	if: ([c, a, b]) => (truthy(c) ? a : b ?? null),
	list: (xs) => (xs.length === 1 && Array.isArray(xs[0]) ? xs[0] : xs),
	number: ([x]) => { const n = Number(x); return Number.isFinite(n) ? n : null; },
	max: (xs) => Math.max(...xs.map(Number)),
	min: (xs) => Math.min(...xs.map(Number)),
};

/** What `formula.x` reads, worked out once per note (a formula may use another, but not itself). */
export type Formulas = Record<string, string>;

/** Evaluate `node` for `row`. Names a note does not have are empty, not errors. */
export function evaluate(node: Node, row: Row, formulas: Formulas = {}, seen: Set<string> = new Set()): unknown {
	const ev = (n: Node): unknown => evaluate(n, row, formulas, seen);
	switch (node.k) {
		case 'lit': return node.v;
		case 'list': return node.items.map(ev);
		case 'id': {
			if (node.name === 'file') return fileObject(row);
			if (node.name === 'note') return row.props;
			if (node.name === 'formula') return { __formula: true };
			if (node.name in GLOBALS) return method(node.name, GLOBALS[node.name]!);
			return row.props[node.name] ?? null;
		}
		case 'member': {
			const obj = ev(node.obj);
			if (obj && typeof obj === 'object' && '__formula' in obj) return formulaValue(node.name, row, formulas, seen, node.at);
			if (obj && typeof obj === 'object' && !Array.isArray(obj) && !(obj instanceof Date)) {
				const o = obj as Record<string, unknown>;
				if (Object.prototype.hasOwnProperty.call(o, node.name)) return o[node.name] ?? null;
				if (node.obj.k === 'id' && (node.obj.name === 'note' || node.obj.name === 'file')) return null;
			}
			const m = valueMember(obj, node.name);
			if (m === undefined) throw new ExprError(`"${node.name}" is not something a value has`, node.at);
			return m;
		}
		case 'index': {
			const obj = ev(node.obj);
			const key = ev(node.index);
			if (obj && typeof obj === 'object' && '__formula' in obj) return formulaValue(text(key), row, formulas, seen, 0);
			if (Array.isArray(obj)) return obj[Number(key)] ?? null;
			if (obj && typeof obj === 'object') return (obj as Record<string, unknown>)[text(key)] ?? null;
			return null;
		}
		case 'call': {
			const fn = ev(node.fn);
			if (!isMethod(fn)) throw new ExprError('This is not a function', node.at);
			return fn.method(node.args.map(ev));
		}
		case 'un': {
			const v = ev(node.arg);
			return node.op === '!' ? !truthy(v) : -Number(v);
		}
		case 'bin': {
			if (node.op === '&&') return truthy(ev(node.a)) && truthy(ev(node.b));
			if (node.op === '||') return truthy(ev(node.a)) || truthy(ev(node.b));
			const a = ev(node.a);
			const b = ev(node.b);
			switch (node.op) {
				case '==': return equal(a, b);
				case '!=': return !equal(a, b);
				case '>': return !isEmpty(a) && !isEmpty(b) && compare(a, b) > 0;
				case '<': return !isEmpty(a) && !isEmpty(b) && compare(a, b) < 0;
				case '>=': return !isEmpty(a) && !isEmpty(b) && compare(a, b) >= 0;
				case '<=': return !isEmpty(a) && !isEmpty(b) && compare(a, b) <= 0;
				case '+': case '-': {
					// Sums with a value a note lacks have no value, rather than counting it as 0.
					if (isEmpty(a) || isEmpty(b)) return node.op === '+' && (typeof a === 'string' || typeof b === 'string') ? text(a) + text(b) : null;
					const d = asDate(a);
					const step = typeof b === 'string' ? duration(b) : null;
					if (d && step) return shift(d, step, node.op === '+' ? 1 : -1);
					const d2 = asDate(b);
					if (d && d2 && node.op === '-') return d.getTime() - d2.getTime();
					if (node.op === '+' && (typeof a === 'string' || typeof b === 'string')) return text(a) + text(b);
					return node.op === '+' ? Number(a) + Number(b) : Number(a) - Number(b);
				}
				case '*': return isEmpty(a) || isEmpty(b) ? null : Number(a) * Number(b);
				case '/': return isEmpty(a) || isEmpty(b) ? null : Number(a) / Number(b);
				case '%': return isEmpty(a) || isEmpty(b) ? null : Number(a) % Number(b);
			}
			throw new ExprError(`"${node.op}" is not understood`, node.at);
		}
	}
}

function formulaValue(name: string, row: Row, formulas: Formulas, seen: Set<string>, at: number): unknown {
	// Only the file's own formulas: never something every object has ("constructor", "__proto__").
	const raw: unknown = Object.prototype.hasOwnProperty.call(formulas, name) ? formulas[name] : undefined;
	const src = typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : undefined;
	if (src === undefined) throw new ExprError(`There is no formula called "${name}"`, at);
	if (seen.has(name)) throw new ExprError(`The formula "${name}" uses itself`, at);
	const inner = new Set(seen).add(name);
	return evaluate(compiled(src), row, formulas, inner);
}

const cache = new Map<string, Node>();
/** Parse once per expression text (the same filters run over every note). */
export function compiled(src: string): Node {
	let n = cache.get(src);
	if (!n) {
		n = parse(src);
		if (cache.size > 500) cache.clear();
		cache.set(src, n);
	}
	return n;
}

/** Whether `src` holds for `row`. */
export function test(src: string, row: Row, formulas?: Formulas): boolean {
	return truthy(evaluate(compiled(src), row, formulas));
}
