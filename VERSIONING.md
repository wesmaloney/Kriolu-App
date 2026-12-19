# Versions

The app has a **version** and a **build number**, shown together in Settings: `Version 0.9.0 (build 201)`.

## Version: MAJOR.MINOR.PATCH
Each part counts up on its own (0.9 → 0.10 → 0.11, never 0.9 → 1.0 by accident).

| Change | Part that goes up | Example |
|---|---|---|
| Big change: a redesign, a new course, a change that needs people to start again, the Play Store launch | **MAJOR**, minor and patch go back to 0 | 0.12.3 → 1.0.0 |
| New feature: a new exercise type, screen or setting | **MINOR**, patch goes back to 0 | 0.9.2 → 0.10.0 |
| Bug fix, wording, small polish | **PATCH** | 0.9.0 → 0.9.1 |

- **1.0.0 is the Play Store launch.** Until then the app stays at 0.x.
- A release with several kinds of change takes the biggest one (a fix plus a new feature is a minor release).
- Content-only changes (new lessons, words, dictionary entries) are a patch, unless they add a whole new section (minor).

## Build number
- It goes up by **exactly one with every release**, whatever kind of change it is, and never goes down.
- It names the website's offline cache (`kriolu-v201`), so phones notice the new release, and it is the Android app's `versionCode`, which Android requires to always go up.

## Where they live
Both are in **`sw.js`**: `APP_VERSION` and `CACHE_NAME`. `stamp-build.js` copies them into `index.html` (it runs on every Netlify deploy), and `android-app/scripts/patch-android.js` writes them into the Android app (versionName and versionCode). Nothing else needs editing.

## For each pull request
1. Pick the kind of change: `patch`, `minor` or `major` (table above).
2. Run **`node bump-version.js patch`** (or `minor` / `major`). It raises the version, adds one to the build and stamps `index.html`.
3. Say the new version in the pull request title or description, e.g. *"0.9.1 (build 202): Back button fix"*.
4. If more commits are added to the same unmerged pull request, the version stays; run `node bump-version.js build` only if a newer build number is needed.
5. Two open pull requests can claim the same number: the one merged second takes the next number before it is merged.

Where people see it:
- **Settings → (bottom)**, website and Android app: `Version 0.9.0 (build 201)`
- The website's "Update available" banner: `You are on 0.9.0 (build 200) · 0.9.1 (build 201) is on the server`
- The Android test app's download page on GitHub (Releases, *Kriolu Android test build: version 0.9.0 (build 201)*)
- Android **Settings → Apps → Kriolu**: version 0.9.0
