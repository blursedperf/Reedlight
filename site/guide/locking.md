# Locking notes

When you lock a note, a folder or an attachment, it is **encrypted on disk**. Anyone who opens a locked note in another app, a
backup or a synced folder sees only *This note is encrypted by Ragstone*. A locked picture, PDF or recording does not open there
at all.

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
  locked folder are locked too. Ragstone locks straight away, so opening it again asks for your passphrase, and any other locked
  notes you have open close.
- **Attachments are locked with the note** that uses them: its pictures, PDFs, recordings and other files. One that a note you
  have not locked also uses stays readable, and Ragstone tells you which. Files you add to a locked note are locked from the start.
- **Everything in a locked folder is encrypted**, attachments included, and so is anything you move into it. A file another app
  puts there is encrypted about half a minute after it is all there, or when you next unlock.
- **Attachments go with their notes.** Move a note into a locked folder, or lock the folder it is in, and the attachments that only
  its notes use move into that folder too. One that a note elsewhere uses stays where it is.
- **Moving a note out of a locked folder does not decrypt it.** It and its attachments stay encrypted until you choose *Remove note lock*.
- **To lock one attachment**, choose *Lock attachment* from its actions in Trove › Files. A note that is not locked can still show it
  while Ragstone is unlocked.
- **To lock everything now**, press **⌘L**, or click the padlock in the Jetty or the status bar. Open locked notes are saved and closed, and
  their contents are removed from memory.
- **To unlock**, open a locked note or click the lock again, then enter the passphrase. It opens everything locked in the trove, until
  Ragstone locks again.
- **To stop encrypting something**, choose *Remove note lock*, *Remove folder lock* or *Remove attachment lock* from its actions.
  Removing a note's lock also removes it from attachments that no other locked note uses.

Right-click the lock in the status bar to lock or unlock the open note, change the passphrase, or open the locking settings.

Ragstone also locks after 15 minutes without use, and when the computer sleeps or the screen locks. You can turn each of
these off in Settings → Security. Notes are always locked when Ragstone starts.

While a note is locked, you can see only its name. Its contents do not appear in search, Authorities, links, previews,
flashcards, tasks or outlines.

## What is and is not protected

- Notes and attachments are encrypted with AES-256-GCM. The key is protected by your passphrase using PBKDF2 (600,000 rounds). The passphrase
  itself is never stored.
- **File and folder names are not encrypted.** If a note's name would reveal something private, change it.
- **Other apps cannot open locked attachments**, even while Ragstone is unlocked. Remove the lock first to edit one in Word, say.
- **Databases** (`.base` files) are encrypted only in a locked folder, or when you lock one yourself.
- **Update Ragstone on all your devices** before you lock attachments. Versions before this one show them as damaged.
- **Older copies**, such as those in backups or a sync service's history, are not encrypted if they were made before you
  locked the note or attachment.
- **Exports** are not encrypted, and nor are the copies of attachments that go with them. Ragstone warns you before you export a locked note, and saves an export from a locked folder
  outside it.
