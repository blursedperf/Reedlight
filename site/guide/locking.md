# Encrypting notes

When you encrypt a note, a folder or an attachment, **only Ragstone can open it**, once you enter your passphrase. Anyone who opens
an encrypted note in another app, a backup or a synced folder sees only *This note is encrypted by Ragstone*. An encrypted picture, PDF
or recording does not open there at all.

![An encrypted note in Trove › Files, while Ragstone is locked](/screenshots/37-trove-locked-note.png){.shot}

## Encrypted and locked are different

- **Encrypt** and **Decrypt** change the file. An encrypted file stays encrypted on disk until you decrypt it.
- **Lock** and **Unlock** change whether Ragstone can open encrypted files. Unlocking does not decrypt them.

| | In Ragstone | In other apps |
|---|---|---|
| **Encrypted, Ragstone locked** | Asks for your passphrase | Cannot be read |
| **Encrypted, Ragstone unlocked** | Opens as usual | Cannot be read |
| **Decrypted**, or never encrypted | Opens as usual | Opens as usual |

To use an encrypted note or attachment in another app, decrypt it, or [export a copy](./writing).

## Setting up

Run **Set up encryption**, or go to Settings → Security. You do this once for each trove:

1. Choose a **passphrase**. It opens everything encrypted in the trove.
2. Save the **recovery key**. Ragstone shows it only once. Print it or keep it somewhere safe.

::: warning Keep your recovery key
If you forget the passphrase, the recovery key is the only way to open your encrypted notes. If you lose both, no one can open
them, including the maker of Ragstone.
:::

## Encrypting

- **To encrypt a note or folder**, choose *Encrypt note* or *Encrypt folder* from its actions (→ in the Jetty). Ragstone locks straight
  away, so opening it again asks for your passphrase, and any other encrypted notes you have open close.
- **To encrypt one attachment**, choose *Encrypt attachment* from its actions in Trove › Files. A note that is not encrypted can still
  show it while Ragstone is unlocked.
- **Attachments are encrypted with the note** that uses them: its pictures, PDFs, recordings and other files. One that a note you
  have not encrypted also uses stays readable, and Ragstone tells you which. Files you add to an encrypted note are encrypted from the start.
- **Everything in an encrypted folder is encrypted**: attachments, new notes, and anything you move into it. A file another app
  puts there is encrypted about half a minute after it is all there, or when you next unlock Ragstone.
- **Attachments go with their notes.** Move a note into an encrypted folder, or encrypt the folder it is in, and the attachments that only
  its notes use move into that folder too. One that a note elsewhere uses stays where it is.

## Decrypting

- **To make something an ordinary file again**, choose *Decrypt note*, *Decrypt folder* or *Decrypt attachment* from its actions.
  Decrypting a note also decrypts attachments that no other encrypted note uses.
- **Moving a note out of an encrypted folder does not decrypt it.** It and its attachments stay encrypted until you choose *Decrypt note*.

## Locking and unlocking Ragstone

- **To lock**, press **⌘L**, or click the padlock in the Jetty or the status bar. Open encrypted notes are saved and closed, and
  their contents are removed from memory.
- **To unlock**, open an encrypted note or click the padlock again, then enter the passphrase. It opens everything encrypted in the
  trove, until Ragstone locks again.

Ragstone also locks after 15 minutes without use, and when the computer sleeps or its screen locks. You can turn each of
these off in Settings → Security. Ragstone is always locked when it starts.

While Ragstone is locked, you can see only the names of encrypted notes. Their contents do not appear in search, Authorities, links,
previews, flashcards, tasks or outlines.

Right-click the padlock in the status bar to encrypt or decrypt the open note, change the passphrase, or open the encryption settings.

## What is and is not protected

- Notes and attachments are encrypted with AES-256-GCM. The key is protected by your passphrase using PBKDF2 (600,000 rounds). The passphrase
  itself is never stored.
- **File and folder names are not encrypted.** If a note's name would reveal something private, change it.
- **Databases** (`.base` files) are encrypted only in an encrypted folder, or when you encrypt one yourself.
- **Update Ragstone on all your devices** before you encrypt attachments. Versions before 3.10 show them as damaged.
- **Older copies**, such as those in backups or a sync service's history, are not encrypted if they were made before you
  encrypted the note or attachment.
- **Exports** are not encrypted, and nor are the copies of attachments that go with them. Ragstone warns you before you export an encrypted
  note, and saves an export from an encrypted folder outside it.
