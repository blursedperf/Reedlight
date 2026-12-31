# Ragstone on the Mac App Store

Chosen on 2026-12-31, for people who want new versions to arrive by themselves. The download from the website stays. The
Microsoft Store is its counterpart on Windows (`windows-signing.md`).

**Offline, still.** The App Store updates the app; Ragstone takes no part. This copy runs in Apple's sandbox with no network
entitlement (`packages/app/packaging/entitlements.mas.plist`), so macOS refuses every connection too. Never add
`com.apple.security.network.client` or `.server`.

## How it differs

- `process.mas` is true, and `host.store` is `Mac App Store`: no "this copy is old" notice, and Settings › About says the store
  brings new versions.
- It opens only folders the person picks. A bookmark for each is kept in the settings (`folderAccess`, `folder-access.ts`),
  and they are opened again at the start.
- The example trove asks where to go, as the sandbox's own Documents folder is out of sight.
- Its settings are in the sandbox's folder (`~/Library/Containers/io.github.blursedperf.ragstone`), apart from the download's.
- Troves in Ragstone's iCloud folder are not listed by themselves: open them with the folder picker.

## Trying it

```bash
npm run build
cd packages/app && npx electron-builder --config electron-builder.json --publish never --mac mas-dev --arm64
```

macOS stops that copy at once (exit code 137) without a development provisioning profile for this Mac. With no profile, sign it
again without `com.apple.application-identifier` and `com.apple.developer.team-identifier`; the sandbox stays. Then run
`Ragstone.app/Contents/MacOS/Ragstone --smoke`: every check should pass, with `"store": "Mac App Store"` in the report.

## Owner, once

1. In App Store Connect, open Ragstone and add the **macOS** platform. The bundle ID is the iPhone app's, so it is one listing.
2. In Xcode › Settings › Accounts › Manage Certificates, add **Apple Distribution** and **Mac Installer Distribution**.
3. On Apple's developer website, make a **Mac App Store Connect** provisioning profile for `io.github.blursedperf.ragstone`.
4. Test through TestFlight for Mac before review: pick a trove, quit, and open Ragstone again.
