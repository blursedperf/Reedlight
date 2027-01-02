---
tags: [tour]
---

Try Ragstone's local **AES-256-GCM** encryption on this note:

1. Open the Jetty (**⌘J**) and run **Set up encryption** to choose a passphrase and save your recovery key.
2. Run **Encrypt note** (or press **→** on this note in the Jetty → *Encrypt note*).

Ragstone encrypts the file (and any attachments used only by it) on disk and **locks** straight away: other apps see only scrambled text, and this note's contents, tasks and flashcards vanish from search and planks until you **unlock** with your passphrase (**⌘L** or the padlock in the Jetty or status bar).

Remember the distinction: **locking** and **unlocking** controls whether Ragstone can open encrypted files during your session; **Encrypt** and **Decrypt** changes the files on disk.

- [ ] A private task that disappears from the Tasks plank while Ragstone is locked 📅 {{example-date:+4}}

A private card that leaves the Flashcards plank while Ragstone is locked :: and returns as soon as you unlock Ragstone
