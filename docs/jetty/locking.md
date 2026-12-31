# Locking and encryption

Decided with the user on 2026-11-25. Notes and folders can be locked; locked notes are encrypted on disk. Attachments too since
2027-01-01 (*Attachments* below).

## The words

Decided with the owner on 2027-01-01, as one word for both was confusing. **Encrypt** and **Decrypt** change the file: an encrypted file is
unreadable outside Ragstone until it is decrypted. **Lock** and **Unlock** are Ragstone's: whether it can open encrypted files now.
Unlocking never decrypts a file on disk. Everything a person reads keeps to this. Further down, “a locked note” or “a locked folder”
is an encrypted one.

## What the user sees

- **Set up encryption** once: choose a passphrase. Ragstone shows a **recovery key** once, to print or store
  safely. Forget the passphrase and lose the recovery key, and encrypted notes cannot be read by anyone.
- **Encrypt a note or a folder**: its notes are encrypted on disk. New notes made in an
  encrypted folder are encrypted too. **Decrypt** makes them ordinary files again.
- **Encrypting something locks Ragstone too** (the owner, 2027-01-01): *Encrypt note*, *Encrypt folder* and *Encrypt attachment* end by forgetting the
  key, so a click on what was just encrypted asks for the passphrase. If part of a folder could not be encrypted yet, Ragstone stays unlocked to
  try again, and says so.
- **Unlocked / locked**: one passphrase opens every encrypted note for the session; **Lock now** (Mod+L)
  forgets it. While locked, encrypted notes are listed by name in Trove › Files with a lock, and nothing else about them
  appears anywhere: not in search, Authorities, links, mentions, previews, embeds, exports, the usage record
  or logs. Opening one asks for the passphrase.
- **Auto-lock**: after a set idle time (15 minutes by default) and when the computer sleeps or the screen
  locks, each can be turned off (Settings → Security). Ragstone is always locked after it closes: the key is
  never written to disk.

## How it works

- **Key**: a random 256-bit trove key encrypts notes (AES-GCM, a fresh 96-bit IV per write).
- **Passphrase**: PBKDF2-SHA-256, 600,000 iterations, a random 16-byte salt, gives a key that wraps the
  trove key (AES-GCM). A wrong passphrase fails the authentication check; nothing is compared directly.
- **Recovery key**: 200 random bits shown as 8 groups of 5 letters and digits (no 0, O, 1 or I); it wraps the trove key
  the same way (its own salt). Using it lets you set a new passphrase.
- **`.ragstone/lock.json`**: format version, KDF parameters, the two wrapped keys, and the lists of locked
  folders. No note names beyond the locked folders' paths; no key or passphrase.
- **A locked note on disk** keeps its file name and `.md` extension (so links and folders still work) and
  holds a short readable header for other apps, then the ciphertext:

  ```
  ---
  ragstone-locked: 1
  ---
  This note is encrypted by Ragstone. Open it in Ragstone to read it.

  <!-- ragstone-encrypted v1
  base64(iv ‖ ciphertext and tag)
  -->
  ```

  The plaintext is the whole note, frontmatter included. **File names stay readable on disk**: give
  sensitive notes neutral names if names themselves are confidential.
- **In memory only**: decrypted text lives in the editor, the vault's cache, the metadata cache and the
  search index while unlocked. Locking clears all of them for locked notes and closes their tabs (saving
  first).
- **Plugins** read and write locked notes through the vault while unlocked, like the app; they get nothing
  while locked. `app.isEncrypted(file)` tells them a note is locked so they can avoid copying it (the AGLC4
  plugin keeps no version history of locked notes, and erases it when a note is locked).

## Attachments

Asked for by the owner on 2027-01-01. Pictures, PDFs, recordings and every other file that is not a note.

- **What is locked.** Everything in a locked folder. With a note locked by itself, the attachments it links to or shows (and a
  recording's `.vtt`), except those a readable note uses too, which are named in the notice; pasted files go to a shared
  `attachments/` folder, so folder locks alone would miss most of them. A file added to a locked note is locked from the start.
  *Encrypt attachment* does one file. Databases are not locked with a note. Removing a note's lock takes it off the attachments no
  other locked note uses.
- **Which are locked** outside locked folders is listed in `lock.json` (`files`), since finding out means reading each file. The
  names are readable on disk anyway. A locked file moves, and is copied, with its lock.
- **Who encrypts.** The host (`locked-files.ts`; `LockedFile.swift` on iOS), not the page: it serves pictures and recordings by
  address, with byte ranges, and works a piece at a time, so a recording of any size plays, seeks and is locked without being
  held in memory, and no readable copy is written to disk (a large `blob:` would be).
- **The host's key** is made from the trove key (HKDF-SHA-256, info `ragstone-attachments-key-v1`), so the host can never open a
  note. The page gives it on unlocking (`setLockKey`) and takes it back on locking; it is in memory only, one for each trove's window.
- **A locked file** keeps its name. It is `RAGSTONE-LOCKED-1` and a newline, a 32-byte salt, then each 64 KiB sealed with AES-256-GCM (its
  tag after it) under HKDF-SHA-256(host key, salt, `ragstone-attachment-v1`). The nonce is seven zero bytes, the piece's number
  (32 bits, big-endian) and 1 for the last piece, so pieces cannot be reordered, dropped or cut off unnoticed. Both apps have a test with
  the same file in it.
- **Replacing a file** is atomic, and refused if another app changed it meanwhile. Files other apps put in a locked folder are left
  until they have not changed for 30 seconds: they may still be being copied in. What was missed is locked after the next unlock
  (`lockStrays`).
- **Locking the trove** closes their tabs, puts a drawing of a lock in place of their pictures in other notes, and stops their players.
- **Exports** go in the nearest folder that is not locked (`readableFolder`), as another app must be able to open them.
  *Export as Markdown or HTML* copies the note's attachments beside it, decrypted (`copyReadable`); the window lists them and says so.

### Attachments go with their notes

Agreed with the owner on 2027-01-01. The rules are in `lock/companions.ts`; `FileManager.renameFile` applies them.

- **Into a locked folder**, by moving a note there or locking a folder round it: attachments that only notes in that folder use move
  into it, to the folder the attachment setting names if that is inside, or else its `attachments/`. The links to them are rewritten.
- **One that a note elsewhere uses stays where it is**, and readable if any of those notes is; the notice names it.
- **Out of one**: attachments no note left there uses come out too. The note and its attachments **stay encrypted** until its lock is
  removed: dragging a note must not decrypt it.
- Entering or leaving a locked folder asks to unlock first, as a note's links are known only then.
- A note that arrives otherwise (`vault.rename` from a plugin, another app) has its attachments locked where they are, not moved.

## Not covered

- File and folder names and the folder structure are not encrypted.
- A file another app puts in a locked folder is readable until it is locked (above).
- Someone who can run code as you while Ragstone is unlocked can read what Ragstone can.
- Copies made before a note was locked (other backups, sync services) are outside Ragstone's reach.

## Face ID and Touch ID on iPhone and iPad (design: not built, waiting for sign-off)

Written 2026-11-27 for docs/mobile/PLAN.md, Phase 2. **Nothing here is implemented until the owner signs it
off.** The passphrase stays the way in that always works; Face ID is a quicker way to the same key on one device.

### What the user sees

- After unlocking with the passphrase on an iPhone or iPad, Ragstone offers once: **"Unlock with Face ID on
  this iPhone?"** (Touch ID on a device that has it). It is also in Settings → Security, with **Forget Face ID
  on this device**.
- Locked, the unlock prompt shows Face ID first; **Use passphrase** is always beside it. Cancelling Face ID
  leaves the passphrase field.
- It is per device and per trove: the Mac, another iPhone and other troves are untouched. Nothing about it
  goes into the trove or syncs.
- Ragstone still locks on leaving (when that is on), after the idle time and on closing; Face ID only makes
  unlocking again quicker.

### How it works

- **Keychain item**, one per trove on this device: the 256-bit trove key itself, stored by the Swift
  shell with an access control of **`.biometryCurrentSet`** and accessibility
  **`kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`**. So:
  - only a face or finger enrolled *when the item was made* can read it (a new face or finger enrolled later
    deletes it, and the passphrase is needed again);
  - it is never in a backup and never leaves the device (iCloud Keychain included); turning off the device
    passcode deletes it;
  - **the device passcode does not open it** (no `.devicePasscode` / `.userPresence`): someone who knows the
    phone's passcode cannot reach locked notes. The fallback button is Ragstone's own passphrase.
  The item's account is the trove's place (its bookmark id), and its label says what it is, not which notes.
- **Enrolling** happens straight after a passphrase unlock, the one moment the page holds the raw key (in
  `unlockWithPassphrase`, before it is imported as a non-extractable `CryptoKey` and wiped). The page passes the
  raw key over the bridge once; native stores it; the page wipes its copy. The `CryptoKey` stays
  non-extractable, as now.
- **Unlocking**: native reads the item (iOS shows Face ID), hands the raw key to the page, which imports it and
  wipes the bytes. The page then **checks it is the right key** by decrypting one sealed note; if that fails (the
  trove's locking was removed and set up again, so its key changed), the item is deleted and the passphrase is
  asked for. A passphrase change or recovery keeps the same trove key, so the item stays good.
- **Forgetting**: "Forget Face ID on this device", removing locking from the trove, and forgetting the
  trove on this device all delete the item.
- **Bridge channels** (page ↔ Swift; only the main frame at ragstone://app/, as every channel):
  `lock:biometry` (what the device has: none, Face ID, Touch ID), `lock:biometryEnrol(raw)`,
  `lock:biometryUnlock()` → the raw key, or null when cancelled or gone, and `lock:biometryForget()`. Each acts
  on the open trove only; the page never names another.
- `NSFaceIDUsageDescription`: "Ragstone uses Face ID to unlock your locked notes."
- Desktop is unchanged. (Touch ID on a Mac could use the same design later.)

### What it does not change, and what it adds

- The lock file, the note format and the passphrase and recovery key are untouched: a trove opened on a
  device without Face ID, or on the Mac, works exactly as now.
- **Added exposure**: the trove key is in the device's Keychain, behind the Secure Enclave's biometric check,
  instead of only in memory while unlocked. Someone who can get past Face ID on this device (or run code as
  Ragstone on a compromised device) can unlock. This is the same trade that banking and password apps make, and
  it is opt-in.
- The raw key crosses the bridge, inside the app's own process, at enrolling and at each Face ID unlock.

### For the owner to decide

1. Is the device passcode kept out as a fallback (recommended above), or should it open the notes too?
2. Offer it once after a passphrase unlock (above), or only from Settings → Security?
