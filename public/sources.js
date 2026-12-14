// Source catalog shared by the Node server (feed fetching) and the browser
// (labels, badges, filters). Feed URLs are public; nothing secret lives here.
//
// `lean` is a rough political lean for the outlet's news desk — 'left',
// 'center' or 'right'. It is a fixed list, not a live rating: edit or delete a
// line to change how a story is summarised in the coverage panel.

export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'tech', label: 'Tech' },
  { id: 'science', label: 'Science' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'entertainment', label: 'Entertainment' },
  { id: 'anime', label: 'Anime' },
  { id: 'world', label: 'World' },
  { id: 'sports', label: 'Sports' },
  { id: 'business', label: 'Business' },
  { id: 'culture', label: 'Culture' }
];

const gnews = (query) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US%3Aen`;

export const SOURCES = [
  // ── Tech & Hardware ────────────────────────────────────────────────
  {
    id: 'techcrunch', name: 'TechCrunch', color: '#16a34a', categories: ['tech'],
    feeds: ['https://techcrunch.com/feed/']
  },
  {
    id: 'wired', name: 'Wired', color: '#64748b', categories: ['tech'],
    feeds: ['https://www.wired.com/feed/rss']
  },
  {
    id: 'arstechnica', name: 'Ars Technica', color: '#d97706', categories: ['tech', 'culture'],
    feeds: ['https://feeds.arstechnica.com/arstechnica/index']
  },
  {
    id: 'theverge', name: 'The Verge', color: '#7c3aed', categories: ['tech'],
    feeds: ['https://www.theverge.com/rss/index.xml']
  },
  {
    id: 'tomsguide', name: "Tom's Hardware", color: '#dc2626', categories: ['tech'],
    feeds: ['https://www.tomshardware.com/feeds/all']
  },
  {
    // AnandTech stopped publishing in 2024; only its forum remains, which is not
    // news. The outlet stays in the catalog, clearly marked as archived.
    id: 'anandtech', name: 'AnandTech', color: '#0891b2', categories: ['tech'],
    feeds: [],
    note: 'Archived — AnandTech stopped publishing in 2024'
  },

  // ── Science & Discovery ────────────────────────────────────────────
  {
    id: 'nature', name: 'Nature', color: '#b91c1c', categories: ['science'],
    feeds: ['https://www.nature.com/nature.rss']
  },
  {
    id: 'sciam', name: 'Scientific American', color: '#2563eb', categories: ['science'],
    feeds: [gnews('site:scientificamerican.com when:7d')]
  },
  {
    id: 'livescience', name: 'Live Science', color: '#0d9488', categories: ['science'],
    feeds: ['https://www.livescience.com/feeds/all']
  },
  {
    id: 'spacecom', name: 'Space.com', color: '#4f46e5', categories: ['science'],
    feeds: ['https://www.space.com/feeds/all']
  },
  {
    id: 'physorg', name: 'Phys.org', color: '#9333ea', categories: ['science'],
    feeds: ['https://phys.org/rss-feed/']
  },

  // ── Gaming & Interactive ───────────────────────────────────────────
  {
    id: 'ign', name: 'IGN', color: '#ef4444', categories: ['gaming'],
    feeds: ['https://feeds.ign.com/ign/games-all']
  },
  {
    id: 'eurogamer', name: 'Eurogamer', color: '#f59e0b', categories: ['gaming'],
    feeds: ['https://www.eurogamer.net/feed']
  },
  {
    id: 'pcgamer', name: 'PC Gamer', color: '#0ea5e9', categories: ['gaming'],
    feeds: ['https://www.pcgamer.com/rss/']
  },
  {
    id: 'polygon', name: 'Polygon', color: '#e11d48', categories: ['gaming', 'entertainment'],
    feeds: ['https://www.polygon.com/rss/index.xml']
  },
  {
    id: 'gamesradar', name: 'GamesRadar+', color: '#84cc16', categories: ['gaming'],
    feeds: ['https://www.gamesradar.com/feeds/all']
  },
  {
    id: 'kotaku', name: 'Kotaku', color: '#a855f7', categories: ['gaming'],
    feeds: ['https://kotaku.com/rss']
  },

  // ── Entertainment & Media ──────────────────────────────────────────
  {
    id: 'variety', name: 'Variety', color: '#db2777', categories: ['entertainment'],
    feeds: ['https://variety.com/feed/']
  },
  {
    id: 'thr', name: 'The Hollywood Reporter', color: '#c026d3', categories: ['entertainment'],
    feeds: ['https://www.hollywoodreporter.com/feed/']
  },
  {
    id: 'deadline', name: 'Deadline', color: '#f43f5e', categories: ['entertainment'],
    feeds: ['https://deadline.com/feed/']
  },
  {
    id: 'pitchfork', name: 'Pitchfork', color: '#0f766e', categories: ['entertainment'],
    feeds: ['https://pitchfork.com/feed/feed-news/rss']
  },

  // ── Anime & Manga ──────────────────────────────────────────────────
  {
    id: 'ann', name: 'Anime News Network', color: '#1f4fa8', categories: ['anime'],
    feeds: ['https://www.animenewsnetwork.com/all/rss.xml?ann-edition=us']
  },
  {
    id: 'crunchyroll', name: 'Crunchyroll News', color: '#f47521', categories: ['anime'],
    feeds: ['https://cr-news-api-service.prd.crunchyrollsvc.com/v1/en-US/rss']
  },
  {
    id: 'myanimelist', name: 'MyAnimeList', color: '#2e51a2', categories: ['anime'],
    feeds: ['https://myanimelist.net/rss/news.xml']
  },
  {
    // The advertised /pages/rss address is an HTML page; /feeds/headlines is
    // the actual news feed behind it. Its <link> points at the source video or
    // post, so preferGuid opens LiveChart's own headline page instead.
    id: 'livechart', name: 'LiveChart', color: '#7c3aed', categories: ['anime'],
    feeds: ['https://www.livechart.me/feeds/headlines'],
    preferGuid: true
  },
  {
    // /news/feed has not published since October 2026, so Google News keeps the
    // outlet current and links straight through to otakumode.com.
    id: 'otakumode', name: 'Tokyo Otaku Mode', color: '#ff4f8b', categories: ['anime'],
    feeds: [gnews('site:otakumode.com when:14d')]
  },
  {
    id: 'honeysanime', name: "Honey's Anime", color: '#d946ef', categories: ['anime'],
    feeds: ['https://honeysanime.com/feed']
  },
  {
    id: 'animeuknews', name: 'Anime UK News', color: '#0d9488', categories: ['anime'],
    feeds: ['https://animeuknews.net/feed']
  },

  // ── World & Politics ───────────────────────────────────────────────
  {
    id: 'reuters', name: 'Reuters', color: '#f97316', categories: ['world'], lean: 'center',
    feeds: [gnews('site:reuters.com when:1d')]
  },
  {
    id: 'ap', name: 'Associated Press', color: '#c2410c', categories: ['world'], lean: 'center',
    feeds: [gnews('site:apnews.com when:1d')]
  },
  {
    id: 'bbc', name: 'BBC News', color: '#be123c', categories: ['world'], lean: 'center',
    feeds: ['https://feeds.bbci.co.uk/news/rss.xml']
  },
  {
    id: 'aljazeera', name: 'Al Jazeera', color: '#ca8a04', categories: ['world'], lean: 'center',
    feeds: ['https://www.aljazeera.com/xml/rss/all.xml']
  },
  {
    id: 'dw', name: 'DW', color: '#0284c7', categories: ['world'], lean: 'center',
    feeds: ['https://rss.dw.com/rdf/rss-en-all']
  },
  {
    id: 'foxnews', name: 'Fox News', color: '#0b3d91', categories: ['world'], lean: 'right',
    feeds: ['https://moxie.foxnews.com/google-publisher/latest.xml']
  },
  {
    // CNN retired its public RSS: rss.cnn.com only answers over plain HTTP and
    // stopped updating in April 2023. Google News keeps it current and links
    // straight through to cnn.com.
    id: 'cnn', name: 'CNN', color: '#cc0000', categories: ['world'], lean: 'left',
    feeds: [gnews('site:cnn.com when:1d')]
  },
  {
    // newsmax.com drops non-browser connections outright, so its own RSS never
    // answers; Google News serves the same stories and links to the publisher.
    id: 'newsmax', name: 'Newsmax', color: '#0c4a6e', categories: ['world'], lean: 'right',
    feeds: [gnews('site:newsmax.com when:1d')]
  },

  // ── Business & Finance ─────────────────────────────────────────────
  {
    id: 'bloomberg', name: 'Bloomberg', color: '#1d4ed8', categories: ['business'], lean: 'center',
    feeds: [gnews('site:bloomberg.com when:1d')]
  },
  {
    id: 'ft', name: 'Financial Times', color: '#fb7185', categories: ['business'], lean: 'center',
    feeds: ['https://www.ft.com/rss/home']
  },
  {
    // Dow Jones' public RSS feeds stopped updating in 2025; Google News keeps
    // the WSJ wire current and links straight through to wsj.com.
    id: 'wsj', name: 'Wall Street Journal', color: '#334155', categories: ['business'], lean: 'center',
    feeds: [gnews('site:wsj.com when:1d')]
  },

  // ── Culture & Lifestyle ────────────────────────────────────────────
  {
    id: 'npr', name: 'NPR', color: '#1e40af', categories: ['culture', 'world'], lean: 'left',
    feeds: ['https://feeds.npr.org/1008/rss.xml', 'https://feeds.npr.org/1001/rss.xml']
  },
  {
    id: 'rollingstone', name: 'Rolling Stone', color: '#ea580c', categories: ['culture', 'entertainment'],
    feeds: ['https://www.rollingstone.com/feed/']
  },

  // ── More Tech ─────────────────────────────────────────────────────
  {
    id: 'engadget', name: 'Engadget', color: '#0d9488', categories: ['tech'],
    feeds: ['https://www.engadget.com/rss.xml']
  },
  {
    id: 'gizmodo', name: 'Gizmodo', color: '#fbbf24', categories: ['tech'],
    feeds: ['https://gizmodo.com/rss']
  },
  {
    id: 'macrumors', name: 'MacRumors', color: '#94a3b8', categories: ['tech'],
    feeds: ['https://feeds.macrumors.com/MacRumors-All']
  },
  {
    id: 'androidauthority', name: 'Android Authority', color: '#65a30d', categories: ['tech'],
    feeds: ['https://www.androidauthority.com/feed/']
  },
  {
    id: 'register', name: 'The Register', color: '#9f1239', categories: ['tech', 'business'],
    feeds: ['https://www.theregister.com/headlines.atom']
  },

  // ── More Science ──────────────────────────────────────────────────
  {
    id: 'sciencedaily', name: 'ScienceDaily', color: '#0891b2', categories: ['science'],
    feeds: ['https://www.sciencedaily.com/rss/all.xml']
  },
  {
    id: 'conversation', name: 'The Conversation', color: '#c2410c', categories: ['science', 'culture'], lean: 'center',
    feeds: ['https://theconversation.com/global/articles.atom']
  },

  // ── More Gaming ───────────────────────────────────────────────────
  {
    id: 'rps', name: 'Rock Paper Shotgun', color: '#e11d48', categories: ['gaming'],
    feeds: ['https://www.rockpapershotgun.com/feed']
  },
  {
    id: 'gamespot', name: 'GameSpot', color: '#f59e0b', categories: ['gaming'],
    feeds: ['https://www.gamespot.com/feeds/mashup/']
  },
  {
    id: 'nintendolife', name: 'Nintendo Life', color: '#ef4444', categories: ['gaming'],
    feeds: ['https://www.nintendolife.com/feeds/latest']
  },

  // ── More Entertainment ────────────────────────────────────────────
  {
    id: 'screenrant', name: 'Screen Rant', color: '#dc2626', categories: ['entertainment'],
    feeds: ['https://screenrant.com/feed/']
  },
  {
    id: 'collider', name: 'Collider', color: '#0ea5e9', categories: ['entertainment'],
    feeds: ['https://collider.com/feed/']
  },
  {
    id: 'indiewire', name: 'IndieWire', color: '#6d28d9', categories: ['entertainment'],
    feeds: ['https://www.indiewire.com/feed/']
  },

  // ── More Anime ────────────────────────────────────────────────────
  {
    id: 'animecorner', name: 'Anime Corner', color: '#22d3ee', categories: ['anime'],
    feeds: ['https://animecorner.me/feed/']
  },

  // ── More World ────────────────────────────────────────────────────
  {
    id: 'france24', name: 'France 24', color: '#0ea5e9', categories: ['world'], lean: 'center',
    feeds: ['https://www.france24.com/en/rss']
  },
  {
    id: 'skynews', name: 'Sky News', color: '#dc2626', categories: ['world'], lean: 'center',
    feeds: ['https://feeds.skynews.com/feeds/rss/world.xml']
  },
  {
    id: 'politico', name: 'Politico', color: '#b45309', categories: ['world'], lean: 'center',
    feeds: ['https://rss.politico.com/politics-news.xml']
  },

  // ── More Business ─────────────────────────────────────────────────
  {
    id: 'cnbc', name: 'CNBC', color: '#0f766e', categories: ['business'], lean: 'center',
    feeds: ['https://www.cnbc.com/id/100003114/device/rss/rss.html']
  },
  {
    id: 'marketwatch', name: 'MarketWatch', color: '#475569', categories: ['business'], lean: 'center',
    feeds: ['http://feeds.marketwatch.com/marketwatch/topstories/']
  },
  {
    id: 'economist', name: 'The Economist', color: '#b91c1c', categories: ['business'], lean: 'center',
    feeds: ['https://www.economist.com/finance-and-economics/rss.xml']
  },

  // ── More Culture ──────────────────────────────────────────────────
  {
    id: 'atlantic', name: 'The Atlantic', color: '#334155', categories: ['culture'], lean: 'left',
    feeds: ['https://www.theatlantic.com/feed/all/']
  },
  {
    id: 'vox', name: 'Vox', color: '#e11d48', categories: ['culture'], lean: 'left',
    feeds: ['https://www.vox.com/rss/index.xml']
  },
  {
    id: 'smithsonian', name: 'Smithsonian', color: '#0d9488', categories: ['culture'],
    feeds: ['https://www.smithsonianmag.com/rss/latest_articles/']
  },

  // ── Sports ────────────────────────────────────────────────────────
  {
    id: 'bbcsport', name: 'BBC Sport', color: '#dc2626', categories: ['sports'],
    feeds: ['https://feeds.bbci.co.uk/sport/rss.xml']
  },
  {
    id: 'skysports', name: 'Sky Sports', color: '#0ea5e9', categories: ['sports'],
    feeds: ['https://www.skysports.com/rss/12040']
  },
  {
    id: 'cbssports', name: 'CBS Sports', color: '#1d4ed8', categories: ['sports'],
    feeds: ['https://www.cbssports.com/rss/headlines/']
  },
  {
    id: 'yahoosports', name: 'Yahoo Sports', color: '#7c3aed', categories: ['sports'],
    feeds: ['https://sports.yahoo.com/rss/']
  },
  {
    id: 'motorsport', name: 'Motorsport.com', color: '#b91c1c', categories: ['sports'],
    feeds: ['https://www.motorsport.com/rss/all/news/']
  },
  {
    id: 'espncricinfo', name: 'ESPNcricinfo', color: '#0d9488', categories: ['sports'],
    feeds: ['https://www.espncricinfo.com/rss/content/story/feeds/0.xml']
  },
  {
    id: 'skycricket', name: 'Sky Cricket', color: '#38bdf8', categories: ['sports'],
    feeds: ['https://www.skysports.com/rss/12123']
  },
  {
    id: 'bbctennis', name: 'BBC Tennis', color: '#f59e0b', categories: ['sports'],
    feeds: ['https://feeds.bbci.co.uk/sport/tennis/rss.xml']
  },
  {
    id: 'boxingnews', name: 'Boxing News 24', color: '#b91c1c', categories: ['sports'],
    feeds: ['https://www.boxingnews24.com/feed/']
  },
  {
    id: 'sherdog', name: 'Sherdog', color: '#7f1d1d', categories: ['sports'],
    feeds: ['https://www.sherdog.com/rss/news.xml']
  }
];

export const SOURCE_BY_ID = Object.fromEntries(SOURCES.map((s) => [s.id, s]));
