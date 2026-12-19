// Applies the few changes this app needs to the Android project that `cap add android` generates:
//  - microphone permission (Speaking exercises and Talk record the learner's voice)
//  - permission to ask for on-time (exact) reminder alarms
//  - the app's own icon instead of Capacitor's
// Safe to run again.
const fs = require('fs');
const path = require('path');

const res = path.resolve(__dirname, '..', 'android', 'app', 'src', 'main');
const manifestPath = path.join(res, 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) throw new Error('Run "cap add android" first: ' + manifestPath + ' not found');

let xml = fs.readFileSync(manifestPath, 'utf8');
const add = [
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  // Daily reminders at the time the learner chose. Android 12+ only lets an app set an exact alarm when it declares this and
  // the person allows it (Settings, Apps, Kriolu, Alarms & reminders; the app's Settings has a button that opens it).
  // Without it Android may hold a reminder back to save battery.
  '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />',
];
for (const line of add) {
  const key = line.match(/android:name="([^"]+)"/)[1];
  if (!xml.includes(key)) xml = xml.replace('</manifest>', '    ' + line + '\n</manifest>');
}
if (!xml.includes('usesCleartextTraffic')) xml = xml.replace('<application', '<application\n        android:usesCleartextTraffic="false"');
fs.writeFileSync(manifestPath, xml);

// Icons: use the app icon at every density (Android scales it); the adaptive-icon files would still show Capacitor's logo
const icon = path.resolve(__dirname, '..', '..', 'icon-192.png');
const resDir = path.join(res, 'res');
fs.rmSync(path.join(resDir, 'mipmap-anydpi-v26'), { recursive: true, force: true });
for (const d of fs.readdirSync(resDir).filter((x) => x.startsWith('mipmap-'))) {
  for (const f of ['ic_launcher.png', 'ic_launcher_round.png']) fs.copyFileSync(icon, path.join(resDir, d, f));
  fs.rmSync(path.join(resDir, d, 'ic_launcher_foreground.png'), { force: true });
}

// Small white icon for reminder notifications (Android draws notification icons as a single colour)
const drawable = path.join(resDir, 'drawable');
fs.mkdirSync(drawable, { recursive: true });
fs.writeFileSync(path.join(drawable, 'ic_stat_kriolu.xml'), `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#FFFFFF" android:pathData="M2,9 C5,5 8,5 12,9 C16,13 19,13 22,9 L22,12 C19,16 16,16 12,12 C8,8 5,8 2,12 Z" />
    <path android:fillColor="#FFFFFF" android:pathData="M2,15 C5,11 8,11 12,15 C16,19 19,19 22,15 L22,18 C19,22 16,22 12,18 C8,14 5,14 2,18 Z" />
</vector>
`);

// Sign the debug build with ~/.android/debug.keystore (the workflow puts the fixed key there), spelled out here so it
// does not depend on Android's defaults
const gradlePath = path.resolve(__dirname, '..', 'android', 'app', 'build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');
if (!gradle.includes('KRIOLU_DEBUG_SIGNING')) {
  gradle = gradle.replace(/android\s*\{/, `android {
    // KRIOLU_DEBUG_SIGNING
    signingConfigs {
        debug {
            storeFile file("\${System.getProperty('user.home')}/.android/debug.keystore")
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }`);
  fs.writeFileSync(gradlePath, gradle);
}
console.log('patch-android: manifest, icons and signing updated');
