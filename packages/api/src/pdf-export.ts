/**
 * Notes a plugin exports to PDF itself (Plugin.registerPdfExport): Reedlight's own "Export to PDF" leaves its menu
 * items out for them, so a menu has one PDF export, the plugin's (AGLC4's, say, with its footnotes).
 */
import type { TFile } from './files';

/** Whether the plugin exports `file` to PDF itself. */
export type PdfExportClaim = (file: TFile) => boolean;

const claims = new Set<PdfExportClaim>();

/** Add a claim; the returned function takes it away again. */
export function addPdfExportClaim(claim: PdfExportClaim): () => void {
	claims.add(claim);
	return () => { claims.delete(claim); };
}

/** Whether a plugin exports `file` to PDF itself (a claim that fails counts as no). */
export function pdfExportClaimed(file: TFile): boolean {
	for (const c of claims) {
		try { if (c(file)) return true; } catch (e) { console.error('A PDF export claim failed', e); }
	}
	return false;
}
