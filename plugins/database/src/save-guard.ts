/** Telling a database's own saves from changes made elsewhere, so reading its file back does not undo an edit. */

/** What `SaveGuard.beforeRead` noted, for `isOwn` once the file is read. */
export interface BeforeRead {
	savingBefore: boolean;
	savesBefore: number;
}

/** The saves of one database view: the text of each recent one, and how many are on their way. */
export class SaveGuard {
	/** The YAML this view last wrote, so its own save is not read back as a change. */
	private written: string | null = null;
	/**
	 * Saves of this view not finished yet, and the text of each recent one. The file read while a save is on its
	 * way may still hold an earlier save of ours: that is not an edit from elsewhere, and reading it back would
	 * undo the change just made (a filter added straight after grouping).
	 */
	private saving = 0;
	private saves = 0;
	private recentlyWritten: string[] = [];

	/** The saves under way before the file is read. */
	beforeRead(): BeforeRead {
		const savingBefore = this.saving > 0;
		const savesBefore = this.saves;
		return { savingBefore, savesBefore };
	}

	/** Whether the text read is this view's own save, not a change from elsewhere. */
	isOwn(data: string, { savingBefore, savesBefore }: BeforeRead): boolean {
		// One of our own saves, read while another was on its way (or overtaken by one since): not a change.
		const stale = (savingBefore || this.saving > 0 || this.saves !== savesBefore) && this.recentlyWritten.includes(data);
		return data === this.written || stale;
	}

	/** Remember the text about to be saved. */
	remember(yaml: string): void {
		this.written = yaml;
		this.recentlyWritten = [...this.recentlyWritten.slice(-9), yaml];
	}

	/** Save, counted as on its way until it is done; a failed save goes to `failed`. */
	async save(write: () => Promise<void>, failed: (e: unknown) => void): Promise<void> {
		this.saving++;
		this.saves++;
		try { await write(); } catch (e) { failed(e); } finally { this.saving--; }
	}
}
