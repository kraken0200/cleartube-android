# ClearTube

**Ad-free, deeply customizable YouTube, YouTube Music, and Twitch — with Live DVR rewind, real-time chat, and zero login required.**

Built for **Android phones/tablets**, **Apple iPhone/iPad (`.ipa`)**, **Google TV / Android TV (including Onn 4K)**, **Amazon Fire TV / Firestick**, and **Windows PC**.

![Platform](https://img.shields.io/badge/Platform-Android%20%7C%20iOS%20%7C%20TV%20%7C%20Windows-ff4558?style=flat-square)
![Ad-Free](https://img.shields.io/badge/Ads-Blocked-22c55e?style=flat-square)
![Account](https://img.shields.io/badge/Login-Not%20Required-5b8cff?style=flat-square)
![Twitch](https://img.shields.io/badge/Twitch-Live%20%2B%20VODs%20%2B%20Chat-9147ff?style=flat-square)

---

## Downloads

Pick the version for your device from the latest automated release (**[Releases Page](https://github.com/kraken0200/cleartube-android/releases)**):

| Device | Direct Download |
| :--- | :--- |
| **Android Phone / Tablet** | [ClearTube-Android.apk](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Android.apk) |
| **Apple iPhone / iPad (Unsigned `.ipa`)** | [ClearTube-iOS-Unsigned.ipa](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-iOS-Unsigned.ipa) |
| **Google TV / Android TV / Onn Stick** | [ClearTube-GoogleTV.apk](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-GoogleTV.apk) |
| **Amazon Fire TV / Firestick** | [ClearTube-Firestick.apk](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Firestick.apk) |
| **Windows PC (Installer)** | [ClearTube-Windows-Setup.exe](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Setup.exe) |
| **Windows PC (Portable)** | [ClearTube-Windows-Portable.exe](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Portable.exe) |

> **Tip for TV users:** Paste either TV link into [go.aftvnews.com](https://go.aftvnews.com) to generate a short numeric code for the **Downloader** app.

---

## Features

- **Zero Ads & SponsorBlock Auto-Skip** — Clean direct playback with optional automatic skipping of Sponsor, Self-Promo, Intro, and Outro segments.
- **YouTube + Shorts + Live Streams** — Personalized local **`For You`** recommendations, search autocomplete, search history, Watch Later, Watch History, and Up Next.
- **Rewindable Live Streams (DVR)** — Rewind live YouTube & Twitch streams with **`-10s` / `-30s` / `+10s`** controls and a clickable **`● LIVE` / `GO LIVE`** pill.
- **YouTube Music (All Versions)** — Search every edition: *Original*, *Ultimate / Extended*, *Slowed + Reverb*, *Sped Up*, *Instrumental*, and *Remix*. Includes Liked Songs, History, Shuffle/Repeat, auto-skip, and a full **Now Playing** screen.
- **Twitch Live Add-On (Built-In Ad Filter)** — Infinite category-chaining browse, Top Categories, one-tap **`+ Follow`**, live/offline status checks, client-side HLS ad stripping, and **real-time anonymous Twitch Live Chat** (no login needed).
- **Google TV & Firestick Remote Optimization** — True 10-foot **D-pad spatial navigation**, bold focus rings, native Leanback TV launcher banner, Firestick media key support, and **Eco / Low-RAM Mode** (`18 MB` HLS buffer) for older sticks.
- **Customization Studio** — 6 built-in themes (`Obsidian`, `AMOLED Ink`, `Midnight`, `Catppuccin`, `Nord`, `Daylight`) plus **Data Saver / Eco Mode**.

---

## How to Install

### Android Phone / Tablet
1. Tap **[ClearTube-Android.apk](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Android.apk)** above to download.
2. Open the downloaded file and allow **Install unknown apps** if prompted.
3. Launch **ClearTube** — no sign-in required.

### Google TV / Onn 4K Stick
1. Install **Downloader** (by AFTVnews) from the Google Play Store.
2. Enable Developer Options: **Settings → System → About → tap *Android TV OS build* 7 times**.
3. Go to **Settings → Apps → Special app access → Install unknown apps → Downloader** and turn it **ON**.
4. Open **Downloader**, enter:
   ```
   https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-GoogleTV.apk
   ```
5. Click **Install** — **ClearTube TV** appears right on your TV's home app row!

### Amazon Fire TV / Firestick
1. Install **Downloader** (by AFTVnews) from the Amazon Appstore.
2. Turn on **Install unknown apps → Downloader: ON** under **Settings → My Fire TV → Developer Options**.
3. Open **Downloader**, enter:
   ```
   https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Firestick.apk
   ```
4. Click **Install** and launch **ClearTube TV**!

### Apple iPhone / iPad (`.ipa` Sideload)
1. Download **[ClearTube-iOS-Unsigned.ipa](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-iOS-Unsigned.ipa)**.
2. Because Apple doesn't allow direct Safari `.ipa` installs without an App Store listing, sideload it using **AltStore**, **SideStore**, or **Sideloadly** with your own free Apple ID (refreshes every 7 days) — or **TrollStore** on supported older iOS versions.

### Windows PC (`.exe`)
1. Download **[ClearTube-Windows-Setup.exe](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Setup.exe)** (installer) or **[ClearTube-Windows-Portable.exe](https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Portable.exe)** (no install needed).
2. If Windows SmartScreen appears on first launch, click **More info → Run anyway** (normal for unsigned free open-source builds).

---

## Privacy & Security

- **100% Local Data** — Follows, Watch History, Watch Later, Likes, and theme settings are stored only on your own device.
- **Zero Login / Zero Passwords** — Never asks for your Google or Twitch password.
- **No Tracking or Telemetry** — Zero analytics SDKs, zero backend servers, and WebView remote debugging disabled in release builds.
- **Automated Open Builds** — Every APK, `.ipa`, and `.exe` is compiled directly from this source code via GitHub Actions (`.github/workflows/build-android.yml`).

---

## Project Structure

- `/` — **ClearTube Mobile** (Android & iOS, Capacitor 7)
- `/tv` — **ClearTube TV** (Google TV & Amazon Firestick, Capacitor 7 + Leanback + D-Pad navigation)
- `/pc` — **ClearTube Desktop** (Windows PC, Electron + `yt-dlp` + `@ghostery/adblocker-electron`)
- `/.github/workflows/build-android.yml` — Automated CI workflow building and publishing all platforms

*Note: Android & TV APKs are signed with a permanent release keystore via GitHub Secrets so in-app updates install seamlessly without signature errors. iOS `.ipa` and Windows `.exe` builds are unsigned.*
