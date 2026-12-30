# Working on Ragstone without publishing

Changes are made on a branch and tried at three levels, quickest first. Nothing reaches the public downloads or the
website until a version tag (`v0.27.0`) is pushed: a branch, a test build or a beta never changes them.

| Level | What you get | Time | Public? |
|---|---|---|---|
| 1. From source | The app, running your branch on this Mac | Seconds | No |
| 2. Test installers | Signed, notarised installers of your branch, as a release would make them | 20–40 min | No |
| 3. A beta | A GitHub pre-release others can download | 20–40 min | Only by its link |
| 4. A release | The public downloads and the website | 20–40 min | Yes |

## 1. From source, on your Mac

```bash
cd ~/directory-containing-git-clone
git checkout master && git pull
git checkout -b my-change          # one branch per feature or fix

npm start                          # build and open Ragstone from source
npm start -- --trove="$HOME/Ragstone test"   # or open a trove kept for testing
```

- **Settings of its own.** Run from source, Ragstone keeps its settings in a separate *Ragstone Dev* folder, so
  your installed copy's recent troves, hotkeys and What's new are never touched.
- **Your notes are real files.** A change being tried can edit any trove it opens, so try risky changes in a
  test trove: *Try the example trove*, or a copy of a real one.
- **Checks**, before calling a change done (the same ones a release needs):

  ```bash
  npm test        # types, style rules, unit tests, build, offline audit
  npm run smoke   # the app driven end to end
  ```

Change, `npm start` again, repeat. Commit on the branch as you go.

## 2. Test installers of a branch (nothing published)

When you want the real thing (an installed app, the Mac build signed and notarised, Linux packages):

```bash
git push -u origin my-change
gh workflow run ci.yml --ref my-change        # tests and screenshots on GitHub
gh workflow run release.yml --ref my-change   # installers; without a tag nothing is published
gh run list --workflow release.yml --limit 1  # its id; watch it with: gh run watch <id>
gh run download <id> -n rs-macos -D ~/Downloads/ragstone-test   # or rs-windows, rs-linux-x64, rs-linux-arm64
```

Open the `.dmg` from `~/Downloads/ragstone-test` and drag Ragstone to Applications as usual. It replaces the
installed copy and uses your normal settings (Ragstone keeps a backup of them whenever the version changes); your
notes are untouched. To go back, install the latest release from the website.

If CI's screenshots job fails because screens changed on purpose, update the references as `CLAUDE.md` describes.

## 3. A beta, for others to try (optional)

A tag with a hyphen is a beta: GitHub makes it a **pre-release**, the website and the *Latest* download stay on the
last real release, and its notes are the changelog's *Unreleased* section. Share its link with the people trying it.

```bash
node scripts/set-version.mjs 0.27.0-beta.1   # every place the version is written (iOS gets 0.27.0)
git commit -am "Beta 0.27.0-beta.1"
git push
git tag -a v0.27.0-beta.1 -m "Ragstone 0.27.0 beta 1"
git push origin v0.27.0-beta.1
```

The next beta is `0.27.0-beta.2`; when it is ready, release `0.27.0`.

## 4. A release

When the branch is ready: merge it into `master` and release, as `CLAUDE.md` (Releasing) sets out. The version is set
with `node scripts/set-version.mjs 0.27.0`; turn *Unreleased* in `CHANGELOG.md` into `## v0.27.0`, then tag. The tag
publishes the installers and updates the website.

## Signing

The release workflow signs each platform's installers when that platform's secrets are all set in the repository
(*Settings › Secrets and variables › Actions*). Without them it still builds, as before: the Mac app signed ad hoc,
the Windows installers unsigned. A version tag is stricter: `MAC_SIGNING_REQUIRED` and `WIN_SIGNING_REQUIRED` at the top
of `release.yml` say which systems must be signed for a release to be published. macOS is on; turn Windows on once its
secrets are set.

**macOS** (Developer ID, then notarised by Apple), five secrets:

| Secret | What |
|---|---|
| `MAC_CERT_P12_BASE64` | The *Developer ID Application* certificate and its key, exported as a `.p12`, then base64 |
| `MAC_CERT_PASSWORD` | The `.p12`'s password |
| `APPLE_API_KEY_P8` | An App Store Connect API key (the `.p8` file's text), for notarising |
| `APPLE_API_KEY_ID` | That key's ID |
| `APPLE_API_ISSUER` | Its issuer ID |

**Windows**: the plan is the Microsoft Store and SignPath ([`windows-signing.md`](windows-signing.md)), as Azure takes
individuals only in the US and Canada. The workflow can still sign with Azure.

**Windows** (Azure Trusted Signing, which Microsoft now calls Azure Artifact Signing), seven secrets. Set up a
Trusted Signing account and a *public trust* certificate profile in Azure (identity validation takes a few days), and
an app registration (service principal) with the *Trusted Signing Certificate Profile Signer* role on that account:

| Secret | What |
|---|---|
| `AZURE_TENANT_ID` | The app registration's directory (tenant) ID |
| `AZURE_CLIENT_ID` | Its application (client) ID |
| `AZURE_CLIENT_SECRET` | A client secret for it |
| `WIN_SIGN_ENDPOINT` | The account's endpoint, such as `https://eus.codesigning.azure.net/` |
| `WIN_SIGN_ACCOUNT` | The Trusted Signing account's name |
| `WIN_SIGN_PROFILE` | The certificate profile's name |
| `WIN_SIGN_PUBLISHER` | The publisher name on the certificate (the validated organisation or person) |

With them set, the workflow checks that every `.exe` it made has a valid signature before anything is uploaded.
Signing reaches Microsoft's service from the build machine only; the app itself stays offline.

The packaging jobs install with `npm ci --ignore-scripts` and keep no GitHub token, and every packaged app is
started once (its own checks, offscreen) before upload, so its fuses, asar integrity check and macOS hardened
runtime are tried on each platform. Run the workflow by hand on a branch (*Actions › Release › Run workflow*)
to package and sign without publishing: the release step runs only for a tag.

## iPhone

Builds go to TestFlight, which only the testers you add can install (the steps only the owner can do are in
`docs/mobile/PLAN.md` §4). The App Store version changes only when a build is submitted and passes review.

**Xcode Cloud** builds with `packages/ios/Ragstone/ci_scripts/ci_post_clone.sh`, which it runs after cloning: the
page the app serves (`Ragstone/Resources/app/`) is git-ignored, so the script installs Node 24 if need be, then builds
the plugins and the page. Its workflow (which branch or tag starts a build, and the upload to TestFlight) is set up in
App Store Connect, not in the repository.

**From this Mac**, without Xcode Cloud: `npm run build`, then `npm run build -w @ragstone/ios`, then archive and upload
with the Xcode account signed in (`xcodebuild archive -scheme Ragstone -destination 'generic/platform=iOS'
-allowProvisioningUpdates`, then `xcodebuild -exportArchive` with `method` app-store-connect and `destination` upload).
