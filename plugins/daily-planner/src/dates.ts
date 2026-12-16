/**
 * Local calendar date utilities for Daily Planner. Pure functions with no DOM or host dependencies.
 */

export type WeekStart = 'monday' | 'sunday';

const MONTHS_LONG = [
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Local YYYY-MM-DD for `d` (default now). */
export function isoDate(d: Date = new Date()): string {
	return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Local HH:MM (24-hour) for `d` (default now). */
export function nowTime(d: Date = new Date()): string {
	return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Parse a strict YYYY-MM-DD string, returning null for invalid calendar dates (e.g. 2026-02-30). */
export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
	if (!m) return null;
	const year = Number(m[1]);
	const month = Number(m[2]);
	const day = Number(m[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const check = new Date(Date.UTC(year, month - 1, day));
	if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null;
	return { year, month, day };
}

/** Shift an ISO date by `delta` calendar days. */
export function addDays(iso: string, delta: number): string {
	const p = parseIsoDate(iso);
	if (!p) return iso;
	const d = new Date(Date.UTC(p.year, p.month - 1, p.day + delta));
	return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Shift a (year, 1-based month) pair by `delta` months. */
export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
	const total = year * 12 + (month - 1) + delta;
	return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 + 1 };
}

/** Whole calendar days from `fromIso` to `toIso` (positive when `toIso` is later). */
export function daysBetween(fromIso: string, toIso: string): number {
	const a = parseIsoDate(fromIso);
	const b = parseIsoDate(toIso);
	if (!a || !b) return 0;
	const msA = Date.UTC(a.year, a.month - 1, a.day);
	const msB = Date.UTC(b.year, b.month - 1, b.day);
	return Math.round((msB - msA) / 86_400_000);
}

/** Day of week: 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(iso: string): number {
	const p = parseIsoDate(iso);
	if (!p) return 0;
	return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

const TOKEN_RE = /YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D/g;

/** Format an ISO date with tokens (YYYY, YY, MMMM, MMM, MM, M, dddd, ddd, DD, D). */
export function formatDatePattern(iso: string, pattern: string): string {
	const p = parseIsoDate(iso);
	if (!p) return iso;
	const dow = dayOfWeek(iso);
	return pattern.replace(TOKEN_RE, (tok) => {
		switch (tok) {
			case 'YYYY': return String(p.year).padStart(4, '0');
			case 'YY': return String(p.year % 100).padStart(2, '0');
			case 'MMMM': return MONTHS_LONG[p.month - 1];
			case 'MMM': return MONTHS_SHORT[p.month - 1];
			case 'MM': return pad2(p.month);
			case 'M': return String(p.month);
			case 'dddd': return DAYS_LONG[dow];
			case 'ddd': return DAYS_SHORT[dow];
			case 'DD': return pad2(p.day);
			case 'D': return String(p.day);
			default: return tok;
		}
	});
}

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parse a formatted date string back into YYYY-MM-DD using `pattern`.
 * Returns null if the pattern does not match or does not specify a valid calendar date.
 */
export function parseDateFromPattern(value: string, pattern: string): string | null {
	const groups: string[] = [];
	let regexSrc = '^';
	let lastIndex = 0;
	for (const m of pattern.matchAll(TOKEN_RE)) {
		const idx = m.index ?? 0;
		if (idx > lastIndex) regexSrc += escapeRe(pattern.slice(lastIndex, idx));
		const tok = m[0];
		groups.push(tok);
		switch (tok) {
			case 'YYYY': regexSrc += '(\\d{4})'; break;
			case 'YY': regexSrc += '(\\d{2})'; break;
			case 'MMMM': regexSrc += `(${MONTHS_LONG.join('|')})`; break;
			case 'MMM': regexSrc += `(${MONTHS_SHORT.join('|')})`; break;
			case 'MM': regexSrc += '(\\d{2})'; break;
			case 'M': regexSrc += '(\\d{1,2})'; break;
			case 'dddd': regexSrc += `(${DAYS_LONG.join('|')})`; break;
			case 'ddd': regexSrc += `(${DAYS_SHORT.join('|')})`; break;
			case 'DD': regexSrc += '(\\d{2})'; break;
			case 'D': regexSrc += '(\\d{1,2})'; break;
			default: regexSrc += escapeRe(tok); break;
		}
		lastIndex = idx + tok.length;
	}
	if (lastIndex < pattern.length) regexSrc += escapeRe(pattern.slice(lastIndex));
	regexSrc += '$';

	const match = new RegExp(regexSrc, 'i').exec(value);
	if (!match) return null;

	let year: number | null = null;
	let month: number | null = null;
	let day: number | null = null;

	for (let i = 0; i < groups.length; i++) {
		const tok = groups[i];
		const raw = match[i + 1];
		if (!raw) continue;
		if (tok === 'YYYY') {
			const y = Number(raw);
			if (year !== null && year !== y) return null;
			year = y;
		} else if (tok === 'YY') {
			const y = 2000 + Number(raw);
			if (year !== null && year !== y) return null;
			year = y;
		} else if (tok === 'MM' || tok === 'M') {
			const mo = Number(raw);
			if (month !== null && month !== mo) return null;
			month = mo;
		} else if (tok === 'MMMM') {
			const mo = MONTHS_LONG.findIndex((n) => n.toLowerCase() === raw.toLowerCase()) + 1;
			if (mo < 1 || (month !== null && month !== mo)) return null;
			month = mo;
		} else if (tok === 'MMM') {
			const mo = MONTHS_SHORT.findIndex((n) => n.toLowerCase() === raw.toLowerCase()) + 1;
			if (mo < 1 || (month !== null && month !== mo)) return null;
			month = mo;
		} else if (tok === 'DD' || tok === 'D') {
			const dy = Number(raw);
			if (day !== null && day !== dy) return null;
			day = dy;
		}
	}

	if (year === null || month === null || day === null) return null;
	const candidate = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
	return parseIsoDate(candidate) ? candidate : null;
}

/** Normalise a folder setting (no leading/trailing slashes). */
export function cleanFolder(folder: string): string {
	return folder.trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
}

/** Vault path for the daily note on `iso`, e.g. `Daily/2026-12-10.md`. */
export function dailyNotePath(iso: string, folder: string, format: string): string {
	const dir = cleanFolder(folder);
	const fmt = (format.trim() || 'YYYY-MM-DD').replace(/^\/+|\/+$/g, '').replace(/\.md$/i, '');
	const rel = formatDatePattern(iso, fmt);
	return dir ? `${dir}/${rel}.md` : `${rel}.md`;
}

/** Extract the ISO date if `path` matches the configured daily-note folder and date pattern. */
export function dateFromDailyNotePath(path: string, folder: string, format: string): string | null {
	if (!/\.md$/i.test(path)) return null;
	const noExt = path.slice(0, -3);
	const dir = cleanFolder(folder);
	const fmt = (format.trim() || 'YYYY-MM-DD').replace(/^\/+|\/+$/g, '').replace(/\.md$/i, '');
	let rel = noExt;
	if (dir) {
		const prefix = `${dir}/`;
		if (!noExt.startsWith(prefix)) return null;
		rel = noExt.slice(prefix.length);
	} else if (!fmt.includes('/') && rel.includes('/')) {
		return null;
	}
	return parseDateFromPattern(rel, fmt);
}

/** Australian/British long date: "Thursday, 10 December 2026". */
export function formatLongDate(iso: string): string {
	const p = parseIsoDate(iso);
	if (!p) return iso;
	return `${DAYS_LONG[dayOfWeek(iso)]}, ${p.day} ${MONTHS_LONG[p.month - 1]} ${p.year}`;
}

/** Compact date: "10 Dec". */
export function formatShortDate(iso: string): string {
	const p = parseIsoDate(iso);
	if (!p) return iso;
	return `${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

/** Compact date with weekday: "Thu 10 Dec". */
export function formatWeekdayShort(iso: string): string {
	const p = parseIsoDate(iso);
	if (!p) return iso;
	return `${DAYS_SHORT[dayOfWeek(iso)]} ${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

/** Month heading: "December 2026". */
export function formatMonthYear(year: number, month: number, short = false): string {
	return `${(short ? MONTHS_SHORT : MONTHS_LONG)[month - 1] ?? ''} ${year}`;
}

/** Human-friendly relative label compared to `today`. */
export function relativeDayLabel(iso: string, today: string): string {
	const diff = daysBetween(today, iso);
	if (diff === 0) return 'Today';
	if (diff === 1) return 'Tomorrow';
	if (diff === -1) return 'Yesterday';
	if (diff > 1 && diff <= 6) return `In ${diff} days`;
	if (diff < -1 && diff >= -6) return `${Math.abs(diff)} days ago`;
	return formatShortDate(iso);
}

export function weekdayHeaders(weekStart: WeekStart): string[] {
	return weekStart === 'sunday'
		? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
		: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
}

/** The 7 ISO dates of the week containing `iso`. */
export function weekDates(iso: string, weekStart: WeekStart): string[] {
	const dow = dayOfWeek(iso);
	const startOffset = weekStart === 'sunday' ? dow : (dow + 6) % 7;
	const first = addDays(iso, -startOffset);
	return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export interface CalendarCell {
	iso: string;
	day: number;
	inMonth: boolean;
}

/** 42 calendar cells (6 weeks × 7 days) covering `year` and 1-based `month`. */
export function monthGrid(year: number, month: number, weekStart: WeekStart): CalendarCell[] {
	const firstIso = `${String(year).padStart(4, '0')}-${pad2(month)}-01`;
	const dow = dayOfWeek(firstIso);
	const lead = weekStart === 'sunday' ? dow : (dow + 6) % 7;
	const startIso = addDays(firstIso, -lead);
	const cells: CalendarCell[] = [];
	for (let i = 0; i < 42; i++) {
		const iso = addDays(startIso, i);
		const p = parseIsoDate(iso)!;
		cells.push({ iso, day: p.day, inMonth: p.year === year && p.month === month });
	}
	return cells;
}

/** Parse "H:MM" or "HH:MM" into minutes from midnight, or null when out of range. */
export function timeToMinutes(t: string): number | null {
	const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h < 0 || h > 23 || min < 0 || min > 59) return null;
	return h * 60 + min;
}

/** Format minutes from midnight (clamped to 0..1439) as "HH:MM". */
export function minutesToTime(total: number): string {
	const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
	return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}
