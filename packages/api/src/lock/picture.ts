/** What stands in for a picture that is locked now: a drawing of a lock, carrying the picture's path so it can be put back. */

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120"><rect x="1" y="1" width="238" height="118" rx="6" fill="none" stroke="#888" stroke-opacity=".5" stroke-dasharray="4 4"/><g fill="none" stroke="#888" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="108" y="46" width="24" height="17" rx="3"/><path d="M113 46v-5a7 7 0 0 1 14 0v5"/></g><text x="120" y="86" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#888">Locked picture</text></svg>`;
const START = `data:image/svg+xml,${encodeURIComponent(DRAWING)}#`;
const FILES = 'ragstone://app/vault/';

export function lockedPicture(path: string): string {
	return START + encodeURIComponent(path);
}

/** The trove path an element's `src` shows, locked or not; null when it shows something else. */
export function pathOfSource(src: string): string | null {
	try {
		if (src.startsWith(START)) return decodeURIComponent(src.slice(START.length));
		if (src.startsWith(FILES)) return src.slice(FILES.length).replace(/[?#].*$/, '').split('/').map(decodeURIComponent).join('/');
	} catch { /* not a path */ }
	return null;
}
