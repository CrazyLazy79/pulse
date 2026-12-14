# Pulse packages

Two builds are produced in `dist/`.

## GitHub Pages — static site

`.github/workflows/pages.yml` publishes `public/`. It runs the tests, then
`scripts/fetch-snapshot.mjs` starts Pulse, fetches fresh headlines and saves them
as `pulse-news.json`. If the fetch fails, it saves the committed
`data/snapshot.json` instead. The same step writes `build-info.json`, so the page
can say where its headlines came from. The workflow runs on each push, by hand,
and every two hours. When no local API is available, the page uses
`pulse-news.json`, so it works without Node.

Push the repository to GitHub, then set **Settings → Pages → Build and
deployment → Source** to **GitHub Actions**. The site appears at
`https://<user>.github.io/<repo>/`. Live feeds, reader text and server tools
need the desktop app.

### Shorter address (free subdomain)

`packaging/domain/pulse-news.is-a.dev.json` is a ready registration file for the
free `pulse-news.is-a.dev` name. is-a.dev asks you to send the request yourself:

1. Fork `is-a-dev/register` on GitHub.
2. Copy the file to `domains/pulse-news.json` in your fork.
3. Open a pull request. A volunteer reviews it.
4. When it merges, set `pulse-news.is-a.dev` in **Settings → Pages** and tick
   **Enforce HTTPS**.

Do not set the domain in Pages before the DNS records work.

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

When the phone has a network, the app takes the snapshot the published site
serves (`pulse-news.json` and `pulse-previews.json`), keeps it in local storage
and uses it on the next start. So an installed app shows today's headlines
without a new APK. The page note says when it did that.

Install with your file manager, or:

```bash
adb install -r dist/Pulse.apk
```

The app uses the fixed local origin `http://127.0.0.1:47821`, so saved
stories and settings survive a restart.

The build writes `app-version.json` into the package, so the page can show its
own version in the note. When the app has a network, it asks GitHub for the
newest release once every 12 hours and names it in the note when it is newer.

Rebuild:

```bash
packaging/android/build-apk.sh
```

The build takes its own snapshot: `scripts/fetch-snapshot.mjs` starts Pulse on a
spare port, reads the news, and stops it. No server needs to be running.

`.github/workflows/apk-check.yml` does this build on each push to the default
branch. It then takes the web files out of the finished APK, serves them and
runs the same page check as the site. The job signs with a throwaway key, so its
APK is a test build and never a release.

The build needs the Android SDK at `$HOME/Android/Sdk` with platform 36
and build-tools 36, plus Java 21, Node 18+ and `zip`.

### Android signing key

A new APK installs as an update over an old one only when both use the same
key. Pulse has one release key. Keep it, and do not replace it.

**Where it is kept on this machine:**

| What | Path |
| --- | --- |
| The key | `~/.local/share/pulse/keys/pulse-release.p12` |
| Alias inside the key file | `pulse` |
| The password file | `~/.local/share/pulse/keys/keystore.properties` |

Both files have mode `600` and the folder has mode `700`. They sit outside the
repository, so git never sees them.

Certificate: 2048-bit RSA, subject `CN=Pulse Debug,O=Pulse,C=US`, valid until
30 April 2054. SHA-256 fingerprint:

```
DB:E8:73:F1:49:97:01:33:89:63:FE:CB:A9:40:2C:66:AF:90:61:4D:E1:55:32:00:67:52:FF:BE:AD:8F:8D:EB
```

The 1.1 APK and the new key carry this same certificate. So a later APK
installs over an installed 1.1 app. The subject still says "Debug" because the
key came from the first build. Only the name is old; the key is the same.
The old `~/.local/share/pulse/android-debug.keystore` held the same key with the
well-known password `android`, and anyone on the machine could read it. It was
deleted after the release key was made, and the key now lives only in the two
files above.

**Back up the key now.** Copy both files to a password manager or an external
disk, not to this repository and not to a public place. If the key is lost, a
new APK cannot update an installed app. Each user must uninstall first.

**How to sign a new APK:**

```bash
packaging/android/build-apk.sh
```

The script reads the key path, the alias and the passwords from
`keystore.properties` by itself. It prints the fingerprint of the finished APK.
Compare it with the fingerprint above; it must match.

On another machine, copy the two files and set `PULSE_KEY_DIR` to their folder,
or set `PULSE_KEY_PROPERTIES` to the properties file. Env vars override the
file: `PULSE_KEYSTORE`, `PULSE_KEYSTORE_PASS`, `PULSE_KEY_ALIAS`,
`PULSE_KEY_PASS`. If the key is missing, the build stops with a message. It
never falls back to a new key, because that would break updates.
