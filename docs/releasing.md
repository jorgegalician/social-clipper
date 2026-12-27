# Releasing

Run `scripts/publish.sh patch` to publish the next bug-fix release. Use `minor` for new features, `major` for a breaking change, or a specific higher version such as `scripts/publish.sh 1.2.3`. Running the command authorizes publication. No job runs on push.

The publisher uses non-merge commit subjects for GitHub and Sparkle notes. If they would mean little to people using the app, write the notes in a text file and add `--notes FILE`. It needs the [build tools](development.md#build), Python 3.11+, an authenticated GitHub CLI with release access, network access, and both signing secrets described below.

**Rehearse without uploading** with `scripts/publish.sh --dry-run patch`.

If a check fails, inspect the printed error and the [release list](https://github.com/jorgegalician/social-clipper/releases). A failed upload may leave a draft. The command never rolls back a public release or silently replaces a draft. Keep versioned downloads available for existing users.

For manual local packaging only, `bash scripts/release.sh 1.0.1 3 notes.txt` writes a DMG and appcast under `build/releases/1.0.1/`.

## Signing secrets

A release needs two secrets from the login Keychain. Keep a backup of each outside this Mac, and never put either in the checkout, the app, a log or a release. The commands below run from the checkout root. `build/Sparkle-2.11.0/bin` exists after the first build.

### Update key

Installed apps accept only updates signed with this Sparkle key. **Never regenerate or replace it.** If it is lost, every user has to install the next version by hand. The certificate below cannot stand in for it. The Keychain account is `local.amiga.SocialClipper`, and the public half is in `scripts/sparkle.sh`.

To back it up, export it, paste the single line into a secure note, then delete the file. The file has no password, so keep it out of cloud storage.

```sh
(umask 077; build/Sparkle-2.11.0/bin/generate_keys --account local.amiga.SocialClipper -x ~/Downloads/SocialClipper-update-key.txt)
```

To restore it, save the line to a file and import it. The second command must print the public key in `scripts/sparkle.sh`. Delete the file afterwards.

```sh
build/Sparkle-2.11.0/bin/generate_keys --account local.amiga.SocialClipper -f ~/Downloads/SocialClipper-update-key.txt
build/Sparkle-2.11.0/bin/generate_keys --account local.amiga.SocialClipper -p
```

### Code signing certificate

Builds are signed with a self-signed certificate named only "Social Clipper". Its SHA-1 is in `scripts/signing.sh`. macOS remembers folder permissions, such as access to the Desktop, for an app signed with the same certificate. An ad-hoc signature changes with every build, so macOS would ask again after each update.

An Apple Development certificate would also be stable, but its name contains the owner's email address, and anyone who downloads the app can read it. `scripts/release.sh` stops if the finished DMG has a different signature, any trace of an Apple Development certificate, or an email address from the Git history or the Keychain's signing identities.

A Mac without the certificate still builds, with an ad-hoc signature, but cannot make a release. Gatekeeper warns about the first launch either way. Only a paid Developer ID and notarization remove that warning.

To back it up, open Keychain Access, find "Social Clipper" under **login > My Certificates**, and choose **File > Export Items**. Save a `.p12` file with a strong password, and keep the password somewhere else. Don't use `security export`, which takes every identity in the Keychain.

To restore it on another Mac, import the `.p12`. macOS asks for its password.

```sh
security import SocialClipper-certificate.p12 -k ~/Library/Keychains/login.keychain-db -T /usr/bin/codesign
security find-identity -p codesigning
```

The list must show the SHA-1 from `scripts/signing.sh`. Leave out `-v`, because it hides self-signed certificates. The first build may ask to use the key. Choose **Always Allow**.

If the certificate is lost, run `scripts/create-certificate.sh` and put the new SHA-1 in `scripts/signing.sh`. Updates still install, because Sparkle checks the update key, but macOS asks each user for permissions once more. The current certificate expires in December 2046.
