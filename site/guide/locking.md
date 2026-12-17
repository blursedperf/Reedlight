# Locking notes

Lock a note, or a whole folder, and it is **encrypted on disk**. Anyone who opens the file in another app,
or finds it in a backup or a synced folder, sees only *This note is encrypted by Reedlight*.

![A locked note in Trove › Files](/screenshots/37-trove-locked-note.png){.shot}

## Setting up

Run **Set up locking** (or Settings → Security) once:

1. Choose a **passphrase**. One passphrase unlocks every locked note in the trove.
2. Reedlight shows a **recovery key**, once. Print it or keep it somewhere safe: if you forget the passphrase, it is
   the only way back in. Lose both and no one, including the makers of Reedlight, can read your locked notes.

## Locking and unlocking

- **Lock** a note or folder from its actions (→ in the Jetty), or with *Lock note* / *Lock folder*. New notes made
  in a locked folder are locked too.
- **⌘L**, or a click on the lock in the status bar, locks everything now: open locked notes are saved and closed and
  nothing of them stays in memory. Click the lock again to unlock; right-click it to lock or unlock the open note,
  change the passphrase, or open the locking settings.
- Reedlight also locks after 15 idle minutes and when the computer sleeps or the screen locks (each can be turned
  off in Settings → Security), and is always locked when it starts.
- Open a locked note to unlock: it asks for the passphrase.
- **Remove the lock** (in the note's or folder's actions) decrypts it again.

While locked, a locked note shows only as its name with a lock. Nothing else about it appears anywhere: not in
search, Authorities, links, previews, flashcards, tasks or outlines.

## What is and is not protected

- Notes are encrypted with AES-256-GCM. Your passphrase unlocks the key through PBKDF2 (600,000 rounds), and is
  never written down anywhere.
- **File and folder names are not encrypted**: give a sensitive note a neutral name if its name gives it away.
- Attachments (pictures, PDFs) are not encrypted.
- Copies made before a note was locked (in other backups or sync history) are outside Reedlight's reach.
- Exporting a locked note warns you first, since the export is not encrypted.
