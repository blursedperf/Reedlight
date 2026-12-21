/** Menus and lists the database offers: to choose a value, a property, a layout. */
import { type App, FuzzySuggestModal } from '@reedlight/api';

/** A list to choose one thing from, typed to narrow it. */
export class ChoiceModal<T> extends FuzzySuggestModal<T> {
	constructor(app: App, placeholder: string, private items: T[], private label: (t: T) => string, private chosen: (t: T) => void) {
		super(app);
		this.setPlaceholder(placeholder);
	}
	getItems(): T[] { return this.items; }
	getItemText(t: T): string { return this.label(t); }
	onChooseItem(t: T): void { this.chosen(t); }
}
