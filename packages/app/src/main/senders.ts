/**
 * Who may ask the main process for things. Every request comes from a page; only Reedlight's own window may make them,
 * and the test-run channels answer only in a test run (--smoke, --shots or --bench).
 */

/** Whether a request came from Reedlight's main window. */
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
