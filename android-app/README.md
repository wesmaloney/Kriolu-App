# Kriolu for Android (test build)

The same web app as the website, packed into an Android app with [Capacitor](https://capacitorjs.com). It is for trying
the app on a phone; there is no Play Store version. The website is not affected by anything in this folder.

## Getting the app on a phone

1. Open the repository on GitHub, **Releases**, release **Kriolu Android test build: version …** (`android-test`).
   The newest build is always there. (Or: **Actions**, **Android test build**, the run, **Artifacts**.)
2. On the phone, download `kriolu-test.apk` and open it. Android asks once to allow installs from the browser; allow it.
3. Open **Kriolu**. The first time it uses the microphone, allow it.

To build again without changing code: **Actions**, **Android test build**, **Run workflow**.

Only builds of `main` (and manual runs) replace the published app; a pull request's branch is built as a check only.
The app's version and build number come from `sw.js` (see `VERSIONING.md` at the top of the repository).

### Updating over an installed copy
Android only installs an update over an installed app when both were signed with the same key. Add a repository secret
`ANDROID_DEBUG_KEYSTORE_BASE64` once (the commands are at the top of `.github/workflows/android-debug.yml`); every later
build then updates in place. Without it each build has a random key, so uninstall the old app first (progress is stored in
the app, so it would be lost; use Settings, Backup first).

## How it differs from the website
- The pages are inside the app. They call the site's server functions (tutor, listening, voice) by full address
  (`SITE_URL` in `index.html`), which allow the app's origins (`https://localhost`, `capacitor://localhost`).
  Set `ALLOW_APP_ORIGINS=false` in Netlify to switch that off.
- Android's web view has no built-in speech recognizer, so Speaking exercises and "Say it about you" record the voice and
  send it to the same Kriolu listening service the website uses. The Portuguese course has no such service yet, so
  there the microphone exercises are skipped in the app.
- No service worker: the app is updated by installing a newer app file, not by the website's update check.

## Store version
`npm run android:store` prepares the same app for the Play Store: it leaves out the API key box, the voice-server address
and the technical details in Settings. The website and the test build keep them. No store version is built or published yet.

## Building locally
`cd android-app && npm ci && npm run android:init`, then open `android-app/android` in Android Studio (JDK 21).
The generated `android/` and `www/` folders are not committed.

## Testing Android's Back button

`node scripts/back-test.js kriolu-test.apk shots` installs the app on a running emulator (or a phone plugged in with USB
debugging), presses Android's own Back button and checks where each press goes. It removes any installed Kriolu first, so
don't run it on a phone whose progress you want to keep. Every Android build on GitHub runs it on Android 11, 14, 15 and 16.
