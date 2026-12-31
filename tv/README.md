# ClearTube TV — Google TV & Amazon Firestick APK

A sleek, **10-foot remote-friendly** ad-free YouTube, YouTube Music, and Twitch app built specifically for **Google TV (Android TV)** and **Amazon Fire TV / Firestick**.

## Key TV Features
- **Full D-Pad / Remote Navigation** (`Up` / `Down` / `Left` / `Right` / `OK` / `Back` + Firestick media keys) with bold glowing focus rings.
- **Native Leanback TV Banner** — Appears right on the **Google TV & Firestick** launcher row (no sideload launcher needed!).
- **Ad-Free YouTube, Shorts & Music** — All versions of music (`slowed + reverb`, `ultimate`, `sped up`, `remix`, `instrumental`), Liked Songs, History, and full Now Playing view.
- **Ad-Free Twitch Live** — Infinite category-chaining browse, Top Categories, one-tap **`+ Follow`**, live/offline `Following` status checks, **Live DVR rewind (`-30s` / `-10s` / `+10s` / clickable `● LIVE`)**, and optional side-by-side anonymous live chat.
- **Firestick Eco / Low-RAM Mode** — Cuts HLS RAM buffer to **`18 MB`** and disables heavy glows for super smooth playback on 1 GB / 2 GB Firestick sticks!
- **6 TV Themes** (`Obsidian`, `Midnight`, `Violet`, `Emerald`, `Sunset`, `Frost`) + **SponsorBlock auto-skip**.

---

## Step 1: Upload to GitHub (Free APK Builder — No Android Studio Needed!)
1. Create a new **Public** repository at https://github.com/new named `cleartube-tv` *(Public makes Downloader downloads instant with no login!)*.
2. In PowerShell inside `C:\Users\damia\.gemini\antigravity\scratch\cleartube-tv`, run:
   ```powershell
   git init
   git add .
   git commit -m "ClearTube TV initial release"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/cleartube-tv.git
   git push -u origin main
   ```
3. Click **Actions** on GitHub and wait ~2–3 minutes for **Build ClearTube TV APK** to turn green ✅.

---

## Step 2: Install on Google TV or Firestick via **Downloader**
1. Enable **Install unknown apps** for **Downloader** in your TV's Settings (*My Fire TV → Developer Options* on Firestick, or *Apps → Security & Restrictions* on Google TV).
2. Open the **Downloader** app (by AFTVnews).
3. Enter your **permanent GitHub Releases direct APK link**:
   ```
   https://github.com/<YOUR-USERNAME>/cleartube-tv/releases/download/tv-latest/ClearTube-TV.apk
   ```
4. Wait for the download, click **Install**, and open **ClearTube TV** right from your TV's app row!

> **Tip:** To get a short numeric code you can type quickly with a remote, paste that URL into https://go.aftvnews.com to generate a free Downloader short code!
