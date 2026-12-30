# Code signing policy

This page says who can sign Ragstone's installers, and what a signature on one tells you.

## Windows

The Windows installers on this website and on GitHub **are not signed yet**. We are applying to SignPath Foundation, which
signs open-source software for free. If it accepts Ragstone, this page will say so, and Windows will show
*SignPath Foundation* as the publisher.

Until then, you can [check a download](/download#checking-a-download) against its checksum.

## macOS

The Mac app is signed with an Apple Developer ID and notarised by Apple.

## How a release is made

- Every installer is built by GitHub Actions from the public
  [source code](https://github.com/blursedperf/ragstone), never on someone's own computer.
- Changes reach the released code only through a pull request, after the automatic tests pass.
- Only files built from Ragstone's own source are signed as Ragstone. Libraries by others are included under
  their own licences (Settings › About › Show licences), and are not signed as our work.
- Each release lists its checksums, and GitHub records which source each file was built from.

## Who does what

| Role | Who |
|---|---|
| Writes and reviews changes | [blursedperf](https://github.com/blursedperf) |
| Approves each signing | [blursedperf](https://github.com/blursedperf) |

The accounts used for this need two-factor sign-in.

## Privacy

Ragstone sends no information to anyone: it makes no network connections. See the [privacy policy](/privacy).

## Reporting a problem

If a signed file looks wrong, or you got one from somewhere other than this website, GitHub or the Microsoft Store,
please [report it](https://github.com/blursedperf/ragstone/blob/master/SECURITY.md).
