/**
 * The Flashcards plank in the Jetty: Open Flashcards (the study view), the focus timer (start or pause it, skip to the next phase), every deck with how
 * many cards are due, and today's streak. Enter on a deck opens the study view on its due cards (all of them when
 * none are due); → offers due cards, cram (every card) or the deck's notes. Rows move like the Jetty's own.
 */
import type { JettyAction, JettyPlank, JettyPlankUI } from "@ragstone/api";
import type PomodoroFlashcardsPlugin from "./main";
import { isCardDue } from "./srs";
import { PomodoroTimer } from "./pomodoro";
import { CreateFlashcardModal } from "./create-card-modal";
import type { Flashcard, PomodoroState } from "./types";

export const FLASHCARDS_PLANK = "flashcards";

export function flashcardsPlank(plugin: PomodoroFlashcardsPlugin): JettyPlank {
	return {
		id: FLASHCARDS_PLANK,
		title: "Flashcards",
		icon: "layers",
		render: (el, { ui }) => {
			if (!ui) return;
			render(plugin, el, ui);
		},
	};
}

/** What the timer chip says: "Focus 24:12", with what Enter does next. */
function timerText(s: PomodoroState): string {
	return `${PomodoroTimer.getPhaseLabel(s.phase)} ${PomodoroTimer.formatTime(s.remainingSeconds)}`;
}

/** "3 due · 12 cards", or "12 cards, none due". */
export function deckDetail(cards: Flashcard[], now: number): string {
	const due = cards.filter((c) => isCardDue(c.srs, now)).length;
	const n = `${cards.length} ${cards.length === 1 ? "card" : "cards"}`;
	return due ? `${due} due · ${n}` : `${n}, none due`;
}

/** What stops the countdown drawn last in each place the plank shows: a paused timer never ticks, to let go by itself. */
const countdowns = new WeakMap<HTMLElement, () => void>();

function render(plugin: PomodoroFlashcardsPlugin, el: HTMLElement, ui: JettyPlankUI): void {
	el.addClass("pomo-fc-plank");
	const now = Date.now();
	const state = plugin.pomodoro.getState();

	// The tab first, as in the Daily and Tasks planks; then the timer, and what else can be done from here.
	const bar = el.createDiv({ cls: "jetty-filter", attr: { role: "group", "aria-label": "Flashcards and focus timer" } });
	const open = () => { ui.close(); void plugin.activateStudyView(); };
	ui.row(bar, "Open Flashcards", open, { cls: "jetty-chip mod-cta", icon: "layers", label: "Open Flashcards in a tab" });
	const timer = ui.row(bar, timerText(state), () => { plugin.pomodoro.toggle(); void ui.refresh(); }, {
		cls: "jetty-chip",
		icon: state.isRunning ? "pause" : "play",
		label: state.isRunning ? "Pause the timer" : "Start the timer",
	});
	ui.row(bar, "Skip", () => { plugin.pomodoro.skipPhase(); void ui.refresh(); }, { cls: "jetty-chip", icon: "skip-forward", label: "Skip to the next phase" });
	ui.row(bar, "+ New card", () => {
		new CreateFlashcardModal(plugin.app, plugin, { onCardCreated: () => plugin.refreshStudyViews() }).open();
	}, { cls: "jetty-chip" });

	// The time counts down while the plank is open (the rest is drawn again on a start, pause or new phase).
	const title = timer.querySelector(".jetty-option-title") ?? timer;
	let running = state.isRunning;
	let phase = state.phase;
	countdowns.get(el)?.();
	const stop = plugin.pomodoro.subscribe((s) => {
		if (!timer.isConnected) { stop(); return; }
		title.setText(timerText(s));
		if (s.isRunning !== running || s.phase !== phase) { running = s.isRunning; phase = s.phase; stop(); void ui.refresh(); }
	});
	countdowns.set(el, stop);

	const cards = plugin.cards;
	if (!cards.length) {
		ui.empty(el, "No cards yet. Write Question :: Answer in any note, or fill in a case brief's Held and Ratio.");
		return;
	}
	const decks = ui.section(el, "Decks", plugin.getDecks().length);
	const deckRow = (name: string, deckCards: Flashcard[]) => {
		const due = deckCards.filter((c) => isCardDue(c.srs, now)).length;
		const deck = name === "All decks" ? "ALL" : name;
		const actions = (): JettyAction[] => [
			{ title: `Study the ${due} due`, icon: "layers", run: () => { ui.close(); void plugin.studyDeck(deck, "due"); } },
			{ title: `Cram all ${deckCards.length}`, icon: "rotate-ccw", run: () => { ui.close(); void plugin.studyDeck(deck, "cram"); } },
		];
		ui.row(decks, name, () => { ui.close(); void plugin.studyDeck(deck, due ? "due" : "cram"); }, {
			icon: deck === "ALL" ? "layers" : "folder",
			detail: deckDetail(deckCards, now),
			actions,
			label: `${name}: ${deckDetail(deckCards, now)}`,
		});
	};
	deckRow("All decks", cards);
	for (const name of plugin.getDecks()) {
		const deckCards = cards.filter((c) => c.deck === name);
		if (deckCards.length) deckRow(name, deckCards);
	}

	const s = plugin.stats;
	const today = ui.section(el, "So far");
	ui.row(today, `${s.dailyStreak} ${s.dailyStreak === 1 ? "day" : "days"} in a row`, open, { icon: "flame", detail: s.lastStudyDate ? `Last studied ${s.lastStudyDate}` : "Not studied yet" });
	ui.row(today, `${s.totalCardsReviewed} cards reviewed`, open, { icon: "check", detail: `${s.totalPomodoros} focus sessions, ${s.totalFocusMinutes} minutes` });
}
