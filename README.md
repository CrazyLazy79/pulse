# Pulse

A single-page news reader that pulls live headlines from 74 publishers into
eight topical channels plus two corners, with a Ground News–style card grid and a coverage bar
that shows when several outlets are reporting the same story.

**One command, no configuration, no API keys.**

```bash
npm start          # → http://localhost:5173
```

(Node 18+. There are no dependencies to install — the server uses only `node:http`
and the global `fetch`.)

## Run it like an app

You do not need a terminal, an editor or any agent running to use Pulse. Install
the shortcut once:

```bash
./install.sh              # adds “Pulse News” to the application menu
./install.sh --desktop    # …and a desktop icon too
```

From then on, click the icon. The launcher (`launch.sh`) starts the server in the
background, waits until it actually answers, and opens your browser at the right
port. If Pulse is already running it just reopens it — a second server is never
started. Nothing here needs root; `./install.sh --uninstall` removes it again.

The same launcher works from a shell:

```bash
./launch.sh            # start + open
./launch.sh status     # where is it running?
./launch.sh stop       # shut the background server down
PULSE_PORT=5200 ./launch.sh   # prefer a different port
```

Closing the browser tab leaves the server running, so reopening the shortcut is
instant. `launch.sh stop` is the way to shut it down; logs land in `.run/pulse.log`.

## Packages

- `dist/Pulse.flatpak` is the full live app in its own window. Install it with
  `flatpak install --user dist/Pulse.flatpak`.
- `dist/Pulse.apk` is an Android offline snapshot. Live feeds need the desktop
  app. See `packaging/README.md` for build steps and limits. Both packages are
  attached to the latest GitHub release. The `dist/` folder is not in git.

## GitHub Pages

The included workflow publishes `public/` as a static site. It runs the tests,
then `scripts/fetch-snapshot.mjs` starts Pulse, reads fresh headlines and writes
`public/pulse-news.json` with `public/build-info.json` and `public/feed.xml`. A
reader can subscribe to `/feed.xml`; it holds the 100 newest stories. Preview
text goes to `public/pulse-previews.json` and is fetched after the first paint,
so the grid load stays small. If the fetch fails, it
writes the committed `data/snapshot.json` instead. The page reads
`build-info.json` and says which one it got and when.

Right after the fetch, `scripts/check-outlets.mjs` stops the run when any outlet
in the snapshot did not answer, so a dead feed fails the build on the day it
breaks instead of only showing a line on the page. Fix or drop that feed in
`public/sources.js`, then run the workflow again.

Before it deploys, `scripts/stamp-sw.mjs` writes the build time from
`build-info.json` into `public/sw.js` as its cache version (`pulse-<time>`). Do
not edit that version by hand: each deploy then gets a new cache name, the old
cache goes away, and the service worker updates by itself.

Then the workflow opens the built page in headless Chrome and stops if the grid
has no cards, the page is not in snapshot mode, or the note is empty. So a broken
`app.js` cannot go live without a failed run.

The workflow runs on each push, when you start it by hand, and every six hours.
Push the project to a public GitHub repository, then set
**Settings → Pages → Source** to **GitHub Actions**. The site appears at
`https://<user>.github.io/<repo>/`. Live feeds and server tools need the
desktop app, so the static site hides their buttons: digest, reader, fact
check, alerts, archive and storage.

---

## What you get

- **Live feeds, sorted into channels** — All, Tech, Science, Gaming,
  Entertainment, Anime, World, Business, Culture. Every tab shows a live count.
- **Outlet sub-filter** — the *All sources* button opens a per-category list of
  publications with item counts and a health dot for each. Failed feeds say why,
  and one click hides every dead outlet.
- **Coverage bar** — headlines are clustered client-side; when other outlets are
  covering the same story, the card shows a segmented bar plus outlet names.
  Click it to open a panel listing every outlet on the story, with a
  left/center/right mix.
- **Saved stories** — the star on a card keeps it on this device; the *Saved*
  button then filters to just those stories.
- **Saved folders** — name folders, move a saved card into one with the small
  menu on the card, then filter the Saved view by folder.
- **Followed words** — add a word such as “Zelda” under *Watching*. Matching
  cards get a tag, and you can filter to only followed stories.
- **Muted words** — the same panel hides stories that contain words you never
  want to see.
- **Your own channels** — *+ Channel* makes a tab from words you choose, such as
  “nasa, moon”; it sits next to the built-in channels and shows a live count.
- **Subcategories everywhere** — every channel opens a second row of chips:
  Tech (AI, Phones, Computing, Security, Startups, Internet), Science (Space,
  Health, Climate, Physics, Nature), Gaming, Entertainment, Anime, World,
  Business and Culture. A chip keeps the channel filter and shows a live count;
  chips with fewer than two matching stories are hidden until stories arrive.
- **Corners** — *Sports* and *Geek* group extra chips: Football, Basketball,
  Motorsport, Cricket, Combat, Tennis; or Gadgets, AI, Space, Games, Anime.
- **Sports desk** — BBC Sport, Sky Sports, CBS Sports, Yahoo Sports,
  Motorsport.com, ESPNcricinfo, Sky Cricket, BBC Tennis, Boxing News 24 and
  Sherdog feed the Sports corner.
- **Follow outlets** — open any outlet and press *Follow this outlet*. Alerts
  then include its new stories.
- **Story comparison** — *Compare* in the coverage panel puts left, centre,
  right and unlabelled headlines in side-by-side columns.
- **Reading stats** — the coverage chart also shows stories you opened this
  week, plus saved, pinned and followed outlets.
- **Offline reader** — reader view keeps the last 12 articles on this device, so
  “Read here” still shows text when the network is down.
- **Daily digest file** — once a day the server writes a printable digest to
  `data/digests/YYYY-MM-DD.html`; set `PULSE_DIGEST_HOUR` (default 7) to change
  the hour.
- **Tab order** — drag a channel tab to move it; the order is saved.
- **Print** — the browser's print command makes a clean single-column list of
  the current feed.
- **Read state** — cards you already opened are dimmed, and the status line
  counts the unread ones.
- **Search** — instant, multi-word, searches headline, preview and outlet.
  Press <kbd>/</kbd> to focus, <kbd>Esc</kbd> to clear.
- **Sort** — newest, oldest, or most covered.
- **Refresh** — one button re-fetches every feed at once (spinning icon, toast
  with the new count).
- **Dark / light mode** — follows your system preference, remembers your choice.
- **Endless grid** — 36 cards load at a time and more arrive as you scroll.
- **Installable and offline** — a manifest and service worker let the browser
  install Pulse as its own window, and it reopens offline with the last snapshot.
- **Trending words** — a strip of the words that appear unusually often today;
  click one to search for it.
- **Blindspots** — filter to the stories that outlets on only one side cover.
- **Outlet pages** — click an outlet name for its recent stories, feed health and
  a one-click filter.
- **Compact list** — a dense row layout for scanning, remembered on your device.
- **Add a feed** — paste any RSS or Atom address into the outlet menu. Pulse
  checks it, reads its title and keeps it in `data/custom-feeds.json`.
- **Daily digest** — a printable one-page summary of the most-covered stories in
  every channel.
- **Sync code** — move saved, read and followed stories to another device with a
  copied code. No account and no server.
- **Story timeline** — switch the coverage panel between newest first and who
  reported the story first.
- **Pin a story** — keeps it above the rest of the feed until you unpin it.
- **Listen** — the coverage panel reads its digest aloud with your browser voice.
- **Reader view** — “Read here” brings the first paragraphs of an article into
  the panel, so you can start without leaving Pulse.
- **Export saved** — downloads your saved stories as a Markdown file.
- **Past month** — loads the 60-day archive, including stories that have dropped
  out of the live feeds.
- **Coverage chart** — a seven-day bar chart of which outlets published most.
- **Alerts** — a desktop notification when a followed word appears.
- **Accent colour** — five accents, kept on your device.
- **Share image** — draws a 1200×630 PNG of a story for messaging apps.
- **Keyboard navigation** — <kbd>j</kbd>/<kbd>k</kbd>, <kbd>Enter</kbd>,
  <kbd>s</kbd>, <kbd>c</kbd>, <kbd>/</kbd> and <kbd>?</kbd> for the list.
- **Direct out** — clicking a card opens the original article in a new tab.

## Sources

| Channel | Outlets |
| --- | --- |
| Tech | TechCrunch, Wired, Ars Technica, The Verge, Tom's Hardware, AnandTech |
| Science | Nature, Scientific American, Live Science, Space.com, Phys.org |
| Gaming | IGN, Eurogamer, PC Gamer, Polygon, GamesRadar+, Kotaku |
| Entertainment | Variety, The Hollywood Reporter, Deadline, Polygon, Pitchfork, Rolling Stone |
| Anime | Anime News Network, Crunchyroll News, MyAnimeList, LiveChart, Tokyo Otaku Mode, Honey's Anime, Anime UK News |
| World | Reuters, Associated Press, BBC News, Al Jazeera, DW, Fox News, CNN, Newsmax |
| Business | Bloomberg, Financial Times, Wall Street Journal |
| Culture | NPR, Ars Technica, Rolling Stone |

Polygon, Ars Technica, NPR and Rolling Stone carry more than one channel tag, so
they appear wherever they belong. The card badge reflects the channel you are
currently reading.

### Feed notes

A few outlets have retired or hidden their public feeds; the catalog keeps them
visible rather than silently dropping them:

- **Reuters, AP, Bloomberg, Scientific American, WSJ** — no working public RSS
  any more. These are fetched through site-scoped Google News feeds, which link
  straight to the publisher. Google News supplies no summary text, so those cards
  use a short generated lead instead of an empty preview.
- **AnandTech** — ceased publishing in 2024. It stays in the outlet list marked
  *Archived* and contributes no stories (its forum posts are not news).
- **IGN and Anime UK News** — their feeds answer 403 to every request, so they
  were removed from the catalog in December 2026. Add them back if a working feed
  appears.
- **CNN** — `rss.cnn.com` answers only over plain HTTP and stopped updating in
  April 2023, so the old feeds are dead. **Newsmax** blocks non-browser
  connections, so its own RSS never responds. Both are pulled through
  site-scoped Google News feeds that link straight to the publisher.
- **Fox News** — uses the publisher's own `moxie.foxnews.com` feed, which is
  current; its generated lead-free summaries arrive intact.
- **LiveChart** — the advertised `/pages/rss` address is an HTML page, not a
  feed; the real news feed is `/feeds/headlines`, which is what Pulse reads.
- **Tokyo Otaku Mode** — `/news/feed` has not published since October 2026, so
  the outlet is pulled through Google News (links straight to otakumode.com).
- **Anime News Network, Anime UK News, MyAnimeList** — their feeds carry no
  images, so Pulse asks the article page for its share image on demand
  (`/api/image`); when there is none, the card uses generated artwork.
- **Lean labels** — the left/center/right tags come from a short fixed list in
  `public/sources.js` (`lean:`). They cover the political outlets only; edit that
  list to change or remove a label.
- **WSJ** — the old `feeds.a.dj.com` RSS endpoints still respond but are frozen
  at January 2025, so they are not used.

## How it works

```
public/index.html   shell, header, filters, empty states
public/styles.css   design system, dark/light themes, responsive grid
public/app.js       fetching, filtering, clustering, rendering
public/sources.js   source catalog (shared by server and browser)
public/mock.js      bundled demo feed used when everything else fails
public/sw.js        offline cache for the shell and the last snapshot
public/manifest.webmanifest   installable-app metadata
public/icon-*.png   install icons, rendered from assets/pulse.svg
server.mjs          zero-dependency feed fetcher + RSS/Atom parser + static host
data/               added feeds, thumbnails, archive and daily digests
                    (git ignores the files the app rebuilds: archive.json,
                    images.json, health-history.json and digests/)
launch.sh           standalone launcher — start the server, open the browser
install.sh          adds the app-menu / desktop shortcut
assets/pulse.svg    app icon
```

`server.mjs` fetches all 72 feeds in parallel (11s per-feed timeout), parses RSS
1.0/2.0 and Atom with a small hand-rolled parser, normalises the items, and
serves them from `GET /api/news`. Feeds are cached for four minutes; the refresh
button forces a re-fetch but still honours a 20-second floor so the app can't
hammer publishers.

Doing the fetching server-side removes CORS problems, third-party RSS proxies
and rate limits entirely.

### Coverage clustering

Headlines are tokenised (stop-words removed, plurals folded) and compared with an
**IDF-weighted overlap score**: words that are rare across today's headlines carry
a cluster, generic words like "election results" do not. Two stories join a
cluster at `0.6` similarity within a seven-day window. For the small bundled demo
corpus (where word frequencies are meaningless) it falls back to a plain overlap
coefficient at `0.5`.

### Fallbacks

Rendering never depends on the network:

1. `GET /api/news` from the local server (normal path).
2. The bundled snapshot file `pulse-news.json` (GitHub Pages and other static
   hosts).
3. The bundled `public/mock.js` feed — 30 stories across every channel, with
   deliberately overlapping headlines so the coverage bars still demonstrate.

Missing, blocked or under-300px thumbnails are replaced with generated SVG
artwork sized to the card, so the grid never shows a broken image.

## API

| Route | Purpose |
| --- | --- |
| `GET /api/news` | `{ stories, sources, fetchedAt, tookMs }` |
| `GET /api/news?refresh=1` | Same, bypassing the feed cache |
| `GET /api/news?archive=1` | Live stories plus the 60-day archive |
| `GET /api/read?url=…` | First paragraphs of one article |
| `GET /api/sources` | Catalog metadata |
| `GET /api/catalog` | Every outlet, including the ones you added |
| `POST /api/feeds` | Add a feed: `{ url, name?, category? }` |
| `DELETE /api/feeds?id=…` | Remove an added feed |
| `GET /api/image?url=…` | Share image for one article, cached for six hours |
| `GET /api/digest` | Printable daily digest page |
| `GET /api/health` | Liveness + source count |

## Limits

- Article images are hot-linked from publisher CDNs; a few block referrers and
  fall back to generated art. Image-less feeds ask `/api/image` for the page's
  share image, so a card can fill in a moment after it appears.
- Clustering is heuristic — it catches most shared stories, and occasionally
  groups two stories on the same broad topic.
- Reader view keeps only long paragraphs from a publisher page, so it can miss
  text or pick up a related-link paragraph; alerts need browser permission.
- The archive starts small: it only grows as Pulse sees stories, so “Past month”
  grows more useful the longer the app runs.
- The digest is local text extraction from publisher summaries, not
  machine-written prose; it needs no API key. Saved, read and followed stories
  stay in this browser, and the sync code is a copy-paste transfer, not a live
  account sync.
- Feeds change and die. `GET /api/news` reports per-source health (`ok`, `count`,
  `error`), which drives the dimmed rows in the source filter.
