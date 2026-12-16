import { describe, expect, it } from 'vitest';
import { acceptsTestRequest, fromMainWindow } from '../src/main/senders';

describe('who may ask the main process', () => {
	const contents = { id: 1 };
	const main = { webContents: contents };
	it("takes requests from Reedlight's main window only", () => {
		expect(fromMainWindow(contents, main)).toBe(true);
		expect(fromMainWindow({ id: 2 }, main)).toBe(false);
		expect(fromMainWindow(contents, null)).toBe(false);
		expect(fromMainWindow(undefined, { webContents: undefined })).toBe(false);
	});
	it("takes a test run's requests (its report, which quits Reedlight, and pointer moves) only in a test run, and only from the main window", () => {
		expect(acceptsTestRequest(true, contents, main)).toBe(true);
		expect(acceptsTestRequest(false, contents, main)).toBe(false);
		expect(acceptsTestRequest(true, { id: 2 }, main)).toBe(false);
		expect(acceptsTestRequest(true, contents, null)).toBe(false);
	});
});
