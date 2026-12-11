# Startup and installer signatures

This check does not publish any releases. It uses the exact files from the [preview 3](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.3) and verifies the fingerprint before running them.

## Linux

The FUSE test opens the AppImage with a local launcher `.desktop` using `gio launch` in a graphical Xvfb session. Requires viewing the actual FUSE assembly, editing and reopening a single 3DM v8, checking an A4 floorplan, and preserving the native Loft registry. Does not use extraction as an alternative or change system protections. This is a test of the launcher and execution, not the specific interface of a file manager.

Ubuntu 22.04 and 24.04 use the `libfuse2` and `libfuse2t64` compatibility packages respectively, as explained in the [AppImage documentation](https://docs.appimage.org/user-guide/troubleshooting/fuse.html). The check also requires accessible `/dev/fuse` and, for the blueprint kernel, the system `libcrypto.so.3`. If the distribution does not offer FUSE, extracting is a different flow; it does not count as a FUSE boot test. Other Linux families require their own tests.

## macOS

Preview 3 is signed **ad hoc** and passes the integrity check of `codesign`, but there is no Developer ID team or notarization ticket attached. The result of `spctl --assess` on the clean Mac is **rejected**. Gatekeeper is not required or should be disabled.

For a notarized edition from outside the App Store:
1. The holder must obtain a [identity Developer ID Application from Apple](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/). No private keys or certificates are published to the repository.
2. Generate the package in an isolated environment, with the hardened runtime and the minimum permissions required. Sign the internal code and check the chain.
3. [Notarize and attach ticket](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution). Verify DMG and app, ticket and Gatekeeper on a clean Mac with the downloaded file. Only verified bytes are distributed.

## Windows

With `Get-AuthenticodeSignature`, both the Preview 3 EXE and the executable it installs give **NotSigned**. SmartScreen has not been modified or spoofed. A trusted Authenticode signature certifies the publisher and protects integrity; it does not guarantee that the warning will go away. [Microsoft: SmartScreen reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

The [Azure Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) public trust does not support individuals based in the EU (eligible organizations do). [SignPath Foundation](https://signpath.org/terms) is a possible path for free projects and would be listed as a signatory. Admission requires that the project and components meet its conditions; it is not assumed. The alternative is a code signing certificate from an authority compatible with the identity of the holder.

A signed candidate would verify the installer and installed executable, the string and timestamp, the clean Windows installation and upgrade, and the warnings observed. Mac or Windows signing is a distribution issue, not a code licensing change.

## Strict verification of a future candidate

The verifiers do not sign or publish anything and do not require credentials. On the clean Mac, with the final DMG already notarized and with the tickets attached to the app and the DMG, you need to pass the SHA-256 and the Team ID of the holder:

```sh
tools/desktop-packaging/verify-mac-distribution.sh Fitxer.dmg SHA256 TEAM_ID
```

On a clean Windows, the final package to be tested is installed first. The verifier checks both executables without running them:

```powershell
./tools/desktop-packaging/verify-windows-distribution.ps1 -Installer Fitxer.exe -InstallerSha256 SHA256 -InstalledExe RutaAlPrograma.exe -PublisherCertSha256 SHA256_DEL_CERTIFICAT
```

The certificate is the signer's, not the timestamp's. Its fingerprint, Team ID, and package hashes must be obtained independently of the files being checked. Passing the checkers is not a substitute for testing a normal installation and update, or observing Gatekeeper and SmartScreen.
