# Windows signing: the Microsoft Store and SignPath

Chosen on 2026-12-30. Microsoft's own signing service (Azure Artifact Signing) takes individuals only in the US and Canada.

- **Microsoft Store**: Microsoft signs the package, so Windows shows no warning. Free.
- **SignPath Foundation**: signs the installer on the website, as *SignPath Foundation*. Free for open source, if they
  accept the project. Windows can still warn about it until enough people have downloaded it.

## Microsoft Store

`electron-builder.json` (`appx`) describes the package; its pictures are in `packages/app/packaging/appx/`, made by
`scripts/app-icon-store.swift`. CI's `store` job builds it, installs it on a Windows machine, runs the end-to-end checks
inside it (`scripts/store-check.ps1`) and keeps it as `ragstone-store`. It only builds on Windows.

Inside a Store copy, `process.windowsStore` is true: the "this copy is old" notice is off, and Settings › About says the
Store brings new versions. Windows keeps its settings in a folder of its own, removed when it is uninstalled. Troves are
ordinary folders and stay.

**Owner, once:**

1. Register as an individual at <https://storedeveloper.microsoft.com>, and reserve the name *Ragstone* as an MSIX app.
2. From *Product identity*, set three repository variables (*Settings › Secrets and variables › Actions › Variables*):
   `STORE_IDENTITY_NAME` (Package/Identity/Name), `STORE_PUBLISHER` (Package/Identity/Publisher, from `CN=`) and
   `STORE_PUBLISHER_NAME` (PublisherDisplayName). They are not secret.
3. Run CI, download `ragstone-store`, and upload both `.appx` files (x64 and ARM) to a new submission.
4. The Store asks why the app needs `runFullTrust`: *Ragstone is a desktop app built with Electron. It reads and saves
   the notes in folders the user chooses.*

**The Store page (draft):**

> **Short description:** Offline Markdown notes for law students and lawyers.
>
> **Description:** Ragstone keeps your notes as ordinary Markdown files in a folder you choose. It works offline, needs no
> account and collects no data.
>
> - Write in Markdown and see it formatted as you type
> - Search notes, headings and commands from the keyboard
> - Cite in AGLC4 or Bluebook, with footnotes, checks and Word export
> - Plan your days, track tasks and revise with flashcards
> - Encrypt chosen notes with a passphrase
>
> Ragstone is in alpha: it changes quickly, so keep a backup of your notes.

Category: Productivity. Privacy policy: <https://blursedperf.github.io/ragstone/privacy>. Screenshots:
`test/visual/linux/` has `01-main-light`, `30-jetty-cite`, `61-daily-planner-week` and `64-tasks-list` to start from.

## SignPath Foundation

Apply at <https://signpath.org/apply> once the *Code signing policy* page (`site/code-signing.md`) is on the website.
Two-factor sign-in must be on for the GitHub account. Answers (check each against the form):

| Question | Answer |
|---|---|
| Project | Ragstone |
| Source code | <https://github.com/blursedperf/ragstone> |
| Website | <https://blursedperf.github.io/ragstone/> |
| Downloads | <https://github.com/blursedperf/ragstone/releases> |
| Licence | MIT, with no commercial edition |
| What it does | An offline Markdown notes app for law students and lawyers, for Windows, macOS and Linux |
| What to sign | The NSIS installers for x64 and ARM, and `Ragstone.exe` inside them |
| How it is built | GitHub Actions, on GitHub's own machines, from a version tag (`release.yml`) |
| Who maintains it | One person, blursedperf, who also approves each signing |
| Network use and data | None: the app makes no network connections and collects nothing |

**It may be turned down.** They say they cannot sign programs from source "that nobody knows", and the repository is new,
with no stars yet. If so, the Store still covers most people, and Certum's open-source certificate is the next choice.

**If accepted:** change the Windows section of `site/code-signing.md` to their wording (*Free code signing provided by
SignPath.io, certificate by SignPath Foundation*, with links), and add their signing step to `release.yml` in place of
Azure's. That step needs the organisation, project and policy names they give, so it is not written yet.
