# Social Clipper for Mac

Turn a marked section of a DaVinci Resolve interview into a vertical Reel. Review the suggested shots, edit the captions, then send the result back to Resolve on a new timeline.

[Download Social Clipper for Mac](https://github.com/jorgegalician/social-clipper/releases/latest) · [Installation and Resolve setup](#using-the-mac-app)

![The interview keeps playing as captions switch between Bounce, Sticker, Punch, and Typewriter](docs/demo/styles.gif)

Demo footage from [The Joe Rogan Experience #2527 with MrBeast](https://www.youtube.com/watch?v=rTKu9wxEFFo&t=1541s).

## Documentation

- [User guide](docs/guide.md): framing, captions, export and stored files
- [Development](docs/development.md): repository layout and local builds
- [Verification](docs/verification.md): test suites, thresholds and coverage
- [Releasing](docs/releasing.md)

## Using the Mac app

Open the downloaded DMG and drag **Social Clipper.app** to **Applications** and open it there. This build targets Apple silicon on macOS 15 or later. It contains Python, FFmpeg, FFprobe, their libraries and the face helper. Editors do not need Homebrew, Swift, Python or a network connection to load the runtime. The app is ad-hoc signed and has not been notarized by Apple. If macOS cannot verify the developer, review [Apple’s first-launch instructions](https://support.apple.com/en-us/102445) and proceed only if you trust the download.

Install DaVinci Resolve Studio separately. Enable local scripting under **Preferences → System → General**, install the speech model in Extras Download Manager, and open a project on the Edit page. The app uses Resolve's installed scripting module and transcription service. On launch from `/Applications/Social Clipper.app`, it adds the optional Workspace → Scripts launcher for the current account if missing. Restart Resolve if the menu has not refreshed. Existing launchers are left alone.

## Updates

Use **Social Clipper → Check for Updates…** to check manually. Sparkle asks on the second launch whether to check automatically. Users choose when to install an available update. Run the app from Applications after ejecting the DMG. An ad-hoc build may require macOS approval on first launch. Sparkle signatures do not provide Apple notarization.
