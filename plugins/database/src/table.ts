/** A database's notes as a table: how its cells show their values. */

/** "[[Torts/Duty|duty of care]]" → "duty of care"; "[[Caparo]]" → "Caparo"; other text as it is. */
export function linkText(s: string): string {
	const m = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s.trim());
	if (!m) return s;
	return m[2] ?? m[1]!.slice(m[1]!.lastIndexOf('/') + 1);
}
