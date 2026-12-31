# Flashcards and the focus timer

The built-in **Pomodoro Flashcards** plugin makes flashcards from your notes and helps you review them with spaced repetition.
It also has a Pomodoro focus timer. It is on in a new Generic trove. In other troves, turn it on in **Settings → Plugins**.

![The study view: the focus timer above a card](/screenshots/48-study-view.png){.shot}

## Writing cards

You write cards as lines in any note:

```markdown
What is the standard of proof in civil cases? :: On the balance of probabilities

Estoppel ::: A rule preventing a party from going back on a representation
```

`::` makes one card. `:::` makes two, one in each direction. You can also write:

```markdown
Q: What did Donoghue v Stevenson establish?
A: The neighbour principle: a duty of care to those closely and directly affected.

What are the elements of negligence?
?
Duty, breach, causation and damage.

Negligence requires {{c1::a duty of care}}, {{c2::breach}} and {{c3::damage::what kind of harm?}}.
```

The last one is a **cloze deletion**. Each number makes a card with that part hidden. Text after a second `::` is a hint. To make
one from text you have written, select it and run **Wrap selection in cloze deletion**.

### Your case briefs become cards

The plugin makes cards from case briefs automatically. A case brief is a note made from the *Case brief* template, or one with
`type: case-brief`, a `case-brief` tag, or Facts, Issues, Held and Ratio headings. Its cards ask:

- *What are the facts of Donoghue v Stevenson?*, and *Which case had these facts?*
- *What was the issue in Donoghue v Stevenson?*
- *What was held in Donoghue v Stevenson?*
- *What is the ratio of Donoghue v Stevenson?*, and *Which case established this principle?*

Empty headings do not make cards.

### Decks

To put a note's cards in a deck, give the note a `deck:` property, or add a tag such as `#deck/Torts` to a heading or line. Other
cards go in the general deck. If you rename or move a note, its cards keep their review history.

## Studying

Open the **Flashcards** plank in the Jetty and choose **Open Flashcards**, or click the timer in the status bar:

![The Flashcards plank in the Jetty](/screenshots/47-jetty-flashcards.png){.shot}

- **Enter** on a deck starts a review of the cards that are due, or of all of them if none are due.
- **→** on a deck offers *Study the due* or *Cram all*. **Cram** goes through every card, due or not.
- The other buttons at the top start or pause the timer, skip to the next phase, or make a new card.
- **So far** shows your streak and totals.

To review a card, press **Space** or tap it to see the answer. Then rate how well you knew it:

| Key | Rating |
|---|---|
| **1** | Again |
| **2** | Hard |
| **3** or Space | Good |
| **4** | Easy |

Each button shows when you will see the card again. The better you know a card, the longer until you see it. Cards are scheduled
with the SM-2 algorithm.

You can use the arrow keys to move between the buttons, and Space or Enter to press one.

## The focus timer

The timer runs for 25 minutes, then gives you a 5-minute break. After every fourth session, the break is 15 minutes. You can
change these times in Settings → Pomodoro Flashcards.

Cards are hidden during a break, but you can choose to keep going. A sound marks each change. The status bar shows the time left
and how many cards are due.

## Encrypted notes

Cards in an [encrypted note](./locking) are not shown while Ragstone is locked. They come back when you unlock it.
