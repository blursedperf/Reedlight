# Privacy: offline, absolutely

Ragstone cannot go online, so it never sends your notes anywhere.

Ragstone **collects no data**: nothing about you, your notes or how you use it is sent to its maker or to anyone else. This
is the privacy policy for the app on macOS, Windows, Linux and iPhone; the website is covered at the end.

## What that means

- **No network access at all.** Every request the app could make is refused by the app itself, whether it comes from
  Ragstone, a plugin, a theme or a note: web pages, pictures with web addresses, fonts, update checks. This is
  enforced in two separate places (the page and the app around it), so a mistake in one does not let a request through.
- **No account, no cloud, no sync service of our own.** Your notes are files in a folder you choose. You can sync them
  with iCloud, Syncthing or another service if you want to.
- **No analytics, tracking or crash reports.** Nothing about how you use Ragstone is recorded anywhere but your
  own device.
- **No AI.** Everything runs on your device, using fixed rules. Nothing you write is sent anywhere to be analysed.
- **Logs never contain your notes**: no note text, note names or searches.
- **Spelling dictionaries, fonts, the PDF viewer and the flashcard chime** all come with the app. The browser's own
  spellchecker, which downloads dictionaries, stays off.
- **Notes and attachments you encrypt** can be opened only in Ragstone, with your passphrase. See [Encrypting notes](./guide/locking).

## What Ragstone cannot stop

Ragstone itself cannot reach the internet, but your notes can still leave your device in ways you set up:

- **Sync.** If a trove is in iCloud Drive, Dropbox, OneDrive or a Syncthing folder, whatever is saved in it goes
  wherever that service sends it, including to anyone the folder is shared with.
- **Plugins you add.** By default only Ragstone's built-in plugins run. A plugin kept in a trove runs only if you turn off
  [restricted mode](./plugins#restricted-mode) in that trove and approve it, and has to be approved again if it changes. Once it runs, it
  can read every note in the trove, including encrypted ones while Ragstone is unlocked, and what you copy to the clipboard.
  It can also write to the trove, and if the trove is synced, what it writes is synced too. Approve a plugin only if you
  wrote it or trust the person who did.
  Ragstone's built-in plugins are part of Ragstone and checked like the rest of it.

## How it is checked

Every build of Ragstone runs an **offline audit** that fails if anything shipped, including the built-in plugins and
every library they use, could reach the network or run code it generates. The end-to-end tests then try to reach the
internet from inside the running app and check that it is refused.

Releases are built by GitHub Actions from the public source code. They have checksums and build attestations, so you can check
that your download was built from that code. See [Checking a download](./download#checking-a-download).

## The website

The website is the only part of Ragstone on the internet. It is a set of static pages hosted by GitHub Pages: it has
no analytics, no cookies, no forms and no accounts. Downloads come straight from GitHub's release page.
GitHub logs the IP addresses of visitors to the sites it hosts, for security, under its own privacy statement; Ragstone's
maker does not see them.

## Questions

Ask on GitHub, at [github.com/blursedperf/ragstone/issues](https://github.com/blursedperf/ragstone/issues). If this policy changes, the new version is here and in the
next release, and the changes can be seen in the project's public history.
