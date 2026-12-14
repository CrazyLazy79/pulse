# Pulse packages

Two builds are produced in `dist/`.

## GitHub Pages — static site

`.github/workflows/pages.yml` publishes `public/`. It fetches fresh headlines
and saves them as `pulse-news.json`. If the fetch fails, it publishes the
committed `data/snapshot.json` instead. When no local API is available, the page
uses that file, so it works without Node.

Push the repository to GitHub, then set **Settings → Pages → Build and
deployment → Source** to **GitHub Actions**. The site appears at
`https://<user>.github.io/<repo>/`. Live feeds, reader text and server tools
need the desktop app.

## Flatpak — full live app

`dist/Pulse.flatpak` includes Node, the full server and a WebKit window.
It uses the installed `org.gnome.Platform/x86_64/51` runtime.

```bash
flatpak install --user dist/Pulse.flatpak
flatpak run news.pulse.Pulse
```

Pulse also appears in the app menu as **Pulse News**.
The app runs on port 5190 and keeps its data in
`~/.var/app/news.pulse.Pulse/data/pulse`.

Rebuild:

```bash
packaging/flatpak/build-flatpak.sh
```

The script signs with the local key in `~/.local/share/pulse/flatpak-gpg`.
Keep that key for future updates. The script does not install the bundle;
it prints the install command.

## Android — offline snapshot

`dist/Pulse.apk` is a signed WebView app. It contains the shell and the
current live snapshot. It does **not** run the Node server. Refresh keeps
the bundled stories; live feeds, reading articles and fact-check ratings
need the desktop app.

Install with your file manager, or:

```bash
adb install -r dist/Pulse.apk
```

The app uses the fixed local origin `http://127.0.0.1:47821`, so saved
stories and settings survive a restart.

Rebuild (Pulse must be running on port 5173):

```bash
./launch.sh
packaging/android/build-apk.sh
```

The build needs the Android SDK at `$HOME/Android/Sdk` with platform 36
and build-tools 36, plus Java 21, Node 18+ and `zip`.

The Android signing key is stored at
`~/.local/share/pulse/android-debug.keystore`. Keep it if you want future
APKs to install as updates over this one.
