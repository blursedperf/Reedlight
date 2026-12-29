# Locking notes

When you lock a note or a folder, it is **encrypted on disk**. Anyone who opens the file in another app, a backup or a synced
folder sees only *This note is encrypted by Ragstone*.

![A locked note in Trove › Files](/screenshots/37-trove-locked-note.png){.shot}

## Setting up

Run **Set up locking**, or go to Settings → Security. You do this once for each trove:

1. Choose a **passphrase**. It unlocks every locked note in the trove.
2. Save the **recovery key**. Ragstone shows it only once. Print it or keep it somewhere safe.

::: warning Keep your recovery key
If you forget the passphrase, the recovery key is the only way to open your locked notes. If you lose both, no one can open
them, including the maker of Ragstone.
:::

## Locking and unlocking

- **To lock a note or folder**, choose *Lock note* or *Lock folder* from its actions (→ in the Jetty). New notes you make in a
  locked folder are locked too.
- **To lock everything now**, press **⌘L** or click the lock in the status bar. Open locked notes are saved and closed, and
  their contents are removed from memory.
- **To unlock**, open a locked note or click the lock again, then enter the passphrase.
- **To stop encrypting a note or folder**, choose **Remove the lock** from its actions.

Right-click the lock in the status bar to lock or unlock the open note, change the passphrase, or open the locking settings.

Ragstone also locks after 15 minutes without use, and when the computer sleeps or the screen locks. You can turn each of
these off in Settings → Security. Notes are always locked when Ragstone starts.

While a note is locked, you can see only its name. Its contents do not appear in search, Authorities, links, previews,
flashcards, tasks or outlines.

## What is and is not protected

- Notes are encrypted with AES-256-GCM. The key is protected by your passphrase using PBKDF2 (600,000 rounds). The passphrase
  itself is never stored.
- **File and folder names are not encrypted.** If a note's name would reveal something private, change it.
- **Attachments**, such as pictures and PDFs, are not encrypted.
- **Older copies**, such as those in backups or a sync service's history, are not encrypted if they were made before you
  locked the note.
- **Exports** are not encrypted. Ragstone warns you before you export a locked note.
