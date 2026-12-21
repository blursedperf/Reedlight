/** A database's notes as a table: how its cells show their values. */

/** Notes drawn at most in one table; more say how many are left out. */
export const MAX_ROWS = 2000;

/** "[[Torts/Duty|duty of care]]" → "duty of care"; "[[Caparo]]" → "Caparo"; other text as it is. */
export function linkText(s: string): string {
	const m = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s.trim());
	if (!m) return s;
	return m[2] ?? m[1]!.slice(m[1]!.lastIndexOf('/') + 1);
}
