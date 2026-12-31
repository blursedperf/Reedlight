# Security

## Reporting a problem

Please report a security problem privately, not in a public issue: on GitHub, open this repository's **Security** tab and
choose **Report a vulnerability**. Say which version and system you use, and how to make the problem happen. Please don't
send real notes or client information; a made-up example is enough.

## Which versions get fixes

Only the latest release. Ragstone never goes online, so it cannot update itself or tell you about a new version: check
the [download page](https://blursedperf.github.io/ragstone/download). A desktop copy more than 45 days old says so when
it starts.

Ragstone is built on Electron, which includes the Chromium browser engine. The aim is to release Electron's security
fixes within 7 days.

## What Ragstone protects, and what it doesn't

- The app blocks every network request, from itself and from plugins.
- Notes and attachments you encrypt are encrypted on disk, even while Ragstone is unlocked. Other files, and the names of files and
  folders, are not: use your computer's disk encryption too (BitLocker or FileVault).
- Plugins kept in a trove run only after you approve them. One you approve can read and change every note in that trove.
- Someone who can run programs as you while Ragstone is unlocked can read what you can.

How it works: [offline guarantees](PLAN.md#offline-guarantees) and [locking](docs/jetty/locking.md).

## Checking a download

Each release has SHA-256 checksums and a build attestation: `gh attestation verify <file> --repo blursedperf/ragstone`.
The macOS app is signed and notarised. The Windows installer is not signed yet.
