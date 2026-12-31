# ClearTube Android (APK Builder Ready for GitHub)

A sleek, ad-free, customizable **ClearTube** mobile app for Android — built with **Capacitor 7** and native `CapacitorHttp` (CORS-free requests directly on your phone).

## Features Included
- **Home (`For You`)** — Personalized local recommendations + search bar with live autocomplete & search history + Back/Home buttons.
- **Shorts** — Tailored vertical Shorts grid.
- **YouTube Music (Ad-Free)** — Search *all versions* (Original, **Ultimate/Extended**, **Slowed + Reverb**, **Sped Up**, **Instrumental**, **Remix**) with Liked Songs and a persistent mini audio player dock.
- **Twitch Add-On (Ad-Free)** — Top live streams, categories, search, local Follows, custom frosted-glass player overlay, **1-hour Live DVR rewind (`-10s` / `+10s` / clickable `● LIVE` pill)**, **client-side HLS ad stripping**, and **real-time anonymous Twitch Live Chat** (zero login).
- **Library & Customization Studio** — 6 themes (`Obsidian`, `Midnight`, `Violet`, `Emerald`, `Sunset`, `Frost`), **SponsorBlock auto-skip**, Watch Later, Watch History, and Followed Twitch Channels stored privately on your phone.
- **No Google sign-in required.**

---

## How to Build & Download the `.apk` on GitHub (Free, No Android Studio Needed!)

### Step 1: Create a new GitHub repo
1. Go to https://github.com/new
2. Name it `cleartube-android` (Public or Private) and click **Create repository**.

### Step 2: Upload this folder to GitHub
Open PowerShell inside this folder (`C:\Users\damia\.gemini\antigravity\scratch\cleartube-android`) and run:
```powershell
git init
git add .
git commit -m "ClearTube Android initial release"
git branch -M main
git remote add origin https://github.com/<YOUR-USERNAME>/cleartube-android.git
git push -u origin main
```
*(Or click **Upload files** on GitHub and drag everything in — make sure `.github/workflows/build-android.yml` is included!)*

### Step 3: Download the `.apk` on your Android phone
1. Open your repo on GitHub and click the **Actions** tab.
2. Wait ~2–3 minutes for **Build ClearTube Android APK** to turn green ✅.
3. Go to your repo's **Releases** tab (right sidebar) → tap **`ClearTube-Android.apk`** to download directly onto your phone!
4. Open the downloaded `.apk`, allow *Install unknown apps* if prompted, and enjoy **ClearTube**!

> **Tip:** To rebuild manually at any time, go to **Actions → Build ClearTube Android APK → Run workflow**.
> Remember to also run `npx cap sync android` whenever you edit files inside `www/`.
