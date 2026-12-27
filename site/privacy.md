# Privacy: offline, absolutely

Reedlight was built so you can be certain it never sends your notes anywhere, whether you are taking private notes, writing
offline, or sitting in an offline exam. So it does not just avoid going online: it **cannot**.

Reedlight **collects no data**: nothing about you, your notes or how you use it is sent to its maker or to anyone else. This
is the privacy policy for the app on macOS, Windows, Linux and iPhone; the website is covered at the end.

## What that means

- **No network access at all.** Every request the app could make is refused by the app itself, whether it comes from
  Reedlight, a plugin, a theme or a note: web pages, pictures with web addresses, fonts, update checks. This is
  enforced in two places (the page and the app around it), so one mistake cannot open a hole.
- **No account, no cloud, no sync service of our own.** Your notes are files in a folder you choose. Sync them with
  iCloud, Syncthing or a USB stick if you want to; Reedlight never sees how.
- **No analytics, tracking or crash reports.** Nothing about how you use Reedlight is recorded anywhere but your
  own device.
- **No AI.** Everything runs locally with plain rules. Nothing you write is sent anywhere to be analysed.
- **Logs never contain your notes**: no note text, note names or searches.
- **Spelling dictionaries, fonts, the PDF viewer and the flashcard chime** all come with the app. The browser's own
  spellchecker, which downloads dictionaries, stays off.
- **Locked notes** are encrypted on disk. See [Locking notes](./guide/locking).

## What Reedlight cannot stop

Nothing in Reedlight can reach the internet, but your notes can still travel the ways you set up yourself, and so can
anything written into them:

- **Sync.** If a trove is in iCloud Drive, Dropbox, OneDrive or a Syncthing folder, whatever is saved in it goes
  wherever that service sends it, including to anyone the folder is shared with.
- **Plugins you add.** By default only Reedlight's built-in plugins run. A plugin kept in a trove runs only if you turn off
  [restricted mode](./plugins#restricted-mode) in that trove and approve it, and has to be approved again if it changes. Once it runs, it
  can read every note in the trove, including locked ones while they are unlocked, and what you copy to the clipboard,
  and it can write into the trove; with syncing, what it writes leaves with the trove. So approve a plugin only if you wrote it or trust whoever did.
  Reedlight's built-in plugins are part of Reedlight and checked like the rest of it.

## How it is checked

Every build of Reedlight runs an **offline audit** that fails if anything shipped, including the built-in plugins and
every library they use, could reach the network or run code it generates. The end-to-end tests then try to reach the
internet from inside the running app and check that it is refused.

Releases are built by GitHub Actions straight from the public source code, with checksums and build attestations, so
you can check that what you downloaded is what the source says. See [Checking a download](./download#checking-a-download).

## The website

The website is the only part of Reedlight on the internet. It is a set of static pages hosted by GitHub Pages: it has
no analytics, no cookies, no forms and no accounts. Downloads come straight from GitHub's release page.
GitHub logs the IP addresses of visitors to the sites it hosts, for security, under its own privacy statement; Reedlight's
maker does not see them.

## Questions

Ask on GitHub, at [github.com/blursedperf/Reedlight/issues](https://github.com/blursedperf/Reedlight/issues). If this policy changes, the new version is here and in the
next release, and the changes can be seen in the project's public history.
