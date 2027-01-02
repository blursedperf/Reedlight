# Download and install

Ragstone is free, for macOS, Windows and Linux. It needs no account and never connects to the
internet.

::: danger Coming from Reedlight?
Ragstone is Reedlight's new name, and it starts fresh. Read [Moving from Reedlight](/upgrading) first, and unlock your
locked notes in Reedlight: Ragstone cannot open them.
:::

::: warning Ragstone is in alpha
This is an early version, and it changes quickly: features may move, change or break between releases. Your
notes are ordinary files that other apps can open, but keep a backup of them. If something goes wrong,
please [report it on GitHub](https://github.com/blursedperf/ragstone/issues).
:::

::: warning Using iCloud Drive for your trove?
Set your trove folder to **Keep Downloaded** on **every device** (Finder on macOS: right-click → **Keep
Downloaded**; Files on iPhone/iPad: long-press → **Keep Downloaded**) so iCloud does not remove the copies on
your device to save space. See the [iCloud Drive guide](./guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive).
:::

<DownloadButtons />

## macOS

1. Download the `.dmg` for your Mac: **Apple Silicon** for a Mac with an M1 chip or later, **Intel** for older Macs.
   (Not sure? Apple menu → About This Mac: it says *Chip* for Apple Silicon and *Processor* for Intel.)
2. Open the `.dmg` and drag **Ragstone** into **Applications**.
3. Open Ragstone from Applications. It is signed and notarised by Apple, so it opens like any other app.

   ::: details An older version (0.26.3 or earlier) will not open?
   Versions before 0.26.4 were not notarised, so macOS refuses them the first time. Download the latest version
   instead, or click **Done** on the warning, then **Open Anyway** in System Settings → Privacy & Security.
   :::

## Windows

1. Download the installer for your PC: **Windows** for most PCs (x64), **Windows on ARM** for an ARM PC such as one
   with a Snapdragon chip. (Not sure? Settings → System → About: *System type* says *x64-based* or *ARM-based*.)
2. Open the `.exe`. Ragstone installs for your Windows account, with no administrator needed, and opens. It is in
   the Start menu and on the desktop from then on.

   ::: details Windows says it "protected your PC"?
   Ragstone isn't code-signed for Windows yet, so SmartScreen warns about it the first time. Choose **More info**,
   then **Run anyway**. You can check the download first: see [Checking a download](#checking-a-download).
   :::

Ragstone works on Windows 10 and 11. To remove it: Settings → Apps → Installed apps → Ragstone → Uninstall. Your
notes stay in your troves, and your settings stay in `%APPDATA%\Ragstone`.

## Linux

Pick the package for your system. Each comes for ordinary PCs (x86-64) and for ARM (arm64).

| System | Download | Install |
|---|---|---|
| Any distribution | AppImage | `chmod +x Ragstone-*.AppImage`, then run it |
| Debian, Ubuntu, Mint | `.deb` | `sudo apt install ./Ragstone-*.deb` |
| Arch, Omarchy | `.pacman` | `sudo pacman -U Ragstone-*.pacman` |

## iPhone and iPad

- **iPhone (and iPad via iPhone mode)**: available in testing through Apple's **TestFlight** app (requires iOS 17 or later). It runs the same Ragstone engine and built-in plugins as the desktop app, with a full-screen touch Jetty, touch-friendly table handles, pinch-to-zoom PDFs, and native sideways scrolling on embedded databases. Troves stay in sync with your Mac through [iCloud Drive](./guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive).

## Checking a download

Every release lists SHA-256 checksums in `SHA256SUMS.txt` (under *Other downloads* above), and the installers are
built by GitHub Actions straight from the source, with build attestations. To check a file on macOS or Linux:

```bash
shasum -a 256 Ragstone-*.dmg      # macOS; on Linux: sha256sum Ragstone-*.AppImage
# then compare with the line for that file in SHA256SUMS.txt
```

On Windows, in PowerShell:

```powershell
Get-FileHash .\Ragstone-*-win-x64.exe   # compare the Hash with the line for that file in SHA256SUMS.txt
```

## Updating

Download the new version and install it over the old one. Your notes are in your own folder and your settings are
kept. Ragstone does not check for updates, because it never goes online. Check the
[releases page](https://github.com/blursedperf/ragstone/releases) or this site for new versions.
