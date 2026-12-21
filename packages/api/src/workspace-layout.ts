/** The workspace's saved layout: where it is kept. */
import type { FormFactor } from './host';

/**
 * Where the pane layout is kept: each kind of device has its own (an iPad's panes do not fit an iPhone, nor a
 * laptop's), and settings, pinned notes, hotkeys and planks stay shared. A device with none yet starts from the
 * desktop's layout. `read` is in the order to try.
 */
export function layoutFiles(configDir: string, formFactor: FormFactor = 'desktop'): { save: string; read: string[] } {
	const desktop = `${configDir}/workspace.json`;
	if (formFactor === 'desktop') return { save: desktop, read: [desktop] };
	const own = `${configDir}/workspace.${formFactor === 'tablet' ? 'ipad' : 'iphone'}.json`;
	return { save: own, read: [own, desktop] };
}
