/**
 * The Properties plank in the Jetty: every property the trove's notes use, by its kind; open one for the values it
 * has (with how many notes each), and a value for its notes (with their folders). Enter opens and closes a level
 * as in the Trove plank; → on a property makes a database of it.
 */
import { type App, type JettyPlank, type JettyPlankUI, type OpenWhere, PROPERTY_TYPES, type TFile, formatPropertyDate } from '@ragstone/api';
import { isEmpty, text } from './expr';
import { troveRows, propertyValues } from './rows';

/** Values listed under a property before the rest are left to a database. */
const MAX_VALUES = 60;

export interface PlankState {
	/** Open properties ("p:key") and values ("v:key\u0000value"). */
	expanded: Set<string>;
}

export interface PlankHost {
	app: App;
	/** A database of the notes with `key`, grouped by its values. */
	databaseFor(key: string): Promise<void>;
	open(file: TFile, where: OpenWhere): Promise<void>;
}

export function propertiesPlank(host: PlankHost, state: PlankState): JettyPlank {
	return {
		id: 'properties',
		title: 'Properties',
		icon: 'list-tree',
		render: (el, { ui }) => {
			if (ui) render(host, state, el, ui);
		},
	};
}

/** How a value reads in the plank: dates as people write them, a checkbox as Yes or No, a link as its note's name. */
function valueLabel(v: unknown, type: string): string {
	if (type === 'checkbox' || typeof v === 'boolean') return v === true || v === 'true' ? 'Yes' : 'No';
	const s = text(v);
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatPropertyDate(s);
	const link = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s.trim());
	return link ? link[2] ?? link[1]!.slice(link[1]!.lastIndexOf('/') + 1) : s;
}

function render(host: PlankHost, state: PlankState, el: HTMLElement, ui: JettyPlankUI): void {
	const { app } = host;
	const props = app.metadataCache.getPropertyKeys();
	if (!props.length) {
		ui.empty(el, 'No note has properties yet. Add one with “Add property” under a note’s title.');
		return;
	}
	const rows = troveRows(app);
	const toggle = (id: string) => {
		if (state.expanded.has(id)) state.expanded.delete(id); else state.expanded.add(id);
		void ui.refresh();
	};
	const noteRow = (parent: HTMLElement, path: string, level: number) => {
		const f = app.vault.getFileByPath(path);
		if (!f) return;
		const folder = f.parent && f.parent.path !== '/' ? f.parent.path : '';
		ui.row(parent, f.basename, (where) => host.open(f, where === 'insert' ? 'current' : where), { icon: 'file-text', level, detail: folder || null, label: `Open ${f.path}` });
	};
	for (const kind of PROPERTY_TYPES) {
		const of = props.filter((p) => p.type === kind.type);
		if (!of.length) continue;
		const sec = ui.section(el, kind.name, of.length);
		for (const p of of) {
			const pid = `p:${p.key}`;
			const open = state.expanded.has(pid);
			ui.row(sec, p.key, () => toggle(pid), {
				icon: open ? 'chevron-down' : kind.icon,
				badge: String(p.count),
				cls: 'jetty-folder',
				label: `${p.key}: ${kind.name.toLowerCase()}, in ${p.count} ${p.count === 1 ? 'note' : 'notes'}. Enter shows its values`,
				actions: () => [
					{ title: open ? 'Hide its values' : 'Show its values', icon: open ? 'chevron-up' : 'chevron-down', stay: true, run: () => toggle(pid) },
					{ title: `New database grouped by ${p.key}`, icon: 'table', run: () => host.databaseFor(p.key) },
				],
			});
			if (!open) continue;
			const values = propertyValues(rows, p.key);
			for (const v of values.slice(0, MAX_VALUES)) {
				const vid = `v:${p.key}\u0000${v.label.toLowerCase()}`;
				const vOpen = state.expanded.has(vid);
				ui.row(sec, valueLabel(v.value, p.type), () => toggle(vid), {
					icon: vOpen ? 'chevron-down' : 'chevron-right',
					level: 1,
					badge: String(v.count),
					cls: 'jetty-folder',
					label: `${p.key} is ${valueLabel(v.value, p.type)}: ${v.count} ${v.count === 1 ? 'note' : 'notes'}`,
				});
				if (vOpen) for (const path of [...v.paths].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) noteRow(sec, path, 2);
			}
			// Notes that have the property with nothing in it.
			const empty = rows.filter((r) => Object.prototype.hasOwnProperty.call(r.props, p.key) && isEmpty(r.props[p.key]));
			if (empty.length) {
				const eid = `v:${p.key}\u0000`;
				const eOpen = state.expanded.has(eid);
				ui.row(sec, 'No value', () => toggle(eid), { icon: eOpen ? 'chevron-down' : 'chevron-right', level: 1, badge: String(empty.length), italic: true, cls: 'jetty-folder' });
				if (eOpen) for (const r of empty) noteRow(sec, r.path, 2);
			}
			if (values.length > MAX_VALUES) {
				ui.row(sec, `${values.length - MAX_VALUES} more values: see them all in a database`, () => host.databaseFor(p.key), { icon: 'table', level: 1, italic: true });
			}
		}
	}
}
