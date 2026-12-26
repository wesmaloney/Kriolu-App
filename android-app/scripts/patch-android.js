// Applies the few changes this app needs to the Android project that `cap add android` generates:
//  - microphone permission (Speaking exercises and Talk record the learner's voice)
//  - permission to ask for on-time (exact) reminder alarms
//  - the keyboard pushes the page up instead of covering the text box (manifest setting + MainActivity)
//  - "save to this phone" for the progress backup (native/SaveFilePlugin.java)
//  - status bar and navigation button strips coloured to match the page (native/KrioluBarsPlugin.java)
//  - the app's own icon instead of Capacitor's (adaptive, so every phone's icon shape fits it) and the opening splash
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
// The keyboard must push the page up, not cover the box being typed in (Android 14 and older do it from this setting;
// Android 15 and newer need the MainActivity below)
if (!xml.includes('windowSoftInputMode')) xml = xml.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:windowSoftInputMode="adjustResize"');
fs.writeFileSync(manifestPath, xml);

// Android 15 and newer draw every app edge to edge, and the keyboard no longer shrinks the app: it slides over the page,
// covering the text box being typed in. Capacitor keeps the page clear of the status and navigation bars, but not of the
// keyboard. This replaces Capacitor's rule with one that also keeps the page above the keyboard.
const javaRoot = path.join(res, 'java');
const findMain = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findMain(f); if (r) return r; } else if (e.name === 'MainActivity.java') return f;
  }
  return null;
};
const mainPath = findMain(javaRoot);
if (!mainPath) throw new Error('MainActivity.java not found under ' + javaRoot);
const pkg = (fs.readFileSync(mainPath, 'utf8').match(/^package\s+([\w.]+);/m) || [])[1];
if (!pkg) throw new Error('No package line in ' + mainPath);
fs.writeFileSync(mainPath, `package ${pkg};

import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

// Written by scripts/patch-android.js (KRIOLU_KEYBOARD): keeps the page clear of the system bars AND of the keyboard
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SaveFilePlugin.class);   // must come before super.onCreate
        registerPlugin(KrioluBarsPlugin.class);
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM || getBridge() == null) return;
        // Same test as Capacitor's "auto": only when the app is really drawn edge to edge
        TypedValue value = new TypedValue();
        boolean optedOut = getTheme().resolveAttribute(android.R.attr.windowOptOutEdgeToEdgeEnforcement, value, true) && value.data != 0;
        if (optedOut) return;
        WebView webView = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(webView, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
            mlp.leftMargin = bars.left;
            mlp.topMargin = bars.top;
            mlp.rightMargin = bars.right;
            mlp.bottomMargin = Math.max(bars.bottom, ime.bottom);
            v.setLayoutParams(mlp);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(webView);
    }
}
`);

// The app's own small plugins: "Save to this phone" for the progress backup (Capacitor has none that saves where the person
// chooses), and the colours behind the status bar and navigation buttons
for (const f of ['SaveFilePlugin.java', 'KrioluBarsPlugin.java']) {
  fs.writeFileSync(path.join(path.dirname(mainPath), f),
    fs.readFileSync(path.resolve(__dirname, '..', 'native', f), 'utf8').replace(/^package\s+[\w.]+;/m, `package ${pkg};`));
}

// Icons: use the app icon at every density (Android scales it). Android 8 and newer crop the icon to the phone's own shape,
// so they get an adaptive icon: Sôr António's portrait in the middle, the ocean and waves filling the shape behind him.
const icon = path.resolve(__dirname, '..', '..', 'icon-192.png');
const icons = path.resolve(__dirname, '..', 'icons');
const resDir = path.join(res, 'res');
for (const d of fs.readdirSync(resDir).filter((x) => x.startsWith('mipmap-') && !x.includes('anydpi'))) {
  for (const f of ['ic_launcher.png', 'ic_launcher_round.png']) fs.copyFileSync(icon, path.join(resDir, d, f));
  fs.rmSync(path.join(resDir, d, 'ic_launcher_foreground.png'), { force: true });
}
const layers = path.join(resDir, 'mipmap-xxxhdpi'), adaptive = path.join(resDir, 'mipmap-anydpi-v26');
fs.mkdirSync(layers, { recursive: true });
fs.mkdirSync(adaptive, { recursive: true });
fs.copyFileSync(path.join(icons, 'ic_launcher_foreground.png'), path.join(layers, 'ic_launcher_foreground.png'));
fs.copyFileSync(path.join(icons, 'ic_launcher_background.png'), path.join(layers, 'ic_launcher_backdrop.png'));
for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  fs.writeFileSync(path.join(adaptive, f), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_backdrop" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`);
}

// Splash: his portrait on the ocean colour while Android starts the app; the page's own splash (the painted beach) carries
// on from there and fades into Home. Android 12 and newer read the two windowSplashScreen lines, older ones the drawable.
fs.mkdirSync(path.join(resDir, 'drawable'), { recursive: true });
fs.writeFileSync(path.join(resDir, 'drawable', 'kriolu_splash.xml'), `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item><shape android:shape="rectangle"><solid android:color="#0A4D68" /></shape></item>
    <item><bitmap android:gravity="center" android:src="@mipmap/ic_launcher_foreground" /></item>
</layer-list>
`);
const stylesPath = path.join(resDir, 'values', 'styles.xml');
let styles = fs.readFileSync(stylesPath, 'utf8');
if (!styles.includes('kriolu_splash')) {
  const next = styles.replace(/(<style name="AppTheme\.NoActionBarLaunch"[^>]*>)[\s\S]*?(<\/style>)/, `$1
        <item name="android:background">@drawable/kriolu_splash</item>
        <item name="windowSplashScreenBackground">#0A4D68</item>
        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    $2`);
  if (next === styles) throw new Error('No AppTheme.NoActionBarLaunch style in ' + stylesPath);
  fs.writeFileSync(stylesPath, next);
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

// The app's version as Android shows it (Settings, Apps, Kriolu): versionName is the app's version (APP_VERSION in sw.js,
// e.g. 0.9.0) and versionCode its build number (CACHE_NAME kriolu-v201 → 201), which Android needs to always go up
const swText = fs.readFileSync(path.resolve(__dirname, '..', '..', 'sw.js'), 'utf8');
const buildNo = (swText.match(/CACHE_NAME\s*=\s*'kriolu-v(\d+)'/) || [])[1];
const versionName = (swText.match(/APP_VERSION\s*=\s*'(\d+\.\d+\.\d+)'/) || [])[1];
if (!buildNo || !versionName) throw new Error('sw.js needs APP_VERSION (1.2.3) and CACHE_NAME (kriolu-vNNN)');
gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode ' + Number(buildNo)).replace(/versionName\s+"[^"]*"/, 'versionName "' + versionName + '"');
fs.writeFileSync(gradlePath, gradle);
console.log('patch-android: version ' + versionName + ' (build ' + buildNo + ')');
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
console.log('patch-android: manifest, keyboard, icons, splash and signing updated');
