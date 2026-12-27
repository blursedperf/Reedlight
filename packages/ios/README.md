# Reedlight for iPhone

The iOS app is a thin native shell (Swift, one `WKWebView`) around the same renderer the desktop app uses. The
plan and its progress are in [docs/mobile/PLAN.md](../../docs/mobile/PLAN.md); decisions are in
[docs/mobile/decisions.md](../../docs/mobile/decisions.md).

| Path | What it is |
|---|---|
| `src/boot.ts` | The page's first script: installs `window.reedlight`, then loads `/renderer.js` |
| `src/start.ts` | The boot order (host info, the trove, the bridge, then the renderer) |
| `src/host.ts` | `window.reedlight` over `webkit.messageHandlers.reedlight`, native events, base64 for bytes |
| `build.mjs` | Builds the page into `Reedlight/Resources/app/` (git-ignored) for Safari 17 |
| `Reedlight/Reedlight.xcodeproj` | The Xcode project (iPhone only for the first App Store release, iOS 17 and later; an iPad runs it as an iPhone app; no Swift packages) |
| `Reedlight/App/` | App and scene, `PageViewController` (the one `WKWebView`), the Debug-only console relay |
| `Reedlight/Scheme/` | `AppFiles` (what each `reedlight://app/` URL answers) and `ReedlightSchemeHandler` |
| `Reedlight/Bridge/` | `Channels` (the answer for each channel) and `Bridge` (the message handler, events to the page) |
| `Reedlight/Trove/` | `TroveFS` (the trove on disk, every `fs:*` call) and `Troves` (folder bookmarks, the recent list, the example) |
| `Reedlight/Lockdown/` | The offline content rule list, the script that removes WebRTC, and the navigation and UI delegate |
| `ReedlightTests/` | XCTests: paths, routes and headers; channels; the trove on disk; bookmarks and the recent list |

```bash
npm run build                 # from the repository root: the plugins and the desktop app
npm run build -w @reedlight/ios   # the iOS page, into packages/ios/Reedlight/Resources/app/
npm test -w @reedlight/ios        # unit tests for src/, then the iOS build
npm run build:xcode -w @reedlight/ios   # macOS: the page, then the app for the simulator (Reedlight/build/)
npm run test:xcode -w @reedlight/ios    # macOS: the XCTests on a simulator (REEDLIGHT_SIMULATOR, default "iPhone 17"),
                                    # the page's smoke checks in WebKit among them, in an iPad-sized window and
                                    # an iPhone-sized one (about 3 min)
npm run test:unit -w @reedlight/ios     # macOS: the same without the smoke checks (about 1 min), as CI runs them
npm run shots:ios -w @reedlight/ios     # macOS: the iPhone's screenshots, compared with test/visual/ios/
                                    # (after a change on purpose: node ../../scripts/shots-diff.mjs
                                    #  Reedlight/build/shots --platform ios --update)
```

The app icon is rendered from `docs/design/app-icon-source.png` (drawn from `app-icon.svg`), with the desktop icon, by `scripts/app-icon.swift`:
full-bleed and opaque here (iOS rounds the corners itself; App Store icons must have no alpha). From the repo root:

```bash
swift scripts/app-icon.swift docs/design/app-icon-source.png \
  packages/ios/Reedlight/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png packages/app/packaging/icon.png 0,0,1024
```

Two more images come from the same source, each by its own script (the command is at the top of each):

- the Windows icon, which fills its square edge to edge: `scripts/app-icon-windows.swift` →
  `packages/app/packaging/icon-win.png`;
- the App Store's header and search-results images: `packages/ios/scripts/store-header.swift`, from the icon and
  an iPhone screenshot.

To try it, open `Reedlight/Reedlight.xcodeproj` in Xcode after `npm run build -w @reedlight/ios`, pick a simulator and
run. For a device, pick a signing team first. In Debug builds the page's console errors reach the system log as
`[page] …`, and Safari's Web Inspector can attach (Develop menu).

## What the shell serves and answers

**`reedlight://app/`**, from `Resources/app/`: `index.html` (with `renderer/csp.txt` as its
`Content-Security-Policy` header) and everything else under `renderer/`; `plugins/<id>/<file>` from `plugins/`;
`vault/<path>` from the open trove (pictures, PDFs, media and captions only), with byte ranges (206, 416) and
HEAD, sent in pieces so a recording is never held in memory whole.

**Messages** arrive as `{ channel, args }`; the reply is the answer, or an error for a channel it does not know.
Bytes are base64 strings.

| Channel | Arguments | Answer |
|---|---|---|
| `host:info` | | `{ platform: 'ios', appVersion, formFactor: 'phone' \| 'tablet', vault: { path, name } \| null }` |
| `fs:*` | as desktop (`packages/app/src/main/main.ts`) | as desktop; `fs:readBinary` answers base64, `fs:writeBinary` takes it |
| `app:recent` | | `[{ path, name, time, missing?, current? }]`; `path` is where the folder is, in words ("iCloud Drive/Law") |
| `app:chooseVault` | `create`, `layout`, the Generic planks as JSON (or null) | true once a folder is picked and opened (the page reloads), false if cancelled |
| `app:openVault` / `app:forgetVault` | `path` from the recent list | true if it opened (the page reloads) / nothing |
| `app:openExample` | | where the example is: copied into the app's Documents once, then opened |
| `app:getConfig` / `app:setConfig` | — / `patch` | the settings object (kept in `UserDefaults`) / nothing |
| `spell:dictionary` | `lang` (`en-AU`, `en-GB`, `en-US` only) | `{ aff, dic }` from `dictionaries/<lang>/index.*`, or null |
| `app:notices` | | the text of `THIRD_PARTY_NOTICES.txt` |
| `plugins:list` | | `[{ manifest, source: 'builtin', hasStyles }]` for each folder in `plugins/` |
| `pdf:asset` | `kind` (`standard_fonts` or `cmaps`), `name` | base64 of `pdfjs/<kind>/<name>` |
| `clipboard:readText` / `clipboard:writeText` | — / `text` | `UIPasteboard` text / nothing |
| `app:quit-ready` | `token` | nothing (the page has saved; end the background task) |

**Events**: native calls `window.__reedlightNative.emit(name, payload)` for `fs:events` (`[{ path, stat }]`),
`app:system-lock`, and `app:before-quit` (payload: a token the page sends back with `app:quit-ready`).

In Debug builds, the launch argument `-openExample` opens the example trove at start, for simulator runs.
