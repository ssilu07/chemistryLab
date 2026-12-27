# Lab Craft - Android App

Interactive chemistry lab simulator for Android featuring a full periodic table, 2D & 3D lab experiments, chemical reactions, daily puzzles, quizzes, and achievements.

- **App Name:** Lab Craft
- **Package ID:** `com.royals.labcraft`
- **Version:** `v2.10.0` (`versionCode 23`)
- **Play Store:** https://play.google.com/store/apps/details?id=com.royals.labcraft

## Requirements & SDK Configuration

- **Android Studio:** Ladybug (2024.2) or newer
- **Android Gradle Plugin:** `8.7.0`
- **Kotlin:** `1.9.24`
- **compileSdk:** `36`
- **targetSdk:** `36`
- **minSdk:** `24` (Android 7.0+)
- **JDK:** 17+

## Project Structure

```text
ChemistryLab/
├── build.gradle                      # Root build config (AGP 8.7.0, Kotlin 1.9.24)
├── settings.gradle                   # Project settings
├── gradle.properties                 # Gradle settings
├── gradle/wrapper/                   # Gradle wrapper
├── README.md                         # This file
├── package.json                      # Web JSX precompilation script (esbuild)
├── web/
│   └── src/
│       └── app.jsx                   # Lab Craft React/JSX source (compiled to app.bundle.js)
└── app/
    ├── build.gradle                  # App build config, AdMob & Billing deps
    ├── proguard-rules.pro            # ProGuard/R8 rules
    └── src/main/
        ├── AndroidManifest.xml
        ├── java/com/royals/labcraft/
        │   ├── MainActivity.kt       # Main activity hosting WebView, Ads & Billing bridge
        │   └── BillingManager.kt     # Google Play Billing (Pro monthly & lifetime)
        ├── assets/
        │   ├── index.html            # WebView shell loading vendor libs + app.bundle.js
        │   ├── app.bundle.js         # Precompiled & minified Lab Craft JS bundle
        │   └── vendor/               # Locally bundled offline libraries
        │       ├── react.production.min.js
        │       ├── react-dom.production.min.js
        │       └── three.min.js
        └── res/
            ├── drawable/             # Vector drawables
            ├── values/               # Colors, strings, themes
            └── mipmap-*/             # App icons
```

## How It Works

The app hosts a self-contained **WebView** application loaded from `app/src/main/assets/index.html`.

All frontend runtime dependencies are **bundled locally** under `app/src/main/assets/vendor/` so the app works completely offline with no CDN required:
- `react.production.min.js`
- `react-dom.production.min.js`
- `three.min.js`

JSX in `web/src/app.jsx` is precompiled at build time into `app/src/main/assets/app.bundle.js` using `esbuild` (no runtime Babel compiler is shipped in the APK).

### Rebuilding Web Assets

After editing `web/src/app.jsx`:
```powershell
npm install
npm run build:web
```
This outputs the minified bundle to `app/src/main/assets/app.bundle.js`. GitHub Actions runs this automatically before building the Android release artifacts.

### Monetization & Native Integrations

- **AdMob:** `com.google.android.gms:play-services-ads:23.6.0` (test ad unit IDs in `debug`, production IDs in `release`)
- **Google Play Billing:** `com.android.billingclient:billing:8.3.0` (`labcraft_pro_monthly` subscription and `labcraft_pro_lifetime` one-time purchase)

## Setup & Running in Android Studio

1. Open Android Studio and choose **File > Open**, then select this project directory.
2. Wait for Gradle sync to complete.
3. Connect an Android device via USB (with USB Debugging enabled) or start an emulator (API 24+).
4. Click **Run** (`Shift+F10`) to install and launch the app.

## Building & Releasing

### Debug APK (via Android Studio)
- Go to **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
- Output: `app/build/outputs/apk/debug/app-debug.apk`.

### Automated Build & Release (CI/CD)

#### Method 1: GitHub Actions
1. **Automatic via Git Tag:**
   ```bash
   git tag v2.10.0
   git push origin v2.10.0
   ```
   GitHub Actions builds signed `.apk` and `.aab` artifacts and attaches them to a GitHub Release.
2. **Manual Trigger:**
   - Open the repository **Actions** tab, select **Build & Release Android App**, and click **Run workflow**.

To configure signing secrets in GitHub Actions:
```powershell
.\scripts\export-keystore-secret.ps1 -KeystorePath "<path-to-your-keystore.jks>"
```
Add `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, and `KEY_PASSWORD` under repository **Settings > Secrets and variables > Actions**.

For local release signing, set those four values either as environment variables or in a gitignored `keystore.properties` (or `local.properties`) file in the project root:
```properties
KEYSTORE_FILE=<path-to-your-keystore.jks>
KEYSTORE_PASSWORD=<your-keystore-password>
KEY_ALIAS=<your-key-alias>
KEY_PASSWORD=<your-key-password>
```
Debug builds work without release signing credentials. If release credentials are not provided, the release build will log a warning and remain unsigned.

#### Method 2: Local Release Script
- Double-click [release.bat](file:///d:/htmlgames/ChemistryLab/release.bat), or run in PowerShell:
  ```powershell
  .\scripts\release.ps1
  # Or with an automatic bump:
  .\scripts\release.ps1 -Bump minor
  ```
The script increments `versionCode` and `versionName` in `app/build.gradle`, compiles and signs both Release APK and Release AAB, packages outputs into `release-outputs/v<version>/`, generates SHA256 checksums, commits, tags, and pushes to GitHub.

## Features

- Full interactive Periodic Table (118 elements) with mnemonic tricks & quizzes
- 2D & 3D Chemistry Lab simulators powered by Three.js
- Chemical reactions with equations, pH scale, temperature, and safety warnings
- Bunsen burner, hints, experiment log, and Discovery Codex
- Daily CHEMLE mystery element puzzle with streaks & emoji share cards
- Mega FX Studio (Elephant Toothpaste, Luminol Glow, Thermite, and more)
- Quest challenges, Lab Case Files, achievements, and sound effects

## Troubleshooting

- **App shows a blank screen:** Ensure Android System WebView is enabled and up to date on the device.
- **Gradle sync fails:** Use Android Studio Ladybug (2024.2)+ with JDK 17+, then run **File > Invalidate Caches and Restart**.
- **Build fails:** Verify that Android SDK `36` is installed in the SDK Manager.
