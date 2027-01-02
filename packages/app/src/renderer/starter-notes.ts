/**
 * Starter notes and initial workspace layouts for new troves.
 *
 * Generic troves open at `Welcome.md`.
 * Legal (AGLC4) and Legal (Bluebook) troves also include a jurisdiction-appropriate example
 * contract law assignment and open with the assignment alongside its live Word (.docx) page preview.
 *
 * Kept free of Electron and DOM so main, iOS host and unit tests share one source of truth.
 */
import type { TroveLayout } from './jetty/planks-model';
import { WELCOME_NOTE_NAME, welcomeLayoutFile, welcomeNote } from './welcome-note';

/** Filename of the example contract law assignment created in Legal (AGLC4) and Legal (Bluebook) troves. */
export const CONTRACT_ASSIGNMENT_NAME = 'Contract Law Assignment.md';

/** View types registered by the built-in AGLC4 and Bluebook citation plugins for live Word page preview. */
export const AGLC4_PREVIEW_VIEW = 'aglc4-page-preview';
export const BLUEBOOK_PREVIEW_VIEW = 'bluebook-page-preview';

export interface StarterNote {
	name: string;
	content: string;
}

/** Australian contract law assignment formatted for AGLC4 Citations and live A4 Word preview. */
export function aglc4ContractAssignment(today: string): string {
	return [
		'---',
		'tags:',
		'  - contract-law',
		'  - assignment',
		'subject: Contract Law',
		'jurisdiction: Australia',
		'aglc: true',
		'aglc-headings: aglc',
		'aglc-bibliography: true',
		'aglc-prompts: irac',
		`started: ${today}`,
		'---',
		'# Contract Law Assignment: Formation, Estoppel and Remedies',
		'',
		'%%',
		'EXAMPLE AUSTRALIAN CONTRACT LAW ASSIGNMENT (AGLC4). (This comment is hidden in Reading view and never exported.)',
		'',
		'- The Word (.docx) page preview pane beside this note updates live as you type, showing A4 pagination and footnotes.',
		'- Press ⌥⌘F (Super+Alt+F on Linux, Win+Alt+F on Windows) to insert an AGLC4 footnote from the Cite plank.',
		'- Right-click this note or open the Jetty (⌘J) and run "Export to Word with AGLC4 footnotes" to export a formatted .docx with an automatic bibliography.',
		'- Welcome.md is also in your Trove plank whenever you want the general Ragstone guide.',
		'%%',
		'',
		'## Introduction',
		'',
		'This memorandum advises Harbour Roasters Pty Ltd (\'Harbour\') on its rights against Bayside Packaging Pty Ltd (\'Bayside\') following Bayside\'s withdrawal from a long-term compostable packaging supply arrangement. After two months of negotiations, Bayside emailed a signed schedule of fixed quarterly prices and minimum delivery volumes, inviting Harbour to confirm by email. Harbour replied accepting the terms and, at Bayside\'s urging, cancelled its existing supplier contract and paid a non-refundable deposit for custom printing plates. Three weeks later, Bayside repudiated the arrangement, asserting that no formal deed had been executed.',
		'',
		'Harbour has strong grounds to establish an enforceable commercial contract formed upon receipt of its email acceptance. Even if formal execution were held to be a condition precedent to contract formation, Bayside\'s conduct gives rise to an equitable promissory estoppel and a concurrent statutory claim for misleading or deceptive conduct. On either contractual breach or equitable reliance, Harbour may recover substantial compensation.',
		'',
		'## Contract Formation and Electronic Acceptance',
		'',
		'### Issue',
		'',
		'The threshold issue is whether Bayside\'s signed price schedule and Harbour\'s confirmatory email created a binding contract supported by intention and consideration, notwithstanding the absence of a formal deed.',
		'',
		'### Rule',
		'',
		'A binding contract requires a clear offer capable of acceptance, unequivocal acceptance communicated to the offeror, intention to create legal relations and valuable consideration. An offer manifests willingness to be bound on definite terms without further negotiation.[^1] Where acceptance is sent by an instantaneous electronic method, the general rule is that the contract is formed when and where the acceptance is received by the offeror, subject to the parties\' intentions and sound business practice.[^2] Under Commonwealth electronic transactions legislation, an electronic communication is taken to be received when it becomes capable of being retrieved by the addressee at the designated electronic address.[^3]',
		'',
		'Intention to create legal relations is assessed objectively by reference to the subject matter, the parties\' relationship and the surrounding commercial context, rather than rigid presumptions.[^4] Consideration requires a quid pro quo between the promise and the stipulated act or counter-promise.[^5]',
		'',
		'### Application',
		'',
		'Bayside\'s signed schedule specified product specifications, quarterly volumes, pricing and delivery windows, leaving no essential term unresolved. It therefore constituted a definite offer rather than an invitation to treat. Harbour\'s email reply mirrored those terms without qualification and was received at Bayside\'s designated commercial email address, satisfying the statutory receipt rule. Both parties operated arms-length commercial enterprises negotiating an ongoing supply agreement, objectively confirming an intention to be legally bound. Harbour\'s reciprocal promise to purchase minimum quarterly volumes supplied clear consideration for Bayside\'s promise to supply.',
		'',
		'### Conclusion',
		'',
		'A binding contract was formed upon Bayside\'s receipt of Harbour\'s confirmatory email.',
		'',
		'## Promissory Estoppel and Statutory Misleading Conduct',
		'',
		'### Issue',
		'',
		'If a court were to find that the parties intended to be bound only upon execution of a formal deed, the secondary issue is whether Bayside is estopped from resiling from its assurance that supply would proceed, or liable under statute.',
		'',
		'### Rule',
		'',
		'In *Waltons Stores (Interstate) Ltd v Maher*, the High Court recognised that promissory estoppel may operate as an independent source of equitable obligation where one party induces another to assume that a legal relationship exists or will be created, the second party acts in reliance on that assumption, and it would be unconscionable for the inducing party to depart from it.[^6] Brennan J emphasised that the object of the equity is not merely to compel performance, but to prevent the detriment that would follow unconscionable departure:',
		'',
		'> The element which both attracts the jurisdiction of a court of equity and shapes the remedy to be given is unconscionable conduct on the part of the person who is bound by the equity, and the remedy required to satisfy an equity varies according to the circumstances of the case.[^7]',
		'',
		'Equity intervenes where the inducing party\'s silence or active encouragement creates an expectation that formal execution is a mere formality.[^8] Independently of equity, s 18(1) of the *Australian Consumer Law* prohibits a person, in trade or commerce, from engaging in conduct that is misleading or deceptive or is likely to mislead or deceive.[^9]',
		'',
		'### Application',
		'',
		'Bayside actively urged Harbour to terminate its incumbent supplier and commission custom printing plates while knowing Harbour assumed the supply schedule was settled. Harbour\'s cancellation fee and non-refundable plate deposit represent substantial detrimental reliance directly induced by Bayside. Leaving Harbour exposed to an abrupt withdrawal would be unconscionable, entitling Harbour at minimum to equitable compensation for its reliance loss, alongside statutory damages under the *Australian Consumer Law*.',
		'',
		'### Conclusion',
		'',
		'Even absent a concluded contract, Harbour has strong alternative claims in promissory estoppel and under s 18 of the *Australian Consumer Law*.',
		'',
		'## Construction, Breach and Remedies',
		'',
		'### Construction and Repudiation',
		'',
		'Commercial contracts are construed objectively by asking what a reasonable businessperson would have understood the terms to mean, having regard to the language used, the surrounding circumstances known to the parties and the commercial purpose of the transaction.[^10] Evidence of surrounding circumstances is admissible to assist in construing ambiguous language or identifying the genesis and commercial aim of the agreement.[^11] Any term sought to be implied in fact must satisfy the five-stage test of reasonableness, business efficacy, obviousness, clarity and consistency with express terms.[^12]',
		'',
		'Bayside\'s unqualified refusal to supply under the schedule evinces an intention no longer to be bound by the contract, amounting to repudiation and a sufficiently serious breach to justify termination.[^13]',
		'',
		'### Damages',
		'',
		'The guiding principle of contractual damages is that where a party sustains loss by reason of breach, it is, so far as money can do it, to be placed in the same situation with respect to damages as if the contract had been performed.[^14] Harbour may therefore claim the additional cost of procuring substitute compostable packaging over the contract term, together with wasted expenditure incurred on custom plates, subject to ordinary mitigation principles.[^15]',
		'',
		'## Conclusion',
		'',
		'Harbour should serve a formal notice accepting Bayside\'s repudiation, reserve its accrued rights and demand compensation for its expectation loss and wasted reliance expenditure. If Bayside disputes contract formation, Harbour can plead promissory estoppel and s 18 of the *Australian Consumer Law* in the alternative.',
		'',
		'[^1]: *Carlill v Carbolic Smoke Ball Co* [1893] 1 QB 256, 262 (Lindley LJ) (\'*Carlill*\').',
		'[^2]: *Brinkibon Ltd v Stahag Stahl und Stahlwarenhandelsgesellschaft mbH* [1983] 2 AC 34, 42 (Lord Wilberforce) (\'*Brinkibon*\').',
		'[^3]: *Electronic Transactions Act 1999* (Cth) s 14A(1).',
		'[^4]: *Ermogenous v Greek Orthodox Community of SA Inc* (2002) 209 CLR 95, 105–6 [24]–[26] (Gaudron, McHugh, Hayne and Callinan JJ) (\'*Ermogenous*\').',
		'[^5]: *Australian Woollen Mills Pty Ltd v Commonwealth* (1954) 92 CLR 424, 456–7 (Dixon CJ, Williams, Webb, Fullagar and Kitto JJ).',
		'[^6]: *Waltons Stores (Interstate) Ltd v Maher* (1988) 164 CLR 387, 428–9 (Brennan J) (\'*Waltons Stores*\').',
		'[^7]: Ibid 423 (Brennan J).',
		'[^8]: *Waltons Stores* (n 6) 406 (Mason CJ and Wilson J).',
		'[^9]: *Competition and Consumer Act 2010* (Cth) sch 2 s 18(1) (\'*Australian Consumer Law*\').',
		'[^10]: *Electricity Generation Corporation v Woodside Energy Ltd* (2014) 251 CLR 640, 656–7 [35] (French CJ, Hayne, Crennan and Kiefel JJ) (\'*Woodside*\').',
		'[^11]: *Codelfa Construction Pty Ltd v State Rail Authority of New South Wales* (1982) 149 CLR 337, 352 (Mason J) (\'*Codelfa*\').',
		'[^12]: *BP Refinery (Westernport) Pty Ltd v Shire of Hastings* (1977) 180 CLR 266, 283 (Lord Simon).',
		'[^13]: *Koompahtoo Local Aboriginal Land Council v Sanpine Pty Ltd* (2007) 233 CLR 115, 138 [49] (Gleeson CJ, Gummow, Heydon and Crennan JJ) (\'*Koompahtoo*\').',
		'[^14]: *Tabcorp Holdings Ltd v Bowen Investments Pty Ltd* (2009) 236 CLR 272, 286 [13] (French CJ, Gummow, Heydon, Crennan and Kiefel JJ), citing *Robinson v Harman* (1848) 154 ER 363, 365 (Parke B).',
		'[^15]: See J W Carter, *Contract Law in Australia* (LexisNexis, 7th ed, 2018) 815; Andrew Robertson, \'The Reliance Basis of Proprietary Estoppel Remedies\' [2008] *Conveyancer and Property Lawyer* 295.',
	].join('\n') + '\n';
}

/** US contract law assignment formatted for Bluebook (21st ed.) Citations and live US Letter Word preview. */
export function bluebookContractAssignment(today: string): string {
	return [
		'---',
		'tags:',
		'  - contract-law',
		'  - assignment',
		'subject: Contract Law',
		'jurisdiction: United States',
		'bluebook: true',
		'bluebook-mode: whitepages',
		'bluebook-paper: letter',
		'bluebook-headings: bluebook',
		'bluebook-toa: true',
		`started: ${today}`,
		'---',
		'# Contract Law Assignment: Mutual Assent, Consideration, and Expectation Damages',
		'',
		'%%',
		'EXAMPLE US CONTRACT LAW ASSIGNMENT (BLUEBOOK 21ST ED.). (This comment is hidden in Reading view and never exported.)',
		'',
		'- The Word (.docx) page preview pane beside this note updates live as you type, showing US Letter pagination, Whitepages Small Caps, and footnotes.',
		'- Switch between Whitepages (law review) and Bluepages (court brief / memo) via the Jetty (⌘J) command "Switch between Whitepages and Bluepages".',
		'- Export to Word (.docx) from the Jetty or note menu to generate real Word footnotes and an automatic Table of Authorities.',
		'- Welcome.md is also in your Trove plank whenever you want the general Ragstone guide.',
		'%%',
		'',
		'## Introduction',
		'',
		'This memorandum evaluates the contract claims of Beacon Coffee Roasters, Inc. ("Beacon") against Harbor Packaging Co. ("Harbor") arising from Harbor\'s refusal to deliver custom compostable coffee bags under a twelve-month supply schedule. After exchanging pricing drafts, Harbor emailed a signed commercial quote committing to fixed quarterly prices and delivery dates, and Beacon returned a purchase order accepting those terms while appending a boilerplate arbitration clause. Relying on Harbor\'s assurance that production had begun, Beacon terminated its prior supplier and paid a non-refundable tooling deposit before Harbor walked away.',
		'',
		'Because the transaction predominantly involves the sale of movable goods between merchants, Article 2 of the Uniform Commercial Code ("U.C.C.") governs formation and remedies, supplemented by common-law principles of mutual assent, consideration, and promissory estoppel. Beacon can establish a binding contract under U.C.C. § 2-207, enforce Harbor\'s pre-delivery assurances under Restatement § 90 in the alternative, and recover expectation damages measured by cover costs and foreseeable incidental losses.',
		'',
		'## Mutual Assent and the Battle of the Forms',
		'',
		'### Objective Manifestation of Assent',
		'',
		'American contract law determines mutual assent objectively from the parties\' outward words and conduct, rather than undisclosed subjective reservations.[^1] An offer is the manifestation of willingness to enter into a bargain, so made as to justify another person in understanding that assent to that bargain is invited and will conclude it.[^2] Where a seller\'s proposal is clear, definite, and explicit, leaving nothing open for negotiation, it operates as a binding offer rather than a mere solicitation.[^3]',
		'',
		'### Additional Terms Between Merchants',
		'',
		'Under the U.C.C., a definite and seasonable expression of acceptance operates as an acceptance even though it states terms additional to or different from those offered, unless acceptance is expressly made conditional on assent to the additional or different terms.[^4] Between merchants, additional terms become part of the contract unless the offer expressly limits acceptance to its terms, the additional terms materially alter the bargain, or notification of objection is given within a reasonable time.',
		'',
		'Here, Harbor\'s signed quote set out exact unit pricing, minimum quarterly quantities, specifications, and delivery windows. Beacon\'s responsive purchase order unequivocally accepted the core commercial bargain without making assent conditional on its boilerplate arbitration clause. A binding contract for the supply of packaging therefore formed immediately upon Beacon\'s acceptance, with the arbitration clause excluded only if it materially alters the parties\' allocation of risk.',
		'',
		'## Consideration and Promissory Estoppel',
		'',
		'### Bargained-For Exchange',
		'',
		'Enforceable bilateral promises require consideration, satisfied whenever a promisee incurs a legal detriment or confers a benefit as part of a bargained-for exchange.[^5] A party\'s commitment to restrict its lawful freedom of action in exchange for a counterparty\'s promise supplies sufficient consideration regardless of whether the arrangement proves economically advantageous in hindsight.[^6] Beacon\'s binding commitment to purchase minimum quarterly quantities from Harbor squarely satisfies this requirement.',
		'',
		'### Detrimental Reliance in the Alternative',
		'',
		'Even if Harbor disputed contract formation, a promise which the promisor should reasonably expect to induce action or forbearance on the part of the promisee, and which does induce such action or forbearance, is binding if injustice can be avoided only by enforcement of the promise.[^7] Courts routinely enforce clear commercial assurances where the promisee changes position to its financial detriment in reasonable reliance on the promisor\'s representation.[^8] Beacon\'s termination of its existing supplier and non-refundable tooling payment constitute textbook detrimental reliance foreseeable to Harbor.',
		'',
		'## Interpretation, Breach, and Expectation Damages',
		'',
		'### Commercial Context and Substantial Performance',
		'',
		'Modern courts consider credible extrinsic evidence of commercial context when assessing whether contract language is reasonably susceptible to the meaning urged by a party, avoiding mechanical literalism divorced from trade usage.[^9] In evaluating breach, the common law distinguishes trivial departures from material defaults that defeat the essential purpose of the bargain. As Judge Cardozo famously observed in *Jacob & Youngs v. Kent*:',
		'',
		'> Those who think more of symmetry and logic in the development of legal rules than of practical adaptation to the attainment of a just result will be troubled by a classification where the lines of division are so wavering and blurred.[^10]',
		'',
		'Unlike an innocent, immaterial variance in performance, Harbor\'s outright refusal to deliver any goods is a total repudiation going to the root of the agreement.[^11]',
		'',
		'### Measure of Damages',
		'',
		'Contract remedies ordinarily protect the promisee\'s expectation interest by awarding the difference between the value promised and the value actually received, putting the injured party in the position performance would have produced.[^12] Consequential losses are recoverable only if they arise naturally in the usual course of things or were reasonably within the contemplation of both parties at the time of contracting as the probable result of breach.[^13] Alongside expectation recovery, courts and scholars recognise the distinct reliance interest where wasted out-of-pocket expenditure cannot be recouped through cover alone.[^14]',
		'',
		'## Conclusion',
		'',
		'Beacon should issue a written notice of cancellation and cover in the open market without unreasonable delay. Beacon is well positioned to recover the cover-price differential, its wasted custom tooling deposit, and any foreseeable incidental expenses caused by Harbor\'s repudiation.',
		'',
		'[^1]: Lucy v. Zehmer, 84 S.E.2d 516, 522 (Va. 1954).',
		'[^2]: Restatement (Second) of Contracts § 24 (Am. L. Inst. 1981).',
		'[^3]: Lefkowitz v. Great Minneapolis Surplus Store, Inc., 86 N.W.2d 689, 691 (Minn. 1957).',
		'[^4]: U.C.C. § 2-207 (Am. L. Inst. & Unif. L. Comm\'n 2022).',
		'[^5]: Hamer v. Sidway, 27 N.E. 256, 257 (N.Y. 1891).',
		'[^6]: *Id.* at 257.',
		'[^7]: Restatement (Second) of Contracts § 90 (Am. L. Inst. 1981).',
		'[^8]: Feinberg v. Pfeiffer Co., 322 S.W.2d 163, 167–68 (Mo. Ct. App. 1959).',
		'[^9]: Pac. Gas & Elec. Co. v. G.W. Thomas Drayage & Rigging Co., 442 P.2d 641, 644 (Cal. 1968).',
		'[^10]: Jacob & Youngs v. Kent, 129 N.E. 889, 890 (N.Y. 1921).',
		'[^11]: *Id.* at 891.',
		'[^12]: Hawkins v. McGee, 146 A. 641, 643 (N.H. 1929).',
		'[^13]: Hadley v. Baxendale (1854) 156 Eng. Rep. 145, 151 (Exch.).',
		'[^14]: Lon L. Fuller & William R. Perdue, Jr., *The Reliance Interest in Contract Damages*, 46 Yale L.J. 52, 54 (1936); E. Allan Farnsworth, Contracts § 12.8 (4th ed. 2004).',
	].join('\n') + '\n';
}

/** Extra starter notes beyond `Welcome.md` for a built-in layout. */
export function extraStarterNotesForLayout(layout: TroveLayout, today: string): StarterNote[] {
	switch (layout) {
		case 'legal-aglc4':
			return [{ name: CONTRACT_ASSIGNMENT_NAME, content: aglc4ContractAssignment(today) }];
		case 'legal-bluebook':
			return [{ name: CONTRACT_ASSIGNMENT_NAME, content: bluebookContractAssignment(today) }];
		default:
			return [];
	}
}

/** All starter notes written into a fresh trove for `layout` (when the folder has no notes yet). */
export function starterNotesForLayout(layout: TroveLayout, today: string): StarterNote[] {
	return [
		{ name: WELCOME_NOTE_NAME, content: welcomeNote(today) },
		...extraStarterNotesForLayout(layout, today),
	];
}

/** Initial workspace layout (`.ragstone/workspace.json`) for a newly created trove. */
export function layoutWorkspaceFile(layout: TroveLayout): string {
	const preview = layout === 'legal-aglc4'
		? AGLC4_PREVIEW_VIEW
		: layout === 'legal-bluebook'
			? BLUEBOOK_PREVIEW_VIEW
			: null;
	if (!preview) return welcomeLayoutFile();
	const noteTab = { type: 'markdown', state: { file: CONTRACT_ASSIGNMENT_NAME }, active: true };
	const previewTab = { type: preview };
	return JSON.stringify({
		main: {
			type: 'split',
			direction: 'vertical',
			children: [
				{ type: 'tabs', weight: 1, current: 0, children: [noteTab] },
				{ type: 'tabs', weight: 1, current: 0, children: [previewTab] },
			],
		},
	}, null, '\t');
}
