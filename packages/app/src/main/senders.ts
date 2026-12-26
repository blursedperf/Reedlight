/**
 * Who may ask the main process for things. Every request comes from a page; only Reedlight's own windows may make them,
 * and the test-run channels answer only in a test run (--smoke, --shots or --bench).
 */

/** The open trove whose window a request came from, or null if it came from anything else. */
export function troveOf<T extends { win: { webContents: unknown } | null }>(sender: unknown, troves: Iterable<T>): T | null {
	for (const t of troves) if (fromMainWindow(sender, t.win)) return t;
	return null;
}

/** Whether a request came from this window. */
export function fromMainWindow(sender: unknown, main: { webContents: unknown } | null | undefined): boolean {
	return !!main && sender != null && sender === main.webContents;
}

/**
 * Whether to take a request only test runs make: the report that ends one (it saves a screenshot of the window, prints
 * the report and quits at once), or a move of the real pointer. Outside a test run they are ignored, so nothing in the
 * page can use them to quit Reedlight without saving, save a picture of the notes, or move the pointer.
 */
export function acceptsTestRequest(testRun: boolean, sender: unknown, main: { webContents: unknown } | null | undefined): boolean {
	return testRun && fromMainWindow(sender, main);
}
