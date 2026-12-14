/* Pulse — single-page news reader.
 * Fetches the aggregated JSON from the local server, clusters stories that
 * multiple outlets are covering, and renders the Ground-News-style feed.
 *
 * The service worker revalidates this file on every load (cache: no-cache), so
 * a new build shows up at once and not after the 10-minute browser cache.
 */

import { CATEGORIES, SOURCES, SOURCE_BY_ID } from './sources.js';
import { MOCK_STORIES } from './mock.js';

const PAGE_SIZE = 36;
const CATEGORY_META = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/* Corners group a few subcategories under one tab, matched by words in the
   headline or summary. `category` also pulls in every story from that desk. */
const CORNERS = [
  {
    id: 'sports',
    label: 'Sports',
    category: 'sports',
    children: [
      { id: 'football', label: 'Football', terms: ['football', 'soccer', 'nfl', 'premier league', 'champions league', 'fifa', 'quarterback', 'touchdown', 'super bowl', 'real madrid', 'barcelona', 'liverpool', 'arsenal', 'manchester city', 'chelsea'] },
      { id: 'basketball', label: 'Basketball', terms: ['basketball', 'nba', 'wnba', 'lakers', 'celtics', 'march madness', 'lebron', 'stephen curry', 'giannis', 'jayson tatum', 'nikola jokic'] },
      { id: 'motorsport', label: 'Motorsport', terms: ['formula 1', 'f1', 'nascar', 'motogp', 'grand prix', 'rally', 'max verstappen', 'lewis hamilton', 'lando norris', 'charles leclerc'] },
      { id: 'cricket', label: 'Cricket', terms: ['cricket', 'the ashes', 'ipl', 't20', 't20i', 'test match', 'test series', 'wicket', 'innings', 'bowler', 'batting', 'bcci', 'odi', 'virat kohli', 'rohit sharma', 'joe root', 'pat cummins', 'babar azam', 'ben stokes'] },
      { id: 'combat', label: 'Combat', terms: ['boxing', 'ufc', 'mma', 'knockout', 'title fight', 'fight card', 'fighter', 'bouts', 'fight night', 'bellator', 'heavyweight', 'mixed martial arts', 'one championship', 'conor mcgregor', 'jon jones', 'tom aspinall', 'oleksandr usyk', 'tyson fury', 'anthony joshua', 'dana white'] },
      { id: 'tennis', label: 'Tennis', terms: ['tennis', 'wimbledon', 'atp', 'wta', 'grand slam', 'us open', 'australian open', 'french open', 'roland garros', 'djokovic', 'alcaraz', 'sinner', 'swiatek', 'sabalenka', 'gauff', 'serena', 'nadal', 'federer'] }
    ]
  },
  {
    id: 'geek',
    label: 'Geek',
    children: [
      { id: 'gadgets', label: 'Gadgets', terms: ['iphone', 'android', 'pixel', 'galaxy', 'laptop', 'smartwatch', 'headphones', 'tablet', 'usb-c'] },
      { id: 'ai', label: 'AI', terms: ['artificial intelligence', 'openai', 'chatgpt', 'chatbot', 'machine learning', 'anthropic', 'gemini', 'llm', 'neural network'] },
      { id: 'space', label: 'Space', terms: ['nasa', 'spacex', 'rocket', 'satellite', 'telescope', 'orbit', 'moon', 'mars'] },
      { id: 'games', label: 'Games', terms: ['playstation', 'xbox', 'nintendo', 'video game', 'esports', 'steam deck', 'game pass'] },
      { id: 'anime', label: 'Anime', terms: ['anime', 'manga', 'crunchyroll', 'cosplay'] }
    ]
  }
];

/* Second row of chips for each normal channel. A chip keeps the channel
   filter and adds its own words, so Tech → Phones means technology stories
   about phones. */
const SUBS = {
  tech: [
    { id: 'ai', label: 'AI', terms: ['artificial intelligence', 'openai', 'chatgpt', 'chatbot', 'machine learning', 'anthropic', 'gemini', 'llm', 'neural network'] },
    { id: 'phones', label: 'Phones', terms: ['iphone', 'android phone', 'pixel', 'samsung', 'galaxy', 'smartphone', 'mobile phone'] },
    { id: 'computing', label: 'Computing', terms: ['laptop', 'desktop', 'cpu', 'gpu', 'nvidia', 'amd', 'intel', 'chip', 'server', 'macbook'] },
    { id: 'security', label: 'Security', terms: ['hack', 'breach', 'ransomware', 'malware', 'password', 'privacy', 'vulnerability'] },
    { id: 'startups', label: 'Startups', terms: ['startup', 'funding round', 'venture', 'ipo', 'acquisition'] },
    { id: 'internet', label: 'Internet', terms: ['browser', 'google', 'chrome', 'meta', 'tiktok', 'social network', 'app store'] }
  ],
  science: [
    { id: 'space', label: 'Space', terms: ['nasa', 'spacex', 'rocket', 'satellite', 'telescope', 'orbit', 'exoplanet', 'moon', 'mars'] },
    { id: 'health', label: 'Health', terms: ['health', 'disease', 'vaccine', 'cancer', 'brain', 'sleep', 'virus'] },
    { id: 'climate', label: 'Climate', terms: ['climate', 'warming', 'emissions', 'carbon', 'drought', 'wildfire'] },
    { id: 'physics', label: 'Physics', terms: ['quantum', 'particle', 'relativity', 'atom', 'physicist'] },
    { id: 'nature', label: 'Nature', terms: ['species', 'wildlife', 'ecosystem', 'dinosaur', 'fossil', 'ocean'] }
  ],
  gaming: [
    { id: 'playstation', label: 'PlayStation', terms: ['playstation', 'ps5', 'ps4', 'sony'] },
    { id: 'xbox', label: 'Xbox', terms: ['xbox', 'game pass', 'microsoft gaming'] },
    { id: 'nintendo', label: 'Nintendo', terms: ['nintendo', 'switch 2', 'mario', 'zelda', 'pokemon'] },
    { id: 'pc', label: 'PC', terms: ['pc gaming', 'steam', 'valve', 'graphics card', 'gpu'] },
    { id: 'esports', label: 'Esports', terms: ['esports', 'tournament', 'league of legends', 'valorant', 'dota', 'counter-strike', 'overwatch', 'rocket league', 'competitive gaming', 'evo', 'riot games', 'faker', 'esports world cup'] },
    { id: 'mobile', label: 'Mobile', terms: ['mobile game', 'ios game', 'android game', 'gacha', 'smartphone game', 'app store game', 'apple arcade', 'mobile', 'pokemon go', 'genshin', 'honkai'] }
  ],
  entertainment: [
    { id: 'film', label: 'Film', terms: ['film', 'movie', 'box office', 'director', 'trailer'] },
    { id: 'tv', label: 'TV', terms: ['tv', 'series', 'season', 'episode', 'streaming', 'netflix', 'hbo', 'disney+'] },
    { id: 'music', label: 'Music', terms: ['album', 'single', 'tour', 'singer', 'band', 'concert', 'grammy'] },
    { id: 'celebrity', label: 'Celebrity', terms: ['actor', 'actress', 'celebrity', 'wedding', 'divorce'] },
    { id: 'awards', label: 'Awards', terms: ['oscars', 'emmys', 'grammys', 'golden globe', 'award'] }
  ],
  anime: [
    { id: 'manga', label: 'Manga', terms: ['manga', 'chapter', 'volume', 'shonen jump'] },
    { id: 'releases', label: 'Releases', terms: ['premiere', 'episode', 'season 2', 'release date', 'trailer'] },
    { id: 'studios', label: 'Studios', terms: ['studio', 'animation', 'mappa', 'ufotable', 'ghibli', 'toei'] },
    { id: 'films', label: 'Films', terms: ['anime film', 'movie adaptation', 'box office', 'theatrical', 'feature film'] },
    { id: 'cosplay', label: 'Cosplay', terms: ['cosplay', 'convention', 'figure', 'merchandise'] }
  ],
  world: [
    { id: 'us', label: 'US', terms: ['white house', 'congress', 'senate', 'trump', 'supreme court', 'american'] },
    { id: 'europe', label: 'Europe', terms: ['european union', 'brussels', 'germany', 'france', 'italy', 'spain'] },
    { id: 'uk', label: 'UK', terms: ['britain', 'london', 'parliament', 'westminster'] },
    { id: 'mideast', label: 'Middle East', terms: ['israel', 'gaza', 'iran', 'lebanon', 'syria', 'saudi'] },
    { id: 'asia', label: 'Asia', terms: ['china', 'japan', 'india', 'korea', 'taiwan'] },
    { id: 'africa', label: 'Africa', terms: ['africa', 'nigeria', 'kenya', 'south africa', 'egypt'] }
  ],
  business: [
    { id: 'markets', label: 'Markets', terms: ['stocks', 'shares', 'wall street', 'nasdaq', 'dow', 's&p', 'bond'] },
    { id: 'economy', label: 'Economy', terms: ['inflation', 'interest rate', 'gdp', 'recession', 'jobs report', 'federal reserve'] },
    { id: 'crypto', label: 'Crypto', terms: ['bitcoin', 'ethereum', 'crypto', 'blockchain', 'stablecoin', 'coinbase', 'binance', 'defi', 'nft', 'token sale'] },
    { id: 'startups', label: 'Startups', terms: ['startup', 'funding', 'venture capital', 'ipo', 'valuation', 'seed round', 'series a', 'founder'] },
    { id: 'energy', label: 'Energy', terms: ['oil', 'gas prices', 'opec', 'renewable', 'solar', 'wind power', 'battery', 'electricity', 'energy'] }
  ],
  culture: [
    { id: 'books', label: 'Books', terms: ['novel', 'author', 'memoir', 'bestseller', 'poetry', 'literary', 'publisher', 'fiction', 'biography', 'essay', 'book review', 'book club', 'novelist', 'short stories', 'nonfiction'] },
    { id: 'art', label: 'Art', terms: ['art', 'museum', 'exhibition', 'painter', 'sculpture', 'gallery', 'artist', 'artwork', 'portrait', 'auction', 'collector', 'biennale', 'mural'] },
    { id: 'style', label: 'Style', terms: ['fashion', 'designer', 'runway', 'beauty', 'sneakers', 'style', 'couture', 'makeup', 'vintage', 'fashion week', 'met gala', 'vogue', 'gucci', 'prada', 'jewelry', 'perfume', 'handbag', 'sunglasses', 'skincare', 'streetwear'] },
    { id: 'food', label: 'Food', terms: ['recipe', 'restaurant', 'chef', 'food', 'wine', 'cuisine', 'menu', 'cocktail', 'coffee', 'baking', 'michelin', 'street food', 'cookbook', 'brewery', 'dish'] }
  ]
};

const el = {
  grid: document.getElementById('grid'),
  categories: document.getElementById('categories'),
  subnav: document.getElementById('subnav'),
  search: document.getElementById('search'),
  searchClear: document.getElementById('searchClear'),
  refresh: document.getElementById('refresh'),
  theme: document.getElementById('theme'),
  sort: document.getElementById('sort'),
  status: document.getElementById('status'),
  statusText: document.getElementById('statusText'),
  sourceBtn: document.getElementById('sourceBtn'),
  sourceBtnLabel: document.getElementById('sourceBtnLabel'),
  sourceMenu: document.getElementById('sourceMenu'),
  sourceList: document.getElementById('sourceList'),
  sourceReset: document.getElementById('sourceReset'),
  empty: document.getElementById('empty'),
  clearFilters: document.getElementById('clearFilters'),
  loadMore: document.getElementById('loadMore'),
  modeNote: document.getElementById('modeNote'),
  footSources: document.getElementById('footSources'),
  toast: document.getElementById('toast'),
  savedBtn: document.getElementById('savedBtn'),
  savedCount: document.getElementById('savedCount'),
  watchBtn: document.getElementById('watchBtn'),
  watchWrap: document.getElementById('watchWrap'),
  watchMenu: document.getElementById('watchMenu'),
  watchList: document.getElementById('watchList'),
  watchForm: document.getElementById('watchForm'),
  watchInput: document.getElementById('watchInput'),
  watchOnly: document.getElementById('watchOnly'),
  watchClear: document.getElementById('watchClear'),
  watchCount: document.getElementById('watchCount'),
  hideDead: document.getElementById('hideDead'),
  showHidden: document.getElementById('showHidden'),
  dialog: document.getElementById('storyDialog'),
  dialogKicker: document.getElementById('dialogKicker'),
  dialogTitle: document.getElementById('dialogTitle'),
  dialogLean: document.getElementById('dialogLean'),
  dialogList: document.getElementById('dialogList'),
  dialogClose: document.getElementById('dialogClose'),
  gridEnd: document.getElementById('gridEnd'),
  blindspotBtn: document.getElementById('blindspotBtn'),
  blindspotCount: document.getElementById('blindspotCount'),
  viewBtn: document.getElementById('viewBtn'),
  trending: document.getElementById('trending'),
  trendingList: document.getElementById('trendingList'),
  dialogDigest: document.getElementById('dialogDigest'),
  timelineToggle: document.getElementById('timelineToggle'),
  timelineNote: document.getElementById('timelineNote'),
  outletDialog: document.getElementById('outletDialog'),
  outletKicker: document.getElementById('outletKicker'),
  outletTitle: document.getElementById('outletTitle'),
  outletMeta: document.getElementById('outletMeta'),
  outletList: document.getElementById('outletList'),
  outletFilter: document.getElementById('outletFilter'),
  outletRemove: document.getElementById('outletRemove'),
  outletClose: document.getElementById('outletClose'),
  addFeed: document.getElementById('addFeed'),
  addFeedToggle: document.getElementById('addFeedToggle'),
  addFeedForm: document.getElementById('addFeedForm'),
  feedUrl: document.getElementById('feedUrl'),
  feedName: document.getElementById('feedName'),
  feedCat: document.getElementById('feedCat'),
  feedNote: document.getElementById('feedNote'),
  digestBtn: document.getElementById('digestBtn'),
  syncBtn: document.getElementById('syncBtn'),
  syncDialog: document.getElementById('syncDialog'),
  syncCode: document.getElementById('syncCode'),
  syncCreate: document.getElementById('syncCreate'),
  syncCopy: document.getElementById('syncCopy'),
  syncApply: document.getElementById('syncApply'),
  syncNote: document.getElementById('syncNote'),
  syncClose: document.getElementById('syncClose'),
  accentBtn: document.getElementById('accentBtn'),
  accentMenu: document.getElementById('accentMenu'),
  accentSwatches: document.getElementById('accentSwatches'),
  alertBtn: document.getElementById('alertBtn'),
  exportBtn: document.getElementById('exportBtn'),
  archiveBtn: document.getElementById('archiveBtn'),
  chartBtn: document.getElementById('chartBtn'),
  helpBtn: document.getElementById('helpBtn'),
  helpDialog: document.getElementById('helpDialog'),
  helpClose: document.getElementById('helpClose'),
  chartDialog: document.getElementById('chartDialog'),
  chartBody: document.getElementById('chartBody'),
  chartClose: document.getElementById('chartClose'),
  listenBtn: document.getElementById('listenBtn'),
  readBtn: document.getElementById('readBtn'),
  dialogReader: document.getElementById('dialogReader'),
  shareImageBtn: document.getElementById('shareImageBtn'),
  compareToggle: document.getElementById('compareToggle'),
  outletFollow: document.getElementById('outletFollow'),
  muteForm: document.getElementById('muteForm'),
  muteInput: document.getElementById('muteInput'),
  muteList: document.getElementById('muteList'),
  channelDialog: document.getElementById('channelDialog'),
  channelClose: document.getElementById('channelClose'),
  channelForm: document.getElementById('channelForm'),
  channelName: document.getElementById('channelName'),
  channelTerms: document.getElementById('channelTerms'),
  channelList: document.getElementById('channelList'),
  folderDialog: document.getElementById('folderDialog'),
  folderClose: document.getElementById('folderClose'),
  folderForm: document.getElementById('folderForm'),
  folderName: document.getElementById('folderName'),
  folderList: document.getElementById('folderList'),
  folderBar: document.getElementById('folderBar'),
  folderChips: document.getElementById('folderChips'),
  folderNew: document.getElementById('folderNew'),
  markReadBtn: document.getElementById('markReadBtn'),
  newBtn: document.getElementById('newBtn'),
  archiveSearch: document.getElementById('archiveSearch'),
  readerSmall: document.getElementById('readerSmall'),
  readerBig: document.getElementById('readerBig'),
  folderTerms: document.getElementById('folderTerms'),
  quietOn: document.getElementById('quietOn'),
  quietFrom: document.getElementById('quietFrom'),
  quietTo: document.getElementById('quietTo'),
  trackBtn: document.getElementById('trackBtn'),
  trackingBtn: document.getElementById('trackingBtn'),
  trackingDialog: document.getElementById('trackingDialog'),
  trackingClose: document.getElementById('trackingClose'),
  trackingList: document.getElementById('trackingList'),
  catchUpBtn: document.getElementById('catchUpBtn'),
  catchUpDialog: document.getElementById('catchUpDialog'),
  catchUpClose: document.getElementById('catchUpClose'),
  catchUpList: document.getElementById('catchUpList'),
  catchUpNote: document.getElementById('catchUpNote'),
  savedDigestBtn: document.getElementById('savedDigestBtn'),
  statsBtn: document.getElementById('statsBtn'),
  statsDialog: document.getElementById('statsDialog'),
  statsClose: document.getElementById('statsClose'),
  statsSummary: document.getElementById('statsSummary'),
  statsHeatmap: document.getElementById('statsHeatmap'),
  paletteDialog: document.getElementById('paletteDialog'),
  paletteInput: document.getElementById('paletteInput'),
  paletteList: document.getElementById('paletteList'),
  topicsBtn: document.getElementById('topicsBtn'),
  topicsDialog: document.getElementById('topicsDialog'),
  topicsClose: document.getElementById('topicsClose'),
  topicWords: document.getElementById('topicWords'),
  topicNote: document.getElementById('topicNote'),
  topicList: document.getElementById('topicList'),
  quotesBtn: document.getElementById('quotesBtn'),
  quotesDialog: document.getElementById('quotesDialog'),
  quotesClose: document.getElementById('quotesClose'),
  quotesList: document.getElementById('quotesList'),
  saveQuoteBtn: document.getElementById('saveQuoteBtn'),
  opmlBtn: document.getElementById('opmlBtn'),
  storageBtn: document.getElementById('storageBtn'),
  storageDialog: document.getElementById('storageDialog'),
  storageClose: document.getElementById('storageClose'),
  storageBody: document.getElementById('storageBody'),
  clearReaderCache: document.getElementById('clearReaderCache'),
  digestOn: document.getElementById('digestOn'),
  digestHour: document.getElementById('digestHour'),
  factDialog: document.getElementById('factDialog'),
  factClose: document.getElementById('factClose'),
  factBody: document.getElementById('factBody'),
  checkClaimBtn: document.getElementById('checkClaimBtn'),
  queueDialog: document.getElementById('queueDialog'),
  queueClose: document.getElementById('queueClose'),
  queueList: document.getElementById('queueList'),
  queueNote: document.getElementById('queueNote'),
  read10Btn: document.getElementById('read10Btn'),
  read20Btn: document.getElementById('read20Btn'),
  healthBadge: document.getElementById('healthBadge'),
  healthDialog: document.getElementById('healthDialog'),
  healthClose: document.getElementById('healthClose'),
  healthList: document.getElementById('healthList'),
  healthNote: document.getElementById('healthNote'),
  healthRetry: document.getElementById('healthRetry'),
  listenDigestBtn: document.getElementById('listenDigestBtn')
};

const state = {
  stories: [],
  health: new Map(),
  visible: [],
  category: 'all',
  sources: new Set(),
  query: '',
  sort: 'recent',
  limit: PAGE_SIZE,
  mode: 'loading',
  fetchedAt: null,
  buildInfo: null,
  appVersion: null,
  newerRelease: null,
  loading: false,
  totalSources: SOURCES.length,
  saved: new Set(),
  read: new Set(),
  watched: [],
  watchOnly: false,
  savedOnly: false,
  hidden: new Set(),
  showHidden: false,
  clusters: new Map(),
  imageAsked: new Set(),
  catalog: new Map(SOURCES.map((s) => [s.id, s])),
  blindspotOnly: false,
  compact: false,
  dialogOrder: 'newest',
  dialogCluster: null,
  dialogRows: [],
  outletId: null,
  pinned: new Set(),
  accent: 'red',
  followed: new Set(),
  muted: [],
  channels: [],
  channel: null,
  folders: [],
  folderMap: {},
  folderFilter: null,
  stats: [],
  tabOrder: null,
  compare: false,
  corner: null,
  sub: null,
  lastVisit: 0,
  onlyNew: false,
  readerSize: 13.5,
  stale: false,
  tracked: [],
  healthHistory: null,
  searchOps: { source: '', before: 0, after: 0, saved: false },
  searchText: '',
  quiet: { on: false, from: 22, to: 7 },
  theme: 'auto',
  quotes: [],
  topicCache: new Map(),
  digest: { on: false, hour: 8 },
  factChecks: [],
  factChecksReady: false,
  affinity: { cats: new Map(), sources: new Map() }
};

/* ─────────────────────────────  Utilities  ────────────────────────────── */

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

const escapeRegex = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function safeUrl(url) {
  try {
    const parsed = new URL(url, location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

function timeAgo(iso) {
  if (!iso) return 'time unknown';
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 'time unknown';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.round(days / 7)}w ago`;
}

function highlight(text, query) {
  const safe = escapeHtml(text);
  const terms = query.trim().split(/\s+/).filter((t) => t.length > 1);
  if (!terms.length) return safe;
  let out = safe;
  for (const term of terms) {
    out = out.replace(new RegExp(`(${escapeRegex(escapeHtml(term))})`, 'ig'), '<mark>$1</mark>');
  }
  return out;
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('is-visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => el.toast.classList.remove('is-visible'), 2800);
}

/* ─────────────────────  On-device preferences  ───────────────────────── */

const STORAGE = {
  saved: 'pulse:saved',
  read: 'pulse:read',
  watched: 'pulse:watched',
  hidden: 'pulse:hidden',
  watchOnly: 'pulse:watch-only',
  pinned: 'pulse:pinned',
  accent: 'pulse:accent',
  followed: 'pulse:followed',
  muted: 'pulse:muted',
  channels: 'pulse:channels',
  folders: 'pulse:folders',
  folderMap: 'pulse:folder-map',
  stats: 'pulse:stats',
  tabs: 'pulse:tabs',
  readCache: 'pulse:read-cache',
  lastVisit: 'pulse:last-visit',
  readerSize: 'pulse:reader-size',
  tracked: 'pulse:tracked',
  quiet: 'pulse:quiet',
  theme: 'pulse:theme',
  quotes: 'pulse:quotes',
  digest: 'pulse:digest'
};

function readList(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeList(key, values) {
  try {
    localStorage.setItem(key, JSON.stringify(values.slice(-600)));
  } catch {
    /* private mode */
  }
}

function loadPrefs() {
  try { state.lastVisit = Number(localStorage.getItem(STORAGE.lastVisit)) || 0; } catch { state.lastVisit = 0; }
  try { state.readerSize = Number(localStorage.getItem(STORAGE.readerSize)) || 13.5; } catch { state.readerSize = 13.5; }
  state.tracked = readList(STORAGE.tracked)
    .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
    .slice(0, 20);
  try {
    const quiet = JSON.parse(localStorage.getItem(STORAGE.quiet) || 'null');
    if (quiet && typeof quiet === 'object') {
      state.quiet = {
        on: Boolean(quiet.on),
        from: Number.isInteger(quiet.from) ? quiet.from : 22,
        to: Number.isInteger(quiet.to) ? quiet.to : 7
      };
    }
  } catch { /* keep defaults */ }
  try { state.theme = localStorage.getItem(STORAGE.theme) || 'auto'; } catch { state.theme = 'auto'; }
  if (!['auto', 'light', 'dark'].includes(state.theme)) state.theme = 'auto';
  state.quotes = readList(STORAGE.quotes)
    .filter((item) => item && typeof item.text === 'string' && typeof item.url === 'string')
    .slice(-100);
  try {
    const digest = JSON.parse(localStorage.getItem(STORAGE.digest) || 'null');
    if (digest && typeof digest === 'object') {
      state.digest = {
        on: Boolean(digest.on),
        hour: Number.isInteger(digest.hour) ? digest.hour : 8
      };
    }
  } catch { /* keep defaults */ }
  state.saved = new Set(readList(STORAGE.saved));
  state.read = new Set(readList(STORAGE.read));
  state.hidden = new Set(readList(STORAGE.hidden));
  state.pinned = new Set(readList(STORAGE.pinned));
  try { state.accent = localStorage.getItem(STORAGE.accent) || 'red'; } catch { state.accent = 'red'; }
  state.followed = new Set(readList(STORAGE.followed).filter((id) => typeof id === 'string'));
  state.muted = readList(STORAGE.muted).filter((word) => typeof word === 'string' && word.trim()).slice(0, 10);
  state.channels = readList(STORAGE.channels)
    .filter((channel) => channel && typeof channel.name === 'string' && Array.isArray(channel.terms))
    .slice(0, 8);
  state.folders = readList(STORAGE.folders)
    .filter((folder) => folder && typeof folder.name === 'string')
    .slice(0, 12);
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE.folderMap) || '{}');
    state.folderMap = map && typeof map === 'object' ? map : {};
  } catch { state.folderMap = {}; }
  state.stats = readList(STORAGE.stats).filter((t) => Number.isFinite(t)).slice(-400);
  try {
    const tabs = JSON.parse(localStorage.getItem(STORAGE.tabs) || 'null');
    state.tabOrder = Array.isArray(tabs) ? tabs : null;
  } catch { state.tabOrder = null; }
  state.watched = readList(STORAGE.watched)
    .filter((word) => typeof word === 'string' && word.trim())
    .slice(0, 8);
  try {
    state.watchOnly = localStorage.getItem(STORAGE.watchOnly) === '1';
  } catch {
    state.watchOnly = false;
  }
}

const LEAN_LABELS = { left: 'Left', center: 'Center', right: 'Right' };

function leanChip(sourceId) {
  const lean = SOURCE_BY_ID[sourceId]?.lean;
  if (!lean) return '';
  return `<span class="lean lean-${lean}" title="${LEAN_LABELS[lean]}-leaning outlet">${LEAN_LABELS[lean]}</span>`;
}

function watchHits(story) {
  if (!state.watched.length) return false;
  const haystack = `${story.title} ${story.preview || ''}`.toLowerCase();
  return state.watched.some((word) => haystack.includes(word));
}

function metaFor(id) {
  return state.catalog.get(id) || SOURCE_BY_ID[id] || null;
}

function clusterMembers(story) {
  return state.clusters.get(story.cluster) || [story];
}

/** True when the label-carrying outlets on a story all sit on one side. */
function blindspotInfo(story) {
  const seen = new Set();
  const leans = { left: 0, center: 0, right: 0 };
  for (const member of clusterMembers(story)) {
    if (seen.has(member.source)) continue;
    seen.add(member.source);
    const lean = metaFor(member.source)?.lean;
    if (lean) leans[lean] += 1;
  }
  const total = leans.left + leans.center + leans.right;
  if (total < 2) return null;
  const top = Math.max(leans.left, leans.center, leans.right);
  if (top / total < 0.8) return null;
  const side = top === leans.left ? 'left' : top === leans.right ? 'right' : 'center';
  return { side, total, leans };
}

/** A short digest built only from what the outlets themselves wrote. */
function digestText(rows) {
  const previews = rows
    .map((story) => String(story.preview || '').replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 60)
    .sort((a, b) => b.length - a.length);

  const picked = [];
  let used = 0;
  for (const preview of previews) {
    if (picked.length >= 2) break;
    const trimmed = preview.length > 190
      ? `${preview.slice(0, 190).replace(/[ ,;:]+\S*$/, '')}…`
      : preview;
    if (picked.some((text) => text.slice(0, 60) === trimmed.slice(0, 60))) continue;
    picked.push(trimmed);
    used += trimmed.length;
    if (used > 330) break;
  }

  if (!picked.length) return rows.slice(0, 2).map((story) => story.title).join(' · ');
  return picked.join(' ');
}

function toCode(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, '');
}

function fromCode(code) {
  const binary = atob(String(code).trim().replace(/\s+/g, ''));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/* Illustrated fallback artwork, so the grid is never full of broken images. */
const ART_PALETTES = {
  tech: ['#0b2545', '#1d4ed8', '#60a5fa'],
  science: ['#052e2b', '#0d9488', '#5eead4'],
  gaming: ['#221046', '#7c3aed', '#c4b5fd'],
  entertainment: ['#3b0620', '#db2777', '#f9a8d4'],
  world: ['#341a03', '#b45309', '#fcd34d'],
  business: ['#052e1b', '#15803d', '#86efac'],
  culture: ['#341105', '#c2410c', '#fdba74'],
  anime: ['#1b0b33', '#4f46e5', '#c7d2fe'],
  sports: ['#041f2e', '#0369a1', '#7dd3fc'],
  all: ['#141b26', '#475569', '#cbd5e1']
};

const ART_LABELS = {
  tech: 'TECH', science: 'SCIENCE', gaming: 'GAMING', entertainment: 'ENTERTAINMENT',
  world: 'WORLD', business: 'BUSINESS', culture: 'CULTURE', anime: 'ANIME',
  sports: 'SPORTS', all: 'NEWS'
};

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

function artFor(category, seed) {
  const palette = ART_PALETTES[category] || ART_PALETTES.all;
  const label = ART_LABELS[category] || ART_LABELS.all;
  const hash = hashString(String(seed || label));
  const cx = 90 + (hash % 420);
  const cy = 60 + ((hash >> 3) % 160);
  const r = 130 + ((hash >> 5) % 110);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${palette[0]}"/>
        <stop offset="1" stop-color="${palette[1]}"/>
      </linearGradient>
      <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="rgba(0,0,0,0)"/>
        <stop offset="1" stop-color="rgba(0,0,0,0.45)"/>
      </linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#g)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${palette[2]}" opacity="0.16"/>
    <circle cx="${640 - cx / 2}" cy="${330 - cy / 3}" r="${r / 2.4}" fill="${palette[2]}" opacity="0.12"/>
    <rect width="640" height="360" fill="url(#f)"/>
    <text x="40" y="312" font-family="Inter,system-ui,-apple-system,sans-serif"
      font-size="22" font-weight="800" letter-spacing="6" fill="#ffffff" opacity="0.72">${label}</text>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/* ─────────────────────────────  Coverage  ─────────────────────────────── */

const STOPWORDS = new Set(
  ('the a an and or but of for to in on at by with from is are was were be been being it its ' +
    'this that these those as how why what who whom which when where says said say will would ' +
    'could can may might not no you your we our they their his her he she i has have had over ' +
    'after before about into out up down more most than then just also amid now new news report ' +
    'reports update updates live').split(' ')
);

function tokenize(title) {
  const tokens = new Set();
  for (const word of String(title).toLowerCase().split(/[^a-z0-9]+/)) {
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    tokens.add(word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word);
  }
  return tokens;
}

function overlapCoefficient(a, b) {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (!small.size) return 0;
  let shared = 0;
  for (const token of small) if (large.has(token)) shared += 1;
  return shared >= 2 ? shared / small.size : 0;
}

/** Rare words should carry a cluster; generic ones ("election results") should not. */
function buildSimilarity(stories) {
  // A tiny corpus (the offline demo feed) has no reliable word frequencies, so
  // fall back to a plain overlap coefficient there.
  if (stories.length < 80) {
    return { threshold: 0.5, score: overlapCoefficient };
  }

  const df = new Map();
  for (const story of stories) {
    for (const token of tokenize(story.title)) df.set(token, (df.get(token) || 0) + 1);
  }
  const idf = (token) => Math.log(1 + stories.length / (1 + (df.get(token) || 1)));

  return {
    threshold: 0.6,
    score(a, b) {
      const [small, large] = a.size <= b.size ? [a, b] : [b, a];
      if (!small.size) return 0;
      let shared = 0;
      let sharedWeight = 0;
      let totalWeight = 0;

      for (const token of small) {
        const weight = idf(token);
        totalWeight += weight;
        if (large.has(token)) {
          shared += 1;
          sharedWeight += weight;
        }
      }

      if (shared < 2 || !totalWeight) return 0;
      return sharedWeight / totalWeight;
    }
  };
}

/** Groups headlines that describe the same event, for the coverage bar. */
function annotateCoverage(stories) {
  const clusters = [];
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  const similarity = buildSimilarity(stories);
  const ordered = [...stories].sort(
    (a, b) => (Date.parse(a.published) || 0) - (Date.parse(b.published) || 0)
  );

  for (const story of ordered) {
    const tokens = tokenize(story.title);
    const timestamp = Date.parse(story.published) || Date.now();
    let best = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      if (Math.abs(cluster.time - timestamp) > WEEK) continue;
      const score = similarity.score(tokens, cluster.tokens);
      if (score > bestScore) {
        bestScore = score;
        best = cluster;
      }
    }

    if (best && bestScore >= similarity.threshold) best.stories.push(story);
    else clusters.push({ tokens, time: timestamp, stories: [story] });
  }

  state.clusters = new Map();

  clusters.forEach((cluster, index) => {
    const id = `c${index}`;
    const outlets = [];
    for (const story of cluster.stories) {
      if (outlets.some((o) => o.id === story.source)) continue;
      const meta = SOURCE_BY_ID[story.source];
      outlets.push({
        id: story.source,
        name: story.sourceName,
        color: meta?.color || '#7b8794'
      });
    }
    for (const story of cluster.stories) {
      story.coverage = outlets.filter((o) => o.id !== story.source);
      story.clusterSize = outlets.length;
      story.cluster = id;
    }
    state.clusters.set(id, cluster.stories);
  });
}

/* ─────────────────────────────  Data loading  ─────────────────────────── */

function mockStories() {
  return MOCK_STORIES.map((story, index) => {
    const meta = SOURCE_BY_ID[story.source];
    return {
      id: `mock-${index}`,
      title: story.title,
      url: story.url,
      preview: story.preview,
      image: '',
      source: story.source,
      sourceName: meta?.name || 'Newsroom',
      categories: meta?.categories || ['world'],
      published: new Date(Date.now() - story.hours * 3600 * 1000).toISOString()
    };
  });
}

function normalise(raw) {
  return raw
    .filter((story) => story && story.title && safeUrl(story.url))
    .map((story) => {
      const meta = SOURCE_BY_ID[story.source];
      return {
        ...story,
        url: safeUrl(story.url),
        categories: Array.isArray(story.categories) && story.categories.length
          ? story.categories
          : meta?.categories || ['world'],
        sourceName: story.sourceName || meta?.name || 'Newsroom',
        preview: story.preview || '',
        image: story.image || '',
        published: story.published || null
      };
    });
}

async function fetchPayload(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(`API responded ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data.stories) || !data.stories.length) throw new Error('empty payload');
  return data;
}

function applyPayload(data) {
  state.stories = normalise(data.stories);
  state.health = new Map((data.sources || []).map((source) => [source.id, source]));
  if (Array.isArray(data.catalog)) {
    state.catalog = new Map(data.catalog.map((entry) => [entry.id, entry]));
    state.totalSources = data.catalog.length;
  }
  state.fetchedAt = data.fetchedAt || new Date().toISOString();
}

/* A static build older than this gets a warning in the note. */
const STALE_AFTER_HOURS = 12;
const STALE_AFTER_MS = STALE_AFTER_HOURS * 60 * 60 * 1000;

/* Where the static page sends a reader who wants the desktop app. */
const RELEASES_URL = 'https://github.com/lniffen79/pulse/releases/latest';

/* The APK build writes its own version next to these files. */
const APP_VERSION_FILE = './app-version.json';
const RELEASE_API = 'https://api.github.com/repos/lniffen79/pulse/releases/latest';
const RELEASE_CHECK_KEY = 'pulse:release-check';
const RELEASE_CHECK_MS = 12 * 60 * 60 * 1000;

/* The grid arrives without preview text. Add it when the second file lands. */
async function loadPreviews() {
  try {
    const response = await fetch('./pulse-previews.json', { cache: 'no-store' });
    if (!response.ok) return;
    const previews = await response.json();
    let merged = 0;
    for (const story of state.stories) {
      const text = previews[story.id];
      if (!story.preview && text) {
        story.preview = text;
        merged += 1;
      }
    }
    if (merged) render();
  } catch (error) {
    /* The grid, search and cards work without preview text. */
  }
}

/* The APK ships a frozen snapshot. When it has a network, it takes the copy that
 * the static site publishes, so an installed app shows today's headlines. */
const PUBLISHED_NEWS = 'https://lniffen79.github.io/pulse/pulse-news.json';
const PUBLISHED_PREVIEWS = 'https://lniffen79.github.io/pulse/pulse-previews.json';
const SITE_COPY_KEY = 'pulse:site-copy';

/* True in the packaged app only: it serves its files from a local address and has no feeds. */
function isPackagedApp() {
  return state.mode === 'snapshot' && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
}

function readSiteCopy() {
  try {
    const copy = JSON.parse(localStorage.getItem(SITE_COPY_KEY) || 'null');
    return copy && Array.isArray(copy.stories) && copy.stories.length ? copy : null;
  } catch (error) {
    return null;
  }
}

function saveSiteCopy(copy) {
  try {
    localStorage.setItem(SITE_COPY_KEY, JSON.stringify(copy));
  } catch (error) {
    /* The grid is too big for storage with the preview text; the stories still help. */
    try {
      localStorage.setItem(SITE_COPY_KEY, JSON.stringify({ ...copy, previews: {} }));
    } catch (second) {
      /* Private mode or no room. The app keeps the copy it shipped with. */
    }
  }
}

/* Put a downloaded copy on screen in place of the one that came in the package. */
function applySiteCopy(copy) {
  const previews = copy.previews || {};
  const stories = copy.stories.map((story) =>
    (story.preview || !previews[story.id] ? story : { ...story, preview: previews[story.id] })
  );
  applyPayload({ ...copy, stories });
  /* The note reads the age from build-info; the copy is newer than the package. */
  state.buildInfo = { ...(state.buildInfo || {}), fetchedAt: copy.fetchedAt };
  state.fromSite = copy.fetchedAt;
}

/* Take the published snapshots when they are newer than the news on screen. */
async function refreshFromSite() {
  try {
    const response = await fetch(PUBLISHED_NEWS, { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    const stamp = Date.parse(data.fetchedAt);
    if (!Number.isFinite(stamp) || stamp <= Date.parse(state.fetchedAt)) return;
    if (!Array.isArray(data.stories) || !data.stories.length) return;
    const previews = await fetch(PUBLISHED_PREVIEWS, { cache: 'no-store' })
      .then((answer) => (answer.ok ? answer.json() : {}))
      .catch(() => ({}));
    const copy = { fetchedAt: data.fetchedAt, sources: data.sources, stories: data.stories, previews };
    saveSiteCopy(copy);
    applySiteCopy(copy);
    state.limit = PAGE_SIZE;
    render({ animate: true });
    renderHealth();
    showToast(`New headlines — ${data.stories.length.toLocaleString()} stories from the published site`);
  } catch (error) {
    /* No network, or the site is down: the app keeps the copy it has. */
  }
}

/* The packaged app names its own version. The site has no such file. */
async function readAppVersion() {
  try {
    const response = await fetch(APP_VERSION_FILE, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    return data && data.version ? data : null;
  } catch (error) {
    return null;
  }
}

function versionParts(text) {
  return String(text || '').replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
}

/* "1.10" is newer than "1.9", so compare numbers, not text. */
function isNewerVersion(candidate, current) {
  const left = versionParts(candidate);
  const right = versionParts(current);
  if (!left.length || !right.length) return false;
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] || 0;
    const b = right[index] || 0;
    if (a !== b) return a > b;
  }
  return false;
}

/* Ask GitHub for the newest release, at most once every 12 hours. */
async function checkForRelease() {
  if (!state.appVersion) state.appVersion = await readAppVersion();
  if (!state.appVersion) return;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(RELEASE_CHECK_KEY) || 'null');
  } catch (error) {
    saved = null;
  }
  let tag = saved && Number.isFinite(saved.checkedAt) && Date.now() - saved.checkedAt < RELEASE_CHECK_MS
    ? saved.tag
    : '';
  if (!tag) {
    try {
      const response = await fetch(RELEASE_API, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!response.ok) return;
      const data = await response.json();
      tag = data.tag_name || '';
      try {
        localStorage.setItem(RELEASE_CHECK_KEY, JSON.stringify({ checkedAt: Date.now(), tag }));
      } catch (error) {
        /* private mode: ask again on the next start */
      }
    } catch (error) {
      return; /* no network now; try on the next start */
    }
  }
  if (tag && isNewerVersion(tag, state.appVersion.version)) {
    state.newerRelease = tag.replace(/^v/i, '');
    renderModeNote();
  }
}

/* build-info.json says if the build used live headlines or the saved copy. */
async function readBuildInfo() {
  try {
    const response = await fetch('./build-info.json', { cache: 'no-store' });
    return response.ok ? await response.json() : null;
  } catch (error) {
    return null;
  }
}

async function load({ force = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  const started = performance.now();
  setRefreshing(true);
  if (!state.stories.length) {
    paintSkeletons();
    setStatus('Fetching feeds…', true);
  }

  try {
    const data = await fetchPayload(`./api/news${force ? '?refresh=1' : ''}`);
    applyPayload(data);
    state.mode = 'live';
    state.stale = Boolean(data.stale);
  } catch (error) {
    console.warn('[pulse] live feed unavailable:', error.message);
    try {
      /* GitHub Pages and other static hosts serve this file. */
      applyPayload(await fetchPayload('./pulse-news.json'));
      state.mode = 'snapshot';
      state.stale = false;
              state.buildInfo = await readBuildInfo();
        /* The packaged app keeps the newest copy it downloaded from the site. */
        const saved = isPackagedApp() ? readSiteCopy() : null;
        const shippedAt = Date.parse((state.buildInfo && state.buildInfo.fetchedAt) || "");
        if (saved && Date.parse(saved.fetchedAt) > (Number.isFinite(shippedAt) ? shippedAt : 0)) {
          applySiteCopy(saved);
        } else {
          loadPreviews();
        }
    } catch (snapshotError) {
      console.warn('[pulse] snapshot unavailable:', snapshotError.message);
      state.stories = normalise(mockStories());
      state.health = new Map();
      state.fetchedAt = new Date().toISOString();
      state.mode = 'demo';
      state.stale = false;
    }
  }

  annotateCoverage(state.stories);

  const elapsed = performance.now() - started;
  setTimeout(() => setRefreshing(false), Math.max(0, 620 - elapsed));
  state.loading = false;

  state.limit = PAGE_SIZE;
  render({ animate: true });
  renderHealth();
  notifyTracked();
  try { localStorage.setItem(STORAGE.lastVisit, String(Date.now())); } catch { /* private mode */ }
  if (state.stale && !load.retried) {
    load.retried = true;
    clearTimeout(load.savedTimer);
    load.savedTimer = setTimeout(() => load({ force: true }), 2600);
  }
  if (!state.stale) load.retried = false;
  if (state.mode === 'live') {
    prefetchFollowed();
    loadFactChecks();
    fetch('/api/health/history')
      .then((response) => (response.ok ? response.json() : {}))
      .then((data) => { state.healthHistory = data; })
      .catch(() => undefined);
  }

  /* An installed APK may find newer news on the published site. */
  if (isPackagedApp()) refreshFromSite();
  /* And it says when a newer build of the app is out. */
  if (isPackagedApp()) checkForRelease();

  if (force) {
    const count = state.stories.length.toLocaleString();
    showToast(
      state.mode === 'live'
        ? `Updated — ${count} live stories across ${state.totalSources} outlets`
        : state.mode === 'snapshot'
          ? `Updated — ${count} stories from the bundled snapshot`
          : 'Feeds unreachable — showing the demo feed'
    );
  }
}

/* ─────────────────────────────  Filtering  ────────────────────────────── */

const storyText = (story) => `${story.title} ${story.preview || ''}`.toLowerCase();
const isMuted = (story) => state.muted.some((word) => storyText(story).includes(word));

/* Short words like "f1" need a word boundary so they do not match inside
   longer words; longer terms are plain substring checks. */
const termPatterns = new Map();

function termHit(text, term) {
  if (term.length > 3) return text.includes(term);
  let pattern = termPatterns.get(term);
  if (!pattern) {
    pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, 'i');
    termPatterns.set(term, pattern);
  }
  return pattern.test(text);
}

function cornerMatch(story, corner) {
  if (corner.children.some((child) => subMatch(story, child))) return true;
  return Boolean(corner.category && story.categories.includes(corner.category));
}

function parseSearch(query) {
  const ops = { source: '', before: 0, after: 0, saved: false };
  const text = String(query || '').replace(/\b(source|before|after|saved):("[^"]*"|\S+)/gi, (all, key, raw) => {
    const name = key.toLowerCase();
    const value = raw.replace(/^"|"$/g, '').trim().toLowerCase();
    if (name === 'source') ops.source = value;
    else if (name === 'saved') ops.saved = ['1', 'yes', 'true', 'on'].includes(value);
    else {
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(year, (month || 1) - 1, day || 1);
      if (Number.isFinite(date.getTime())) {
        if (name === 'before') {
          date.setHours(23, 59, 59, 999);
          ops.before = date.getTime();
        } else {
          date.setHours(0, 0, 0, 0);
          ops.after = date.getTime();
        }
      }
    }
    return ' ';
  });
  const clean = text.trim().toLowerCase();
  return { ...ops, terms: clean.split(/\s+/).filter(Boolean), text: clean };
}

function matches(story) {
  if (state.category !== 'all' && !story.categories.includes(state.category)) return false;
  if (state.sources.size && !state.sources.has(story.source)) return false;
  if (state.hidden.size && state.hidden.has(story.source)) return false;
  if (isMuted(story)) return false;
  if (state.channel) {
    const channel = state.channels.find((item) => item.id === state.channel);
    if (channel && !channel.terms.some((term) => storyText(story).includes(term))) return false;
  }
  if (state.corner && !state.sub) {
    const corner = activeCorner();
    if (corner && !cornerMatch(story, corner)) return false;
  }
  if (state.sub) {
    const child = activeChildren().find((item) => item.id === state.sub);
    if (child && !subMatch(story, child)) return false;
  }
  if (state.savedOnly && !state.saved.has(story.id)) return false;
  if (state.savedOnly && state.folderFilter !== null && (state.folderMap[story.id] || '') !== state.folderFilter) return false;
  if (state.watchOnly && !watchHits(story)) return false;
  if (state.blindspotOnly && !blindspotInfo(story)) return false;
  const ops = state.searchOps;
  if (ops.source) {
    const id = story.source.toLowerCase();
    const name = (story.sourceName || '').toLowerCase();
    if (id !== ops.source && !name.includes(ops.source)) return false;
  }
  if (ops.saved && !state.saved.has(story.id)) return false;
  if (ops.after || ops.before) {
    const stamp = Date.parse(story.published) || 0;
    if (!stamp) return false;
    if (ops.after && stamp < ops.after) return false;
    if (ops.before && stamp > ops.before) return false;
  }
  if (state.terms.length) {
    const haystack = `${storyText(story)} ${story.sourceName} ${cachedReaderText(story).toLowerCase()}`;
    if (!state.terms.every((term) => haystack.includes(term))) return false;
  }
  return true;
}

let readCacheMemo = null;

function cachedReaderText(story) {
  if (!readCacheMemo) readCacheMemo = readCache();
  const entry = readCacheMemo[story.url];
  return entry?.paragraphs?.length ? entry.paragraphs.join(' ') : '';
}

function buildAffinity() {
  const cats = new Map();
  const sources = new Map();
  for (const story of state.stories) {
    const weight = (state.saved.has(story.id) ? 3 : 0) + (state.read.has(story.id) ? 1 : 0);
    if (!weight) continue;
    for (const cat of story.categories) cats.set(cat, (cats.get(cat) || 0) + weight);
    sources.set(story.source, (sources.get(story.source) || 0) + weight);
  }
  return { cats, sources };
}

function forYouScore(story) {
  const affinity = state.affinity;
  let score = state.followed.has(story.source) ? 3 : 0;
  for (const cat of story.categories) score += affinity.cats.get(cat) || 0;
  score += affinity.sources.get(story.source) || 0;
  if (state.saved.has(story.id)) score += 2;
  if (state.read.has(story.id)) score -= 2;
  return score;
}

const SORTERS = {
  recent: (a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0),
  oldest: (a, b) => (Date.parse(a.published) || 0) - (Date.parse(b.published) || 0),
  coverage: (a, b) =>
    (b.clusterSize || 1) - (a.clusterSize || 1) || SORTERS.recent(a, b),
  forYou: (a, b) => forYouScore(b) - forYouScore(a) || SORTERS.recent(a, b)
};

function filterStories() {
  const parsed = parseSearch(state.query);
  state.searchOps = parsed;
  state.searchText = parsed.text;
  state.terms = parsed.terms;
  if (state.sort === 'forYou') state.affinity = buildAffinity();
  const sorter = SORTERS[state.sort] || SORTERS.recent;
  const sorted = state.stories
    .filter(matches)
    .filter((story) => !state.onlyNew || (state.lastVisit && (Date.parse(story.published) || 0) > state.lastVisit))
    .sort((a, b) => {
      const pa = state.pinned.has(a.id) ? 0 : 1;
      const pb = state.pinned.has(b.id) ? 0 : 1;
      return pa - pb || sorter(a, b);
    });
  if (!state.query.trim()) return sorted;
  /* During a search, show one card per event instead of one per outlet. */
  const seen = new Set();
  return sorted.filter((story) => {
    const key = story.cluster || story.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* ─────────────────────────────  Rendering  ────────────────────────────── */

function sourceMeta(story) {
  return SOURCE_BY_ID[story.source] || { color: '#7b8794' };
}

function storyCategory(story) {
  if (state.category !== 'all' && story.categories.includes(state.category)) return state.category;
  return story.categories[0] || 'world';
}

/* Wires like Reuters and AP ship no summary, so give those cards a readable
   two-sentence lead instead of an empty block. */
const PREVIEW_LEADS = [
  (name) => `Reporting from ${name}. Open the story for the full report and the latest updates.`,
  (name) => `${name} has the details. Follow the link to read the complete article.`,
  (name) => `Full coverage from ${name}. Tap through for context, quotes and reaction.`,
  (name) => `Fresh from ${name}. Open the original article to read the whole story.`
];

function previewFor(story) {
  const preview = String(story.preview || '').trim();
  if (preview.length > 48) return preview;
  if (preview.length > 4) return `${preview} Full report from ${story.sourceName}.`;
  return PREVIEW_LEADS[hashString(story.title) % PREVIEW_LEADS.length](story.sourceName);
}

const FACT_STOP = new Set(
  ('the a an and or but of to in on for with at by from is are was were be been it its this that as says said ' +
    'after before over under new news report reports live update updates video watch what who how why when where').split(' ')
);
const factMatchesCache = new Map();

function factTokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 3 && !FACT_STOP.has(token));
}

/* Only a close headline match counts. A shared name alone is not enough. */
function factMatches(story, limit = 3) {
  if (!state.factChecks.length) return [];
  const key = `${story.id}:${state.factChecks.length}`;
  let matches = factMatchesCache.get(key);
  if (!matches) {
    const words = new Set(factTokens(story.title));
    const scored = [];
    if (words.size >= 3) {
      for (const item of state.factChecks) {
        const shared = new Set(factTokens(item.title).filter((word) => words.has(word))).size;
        const score = shared / Math.max(4, words.size);
        if (shared >= 3 && score >= 0.34) scored.push({ item, score });
      }
      scored.sort((a, b) => b.score - a.score);
    }
    matches = scored.slice(0, limit).map((row) => row.item);
    factMatchesCache.set(key, matches);
  }
  return matches;
}

function factMatch(story) {
  return factMatches(story, 1)[0] || null;
}

function shortFactTitle(title) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  return clean.length > 62 ? `${clean.slice(0, 59)}…` : clean;
}

let factChecksLoaded = false;

async function loadFactChecks() {
  if (factChecksLoaded) return;
  factChecksLoaded = true;
  try {
    const response = await fetch('/api/factchecks');
    if (!response.ok) throw new Error('bad status');
    const data = await response.json();
    state.factChecks = Array.isArray(data.items) ? data.items : [];
    state.factChecksReady = true;
    factMatchesCache.clear();
    if (state.stories.length) render({ animate: false });
  } catch {
    factChecksLoaded = false;
  }
}

function readingMinutes(story) {
  const words = `${story.title} ${story.preview || ''}`.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(12, Math.round(words / 200) || 1));
}

function cardHtml(story, index, animate) {
  const category = storyCategory(story);
  const meta = CATEGORY_META[category] || { label: 'News' };
  const colour = sourceMeta(story).color;
  const hasImage = Boolean(story.image);
  const image = story.image || artFor(category, story.title);
  const url = escapeHtml(story.url);
  const published = story.published;
  const stamp = published ? timeAgo(published) : 'time unknown';
  const absolute = published ? new Date(published).toLocaleString() : '';
  const style = animate
    ? `--i:${Math.min(index, 18)}`
    : 'animation:none';
  const saved = state.saved.has(story.id);
  const watched = watchHits(story);
  const blind = blindspotInfo(story);
  const pinned = state.pinned.has(story.id);
  const factCheck = factMatch(story);
  const outletCount = story.clusterSize || 1;
  const factLabel = factCheck
    ? `Published: ${shortFactTitle(factCheck.title)}`
    : state.factChecksReady
      ? `No published match · ${outletCount} outlet${outletCount === 1 ? '' : 's'}`
      : `Check this story · ${outletCount} outlet${outletCount === 1 ? '' : 's'}`;
  /* The static snapshot has no fact-check service, so do not show the link. */
  const factRow = state.mode === 'snapshot'
    ? ''
    : `<div class="fact-row${factCheck ? ' is-matched' : ''}">
          <span class="fact-tag">Fact check</span>
          <button class="fact-link" type="button" data-factcheck="${escapeHtml(story.id)}"
            title="Open fact-check details">${escapeHtml(factLabel)}</button>
        </div>`;
  const isNew = Boolean(state.lastVisit && published && Date.parse(published) > state.lastVisit);
  let matchNote = '';
  const savedText = cachedReaderText(story).toLowerCase();
  if (state.terms.length && savedText && state.terms.every((term) => savedText.includes(term))) {
    matchNote += '<p class="match-line">Match in saved article text</p>';
  }
  if (state.sub) {
    const child = activeChildren().find((item) => item.id === state.sub);
    const term = child?.terms.find((item) => termHit(storyText(story), item));
    if (term) matchNote = `<p class="match-line">Matched “${escapeHtml(term)}”</p>`;
  }
  const folder = state.folderMap[story.id] || '';
  const folderPick = state.savedOnly && state.saved.has(story.id) && state.folders.length
    ? `<select class="folder-select" data-folder-for="${escapeHtml(story.id)}" aria-label="Folder for this story">
         <option value="">Unfiled</option>
         ${state.folders.map((item) => `<option value="${escapeHtml(item.id)}"${item.id === folder ? ' selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}
       </select>`
    : '';
  const classes = ['card'];
  if (state.read.has(story.id)) classes.push('is-read');
  if (watched) classes.push('is-watched');
  if (pinned) classes.push('is-pinned');

  const coverage = story.coverage || [];
  let coverageHtml = '';
  if (coverage.length && story.cluster) {
    const shown = coverage.slice(0, 8);
    const names = coverage.slice(0, 3).map((o) => escapeHtml(o.name)).join(', ');
    const extra = coverage.length > 3 ? ` +${coverage.length - 3}` : '';
    const plural = coverage.length === 1 ? 'outlet' : 'outlets';
    coverageHtml = `
      <div class="coverage" role="button" tabindex="0" data-cluster="${escapeHtml(story.cluster)}"
           aria-label="Also covered by ${coverage.length} ${plural}. Show every outlet on this story.">
        <div class="coverage-bar" aria-hidden="true">
          ${shown.map((o) => `<i style="--c:${escapeHtml(o.color)}"></i>`).join('')}
        </div>
        <p class="coverage-line">
          <strong>Also covered by ${coverage.length} ${plural}</strong>
          <span class="coverage-names">${names}${extra}</span>
          ${blind ? `<span class="blindspot-tag">${LEAN_LABELS[blind.side]}-only</span>` : ''}
        </p>
      </div>`;
  }

  return `
    <article class="${classes.join(' ')}" tabindex="0" aria-labelledby="title-${escapeHtml(story.id)} source-${escapeHtml(story.id)}"
             data-id="${escapeHtml(story.id)}" data-day="${escapeHtml(dayKey(published))}" data-cluster="${escapeHtml(story.cluster || '')}" style="${style}">
      <div class="card-media">
        <img src="${escapeHtml(image)}" alt="" loading="lazy" decoding="async"
             referrerpolicy="no-referrer" data-cat="${escapeHtml(category)}"
             data-seed="${escapeHtml(story.title)}"${hasImage ? '' : ` data-article="${url}"`} />
        <span class="badge badge-cat" style="--cat:var(--cat-${escapeHtml(category)})">${escapeHtml(meta.label)}</span>
        ${pinned ? '<span class="badge badge-pin">Pinned</span>' : ''}
        ${isNew ? '<span class="badge badge-new">New</span>' : ''}
        <span class="badge badge-src source-link" role="button" tabindex="0" data-source="${escapeHtml(story.source)}"
              title="Open ${escapeHtml(story.sourceName)} page">${escapeHtml(story.sourceName)}</span>
        ${watched ? '<span class="badge badge-watch">Following</span>' : ''}
        <button class="save-btn${saved ? ' is-on' : ''}" type="button" data-save="${escapeHtml(story.id)}"
                aria-pressed="${saved}" aria-label="${saved ? 'Remove from saved' : 'Save for later'}"
                title="${saved ? 'Remove from saved' : 'Save for later'}">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true">
            <path d="M12 3.8 14.6 9l5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.8 1-5.8L3.6 9.8 9.4 9Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="pin-btn${pinned ? ' is-on' : ''}" type="button" data-pin="${escapeHtml(story.id)}"
                aria-pressed="${pinned}" aria-label="${pinned ? 'Unpin story' : 'Pin to the top'}"
                title="${pinned ? 'Unpin story' : 'Pin to the top'}">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
            <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
            <path d="M12 14v7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
      <div class="card-body">
        <h3 class="card-title">
          <a id="title-${escapeHtml(story.id)}" href="${url}" target="_blank" rel="noopener noreferrer">${highlight(story.title, state.searchText)}</a>
        </h3>
        <p class="card-preview">${highlight(previewFor(story), state.searchText)}</p>
        ${matchNote}
        ${coverageHtml}
        <div class="card-foot">
          <span class="src-pip" style="--c:${escapeHtml(colour)}" aria-hidden="true"></span>
          <span id="source-${escapeHtml(story.id)}" class="card-source source-link" role="button" tabindex="0" data-source="${escapeHtml(story.source)}">${escapeHtml(story.sourceName)}</span>
          ${leanChip(story.source)}
          <span class="dotsep" aria-hidden="true">·</span>
          <time datetime="${escapeHtml(published || '')}" title="${escapeHtml(absolute)}">${stamp}</time>
          <span class="dotsep" aria-hidden="true">·</span>
          <span>${readingMinutes(story)} min read</span>
          ${folderPick}
          <svg class="go-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
            <path d="M8 16 16 8M9 8h7v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        ${factRow}
      </div>
    </article>`;
}

function paintSkeletons(count = 9) {
  el.grid.innerHTML = Array.from({ length: count }, () => `
    <div class="skel-card" aria-hidden="true">
      <div class="skel skel-media"></div>
      <div class="skel-body">
        <div class="skel skel-line w90"></div>
        <div class="skel skel-line w70"></div>
        <div class="skel skel-line w50"></div>
      </div>
    </div>`).join('');
  el.grid.setAttribute('aria-busy', 'true');
}

function dayKey(iso) {
  const stamp = Date.parse(iso || '');
  if (!Number.isFinite(stamp)) return 'unknown';
  const date = new Date(stamp);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(iso) {
  const stamp = Date.parse(iso || '');
  if (!Number.isFinite(stamp)) return 'Date unknown';
  const date = new Date(stamp);
  const today = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(date, today)) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

function cardsHtml(list, animate, start = 0, previousDay = '') {
  let day = previousDay;
  let html = '';
  list.forEach((story, index) => {
    const key = dayKey(story.published);
    if (key !== day) {
      html += `<h2 class="day-head">${escapeHtml(dayLabel(story.published))}</h2>`;
      day = key;
    }
    html += cardHtml(story, start + index, animate);
  });
  return html;
}

function paintGrid(list, animate) {
  el.grid.removeAttribute('aria-busy');
  const slice = list.slice(0, state.limit);

  if (!slice.length) {
    el.grid.innerHTML = '';
    el.empty.hidden = false;
    el.loadMore.hidden = true;
    return;
  }

  el.empty.hidden = true;
  el.grid.innerHTML = cardsHtml(slice, animate);
  fixMissingImages(slice);
  updateLoadMore(list);
}

function updateLoadMore(list) {
  const remaining = list.length - state.limit;
  if (remaining <= 0) {
    el.loadMore.hidden = true;
    return;
  }
  el.loadMore.hidden = false;
  el.loadMore.textContent = `Load ${Math.min(PAGE_SIZE, remaining)} more · ${remaining} left`;
}

function tabOrder() {
  const ids = CATEGORIES.map((cat) => cat.id);
  const saved = Array.isArray(state.tabOrder) ? state.tabOrder.filter((id) => ids.includes(id)) : [];
  return [...saved, ...ids.filter((id) => !saved.includes(id))];
}

function channelCount(channel) {
  return state.stories.filter((story) =>
    !isMuted(story) && channel.terms.some((term) => storyText(story).includes(term))
  ).length;
}

function activeTabId() {
  if (state.corner) return `co:${state.corner}`;
  return state.channel ? `ch:${state.channel}` : state.category;
}

function subMatch(story, child) {
  const text = storyText(story);
  return child.terms.some((term) => termHit(text, term));
}

function activeCorner() {
  return CORNERS.find((item) => item.id === state.corner) || null;
}

function activeChildren() {
  const corner = activeCorner();
  return corner ? corner.children : (SUBS[state.category] || []);
}

function activeLabel() {
  return activeCorner()?.label || CATEGORY_META[state.category]?.label || 'All';
}

function subCount(child) {
  const corner = activeCorner();
  if (corner) {
    return state.stories.filter((story) =>
      !isMuted(story) && (child ? subMatch(story, child) : cornerMatch(story, corner))
    ).length;
  }
  if (!SUBS[state.category]) return 0;
  return state.stories.filter((story) =>
    !isMuted(story) &&
    story.categories.includes(state.category) &&
    (!child || subMatch(story, child))
  ).length;
}

function renderSubnav() {
  const children = activeChildren();
  if (!children.length) {
    el.subnav.hidden = true;
    el.subnav.innerHTML = '';
    return;
  }
  const live = children
    .map((child) => ({ child, count: subCount(child) }))
    .filter((row) => row.count > 1);
  el.subnav.hidden = live.length === 0;
  if (!live.length) {
    el.subnav.innerHTML = '';
    return;
  }
  const chip = (child, label, count) => {
    const value = child ? child.id : '';
    const on = (child ? child.id : null) === state.sub;
    const words = child ? child.terms.join(', ') : `Every story in ${activeLabel()}`;
    return `<button class="sub-pill${on ? ' is-on' : ''}" type="button" role="tab" aria-selected="${on}"
      data-sub="${escapeHtml(value)}" title="${escapeHtml(words)}">${escapeHtml(label)}<span class="sub-count">${count}</span></button>`;
  };
  el.subnav.innerHTML = chip(null, `All ${activeLabel()}`, subCount(null)) +
    live.map((row) => chip(row.child, row.child.label, row.count)).join('');
}

function renderCategories() {
  if (el.categories.dataset.wired !== '1') {
    el.categories.dataset.wired = '1';

    el.categories.addEventListener('click', (event) => {
      if (event.target.closest('[data-new-channel]')) {
        openChannels();
        return;
      }
      const cornerBtn = event.target.closest('[data-corner]');
      if (cornerBtn) {
        const id = cornerBtn.dataset.corner;
        if (state.corner === id && !state.sub) return;
        state.corner = id;
        state.sub = null;
        state.channel = null;
        state.category = 'all';
        state.folderFilter = null;
        state.sources.clear();
        state.limit = PAGE_SIZE;
        closeSourceMenu();
        updateSourceLabel();
        render({ animate: true });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const button = event.target.closest('[data-cat]');
      if (!button) return;
      const next = button.dataset.cat;
      const isChannel = next.startsWith('ch:');
      if (!isChannel && next === state.category && !state.channel && !state.corner && !state.sub) return;
      state.corner = null;
      state.sub = null;
      state.channel = isChannel ? next.slice(3) : null;
      state.category = isChannel ? 'all' : next;
      state.folderFilter = null;
      state.sources.clear();
      state.limit = PAGE_SIZE;
      closeSourceMenu();
      syncCategories();
      updateSourceLabel();
      render({ animate: true });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    el.subnav.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-sub]');
      if (!chip) return;
      const next = chip.dataset.sub || null;
      if (next === state.sub) return;
      state.sub = next;
      state.limit = PAGE_SIZE;
      render({ animate: true });
    });

    el.categories.addEventListener('dragstart', (event) => {
      const pill = event.target.closest('[data-cat]:not([data-cat^="ch:"])');
      if (!pill) return;
      el.categories.dataset.dragPill = pill.dataset.cat;
      pill.classList.add('is-dragging');
      event.dataTransfer?.setData('text/plain', pill.dataset.cat);
    });

    el.categories.addEventListener('dragend', () => {
      el.categories.dataset.dragPill = '';
      el.categories.querySelectorAll('.is-dragging').forEach((pill) => pill.classList.remove('is-dragging'));
    });

    el.categories.addEventListener('dragover', (event) => {
      if (event.target.closest('[data-cat]')) event.preventDefault();
    });

    el.categories.addEventListener('drop', (event) => {
      const target = event.target.closest('[data-cat]');
      const source = el.categories.dataset.dragPill;
      if (!target || !source || source === target.dataset.cat) return;
      event.preventDefault();
      const order = tabOrder().filter((id) => id !== source);
      const at = order.indexOf(target.dataset.cat);
      order.splice(at < 0 ? order.length : at, 0, source);
      state.tabOrder = order;
      try { localStorage.setItem(STORAGE.tabs, JSON.stringify(order)); } catch { /* private mode */ }
      renderCategories();
      showToast('Tab order saved');
    });
  }

  const active = activeTabId();
  el.categories.innerHTML = tabOrder().filter((id) => id !== 'sports').map((id) => {
    const cat = CATEGORY_META[id];
    if (!cat) return '';
    return `<button class="pill" role="tab" type="button" data-cat="${id}" draggable="true"
            aria-selected="${id === active}">
      <span>${escapeHtml(cat.label)}</span>
      <span class="pill-count" data-count="${id}">0</span>
      <span class="pill-unread" hidden></span>
    </button>`;
  }).join('') + CORNERS.map((corner) => `
    <button class="pill pill-corner" role="tab" type="button" data-corner="${corner.id}"
            aria-selected="${active === `co:${corner.id}`}">
      <span>${escapeHtml(corner.label)}</span>
      <span class="pill-count">0</span>
      <span class="pill-unread" hidden></span>
    </button>`).join('') + state.channels.map((channel) => `
    <button class="pill" role="tab" type="button" data-cat="ch:${escapeHtml(channel.id)}"
            aria-selected="${active === `ch:${channel.id}`}" title="${escapeHtml(channel.terms.join(', '))}">
      <span>${escapeHtml(channel.name)}</span>
      <span class="pill-count" data-count="ch:${escapeHtml(channel.id)}">0</span>
      <span class="pill-unread" hidden></span>
    </button>`).join('') +
    '<button class="pill pill-add" type="button" data-new-channel aria-label="Make a channel">+ Channel</button>';

  for (const button of el.categories.querySelectorAll('[data-cat]')) {
    const id = button.dataset.cat;
    let count = 0;
    let fresh = 0;
    if (id === 'all') {
      const live = state.stories.filter((story) => !isMuted(story));
      count = live.length;
      fresh = live.filter((story) => !state.read.has(story.id)).length;
    } else if (id.startsWith('ch:')) {
      const channel = state.channels.find((item) => item.id === id.slice(3));
      count = channel ? channelCount(channel) : 0;
      if (channel) {
        fresh = state.stories.filter((story) =>
          !isMuted(story) && !state.read.has(story.id) &&
          channel.terms.some((term) => storyText(story).includes(term))
        ).length;
      }
    } else {
      const live = state.stories.filter((story) => !isMuted(story) && story.categories.includes(id));
      count = live.length;
      fresh = live.filter((story) => !state.read.has(story.id)).length;
    }
    const badge = button.querySelector('[data-count]');
    if (badge) badge.textContent = count;
    const unreadBadge = button.querySelector('.pill-unread');
    if (unreadBadge) {
      unreadBadge.textContent = fresh;
      unreadBadge.hidden = fresh === 0;
    }
  }

  for (const button of el.categories.querySelectorAll('[data-corner]')) {
    const corner = CORNERS.find((item) => item.id === button.dataset.corner);
    const badge = button.querySelector('.pill-count');
    if (corner && badge) {
      const live = state.stories.filter((story) => !isMuted(story) && cornerMatch(story, corner));
      badge.textContent = live.length;
      const unreadBadge = button.querySelector('.pill-unread');
      if (unreadBadge) {
        const fresh = live.filter((story) => !state.read.has(story.id)).length;
        unreadBadge.textContent = fresh;
        unreadBadge.hidden = fresh === 0;
      }
    }
  }

  renderSubnav();
}

function syncCategories() {
  const active = activeTabId();
  for (const button of el.categories.querySelectorAll('[data-cat]')) {
    button.setAttribute('aria-selected', String(button.dataset.cat === active));
  }
  for (const button of el.categories.querySelectorAll('[data-corner]')) {
    button.setAttribute('aria-selected', String(`co:${button.dataset.corner}` === active));
  }
}

function healthFor(sourceId) {
  const entry = state.health.get(sourceId);
  if (entry) return { count: entry.count, quiet: !entry.ok };
  const count = state.stories.filter((story) => story.source === sourceId).length;
  return { count, quiet: count === 0 };
}

function renderSourceMenu() {
  const categories = state.category === 'all'
    ? CATEGORIES.filter((c) => c.id !== 'all')
    : CATEGORIES.filter((c) => c.id === state.category);

  const seen = new Set();
  const groups = [];

  let dead = 0;

  for (const cat of categories) {
    const rows = [...state.catalog.values()].filter((s) => (s.categories || []).includes(cat.id) && !seen.has(s.id));
    rows.forEach((s) => seen.add(s.id));
    const visible = rows.filter((s) => !state.hidden.has(s.id) || state.showHidden);
    if (!visible.length) continue;

    groups.push(`
      <div class="source-group-label">${escapeHtml(cat.label)}</div>
      ${visible.map((source) => {
        const health = state.health.get(source.id);
        const { count, quiet } = healthFor(source.id);
        const broken = Boolean(health && !health.ok);
        if (broken) dead += 1;
        const hidden = state.hidden.has(source.id);
        const note = source.note
          || (broken ? `Feed problem: ${health.error || 'unavailable'}` : '')
          || (quiet ? 'No fresh stories right now' : '');
        const classes = ['source-row'];
        if (quiet) classes.push('is-quiet');
        if (broken) classes.push('is-dead');
        if (hidden) classes.push('is-hidden-src');
        const dot = broken ? 'is-dead' : quiet ? 'is-quiet' : 'is-ok';
        return `
          <label class="${classes.join(' ')}" title="${escapeHtml(source.name)}${note ? ` — ${escapeHtml(note)}` : ''}">
            <input type="checkbox" value="${source.id}" ${state.sources.has(source.id) ? 'checked' : ''} ${hidden ? 'disabled' : ''} />
            <span class="pip" style="--c:${escapeHtml(source.color)}"></span>
            <span class="name">${escapeHtml(source.name)}</span>
            <span class="status-dot ${dot}" aria-hidden="true"></span>
            ${hidden
              ? `<button class="link-btn source-unhide" type="button" data-unhide="${source.id}">Show</button>`
              : `<span class="count">${count}</span>`}
            ${source.custom ? `<button class="link-btn source-unhide" type="button" data-remove-feed="${source.id}" title="Remove this feed">Remove</button>` : ''}
          </label>`;
      }).join('')}
    `);
  }

  el.sourceList.innerHTML = groups.join('') || '<p class="watch-empty" style="padding:10px 12px">No outlets here.</p>';

  const hiddenCount = state.hidden.size;
  el.hideDead.hidden = dead === 0;
  el.hideDead.textContent = `Hide dead outlets (${dead})`;
  el.showHidden.hidden = hiddenCount === 0;
  el.showHidden.textContent = state.showHidden ? 'Hide hidden again' : `Show hidden (${hiddenCount})`;
}

function updateSourceLabel() {
  const size = state.sources.size;
  el.sourceBtn.classList.toggle('is-active', size > 0);
  if (!size) {
    el.sourceBtnLabel.textContent = 'All sources';
    return;
  }
  if (size === 1) {
    const [id] = state.sources;
    el.sourceBtnLabel.textContent = metaFor(id)?.name || '1 source';
    return;
  }
  const [first] = state.sources;
  el.sourceBtnLabel.textContent = `${metaFor(first)?.name || 'Source'} +${size - 1}`;
}

function renderStatus() {
  const outlets = new Set(state.visible.map((story) => story.source)).size;
  const shown = state.visible.length;
  const total = state.stories.length;

  el.status.classList.toggle('is-offline', state.mode !== 'live');

  if (state.mode === 'demo') {
    setStatus(`Demo feed · ${shown} of ${total} stories`);
    return;
  }

  const parts = [
    `${shown.toLocaleString()} ${shown === 1 ? 'story' : 'stories'}`,
    `${outlets} ${outlets === 1 ? 'outlet' : 'outlets'}`
  ];
  if (state.mode === 'snapshot') parts.push('snapshot');
  if (shown !== total) parts.push(`${total.toLocaleString()} total`);
  const unread = state.visible.filter((story) => !state.read.has(story.id)).length;
  if (unread && unread < shown) parts.push(`${unread} unread`);
  const fresh = state.lastVisit
    ? state.visible.filter((story) => (Date.parse(story.published) || 0) > state.lastVisit).length
    : 0;
  if (fresh) parts.push(`${fresh} new`);
  if (state.query.trim()) parts.push('one per story');
  if (state.fetchedAt) parts.push(`updated ${timeAgo(state.fetchedAt)}`);
  setStatus(parts.join(' · '));
}

function setStatus(text, loading = false) {
  el.statusText.textContent = text;
  el.status.classList.toggle('is-loading', loading);
}

function renderModeNote() {
  document.body.dataset.mode = state.mode;
  if (state.mode === 'demo') {
    el.modeNote.hidden = false;
    el.modeNote.innerHTML =
      '<strong>Live feeds unavailable.</strong> Showing a bundled demo feed so the layout stays full. ' +
      'Start the app with <strong>npm start</strong> to pull real headlines.';
  } else if (state.mode === 'snapshot') {
    el.modeNote.hidden = false;
    const info = state.buildInfo || {};
    const origin = state.fromSite
      ? 'Showing headlines downloaded from the published site.'
      : info.source === 'saved copy'
      ? 'Showing the last saved headlines, because the live fetch failed when this page was built.'
      : info.source === 'live'
        ? 'Showing headlines from the live feeds.'
        : 'The source of these headlines is not known. They came with the page.';
    const when = info.fetchedAt ? ` Fetched ${timeAgo(info.fetchedAt)}.` : '';
    const at = Date.parse(info.fetchedAt);
    const old = Number.isFinite(at) && Date.now() - at > STALE_AFTER_MS;
    const sources = [...state.health.values()];
    const failed = sources.filter((source) => source.ok === false).length;
    const silent = sources.length && failed
      ? `<span class="mode-line">${failed} of ${sources.length} outlets did not answer when this page was built.</span>`
      : '';
    /* The packaged app knows its own version and can name a newer release. */
    const version = state.appVersion
      ? '<span class="mode-line">Pulse ' + escapeHtml(state.appVersion.version) +
        (state.newerRelease
          ? ` · a newer release is out: <a class="mode-link" href="${RELEASES_URL}">${escapeHtml(state.newerRelease)}</a>`
          : '') +
        '</span>'
      : '';
    /* The packaged app is not a static site, and it is not the desktop app. */
    const packaged = isPackagedApp();
    const lead = packaged ? '<strong>Pulse app.</strong>' : '<strong>Static site.</strong>';
    const tail = packaged
      ? ' Live feeds and reader tools need the ' +
        `<a class="mode-link" href="${RELEASES_URL}">desktop app (Flatpak)</a>.`
      : ' Live feeds and reader tools need the ' +
        `<a class="mode-link" href="${RELEASES_URL}">desktop app (APK or Flatpak)</a>.`;
    const stale = old
      ? packaged
        ? ` <strong>These headlines are more than ${STALE_AFTER_HOURS} hours old. The published site may not have updated.</strong>`
        : ` <strong>These headlines are more than ${STALE_AFTER_HOURS} hours old. The daily build may have stopped.</strong>`
      : '';
    el.modeNote.innerHTML = `${lead} ${origin}${when}${stale}${tail}${silent}${version}`;
    el.modeNote.classList.toggle('is-old', old);
  } else {
    el.modeNote.hidden = true;
  }
}

function renderFooter() {
  const names = [...state.catalog.values()].map((s) => s.name).join(' · ');
  el.footSources.textContent = `${state.catalog.size} sources: ${names}`;
}

/* A button that shows only the stories that arrived since the last visit. */
function renderNewButton() {
  const count = state.lastVisit
    ? state.stories.filter((story) => (Date.parse(story.published) || 0) > state.lastVisit).length
    : 0;
  el.newBtn.hidden = !count && !state.onlyNew;
  el.newBtn.textContent = state.onlyNew ? 'Show every story' : `New since your visit · ${count}`;
  el.newBtn.setAttribute('aria-pressed', String(state.onlyNew));
}

function render({ animate = false } = {}) {
  /* A selected chip that dropped below the two-story rule goes back to All. */
  if (state.sub) {
    const child = activeChildren().find((item) => item.id === state.sub);
    if (!child || subCount(child) < 2) state.sub = null;
  }
  state.visible = filterStories();
  renderNewButton();
  renderCategories();
  renderStatus();
  renderModeNote();
  renderFooter();
  updateToolCounts();
  renderTrending();
  renderFolders();

  const heading = el.empty.querySelector('h2');
  const hint = el.empty.querySelector('p');
  if (state.savedOnly) {
    heading.textContent = 'No saved stories yet';
    hint.textContent = 'Tap the star on any card to keep it here.';
  } else if (state.watchOnly) {
    heading.textContent = 'No followed stories right now';
    hint.textContent = 'Add a word under Watching, or wait for new headlines.';
  } else if (state.blindspotOnly) {
    heading.textContent = 'No one-sided stories in this view';
    hint.textContent = 'Every story here is covered by outlets from more than one side.';
  } else {
    heading.textContent = 'No stories match that search';
    hint.textContent = 'Try a broader keyword, another category, or clear the outlet filter.';
  }

  paintGrid(state.visible, animate);
}

/* ─────────────────────────────  Controls  ─────────────────────────────── */

function setRefreshing(busy) {
  el.refresh.disabled = busy;
  el.refresh.classList.toggle('is-spinning', busy);
  el.refresh.setAttribute('aria-busy', String(busy));
}

function openSourceMenu() {
  renderSourceMenu();
  el.sourceMenu.hidden = false;
  el.sourceBtn.setAttribute('aria-expanded', 'true');
}

function closeSourceMenu() {
  el.sourceMenu.hidden = true;
  el.sourceBtn.setAttribute('aria-expanded', 'false');
}

let searchTimer;
el.search.addEventListener('input', () => {
  const value = el.search.value;
  el.searchClear.hidden = !value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = value;
    state.limit = PAGE_SIZE;
    render({ animate: false });
  }, 110);
});

el.search.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    el.search.value = '';
    el.searchClear.hidden = true;
    state.query = '';
    render({ animate: false });
    el.search.blur();
  }
});

el.searchClear.addEventListener('click', () => {
  el.search.value = '';
  el.searchClear.hidden = true;
  state.query = '';
  state.limit = PAGE_SIZE;
  render({ animate: false });
  el.search.focus();
});

el.sort.addEventListener('change', () => {
  state.sort = el.sort.value;
  state.limit = PAGE_SIZE;
  render({ animate: false });
});

el.refresh.addEventListener('click', () => load({ force: true }));

el.theme.addEventListener('click', () => {
  const order = ['auto', 'light', 'dark'];
  state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
  try { localStorage.setItem(STORAGE.theme, state.theme); } catch { /* private mode */ }
  applyThemeMode();
  showToast(state.theme === 'auto'
    ? 'Auto theme: dark from 19:00 to 07:00'
    : `${state.theme === 'light' ? 'Light' : 'Dark'} theme`);
});

el.sourceBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  if (el.sourceMenu.hidden) openSourceMenu();
  else closeSourceMenu();
});

el.sourceReset.addEventListener('click', () => {
  state.sources.clear();
  state.limit = PAGE_SIZE;
  updateSourceLabel();
  renderSourceMenu();
  render({ animate: false });
});

el.sourceList.addEventListener('change', (event) => {
  const input = event.target.closest('input[type="checkbox"]');
  if (!input) return;
  if (input.checked) state.sources.add(input.value);
  else state.sources.delete(input.value);
  state.limit = PAGE_SIZE;
  updateSourceLabel();
  render({ animate: false });
});

document.addEventListener('click', (event) => {
  if (!el.sourceMenu.hidden && !document.getElementById('sourceFilter').contains(event.target)) {
    closeSourceMenu();
  }
  if (!el.accentMenu.hidden && !el.accentBtn.contains(event.target) && !el.accentMenu.contains(event.target)) {
    el.accentMenu.hidden = true;
    el.accentBtn.setAttribute('aria-expanded', 'false');
  }
  if (!el.watchMenu.hidden && !el.watchWrap.contains(event.target)) {
    el.watchMenu.hidden = true;
    el.watchBtn.setAttribute('aria-expanded', 'false');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !el.sourceMenu.hidden) closeSourceMenu();
  if (event.key === 'Escape' && !el.watchMenu.hidden) {
    el.watchMenu.hidden = true;
    el.watchBtn.setAttribute('aria-expanded', 'false');
  }
  if (event.key === '/' && document.activeElement !== el.search) {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    event.preventDefault();
    el.search.focus();
  }
});

function loadNextPage() {
  if (el.loadMore.hidden) return;
  const from = Math.min(state.limit, state.visible.length);
  if (from >= state.visible.length) return;
  state.limit += PAGE_SIZE;
  const next = state.visible.slice(from, state.limit);
  const lastCard = [...el.grid.querySelectorAll('.card')].at(-1);
  el.grid.insertAdjacentHTML('beforeend', cardsHtml(next, true, from, lastCard?.dataset.day || ''));
  fixMissingImages(next);
  updateLoadMore(state.visible);
}

el.loadMore.addEventListener('click', loadNextPage);

el.newBtn.addEventListener('click', () => {
  state.onlyNew = !state.onlyNew;
  state.limit = PAGE_SIZE;
  render({ animate: true });
  showToast(state.onlyNew ? 'Showing only the stories that arrived since your last visit' : 'Showing every story');
});

el.markReadBtn.addEventListener('click', () => {
  const targets = state.visible.filter((story) => !state.read.has(story.id));
  if (!targets.length) {
    showToast('Nothing new to mark');
    return;
  }
  for (const story of targets) state.read.add(story.id);
  writeList(STORAGE.read, [...state.read]);
  state.stats.push(Date.now());
  state.stats = state.stats.slice(-400);
  writeList(STORAGE.stats, state.stats);
  render({ animate: false });
  showToast(`Marked ${targets.length} read`);
});

/* Infinite scroll: the button stays as a manual fallback. */
if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) loadNextPage();
  }, { rootMargin: '600px 0px' }).observe(el.gridEnd);
}

el.clearFilters.addEventListener('click', () => {
  state.category = 'all';
  state.sources.clear();
  state.query = '';
  state.limit = PAGE_SIZE;
  state.savedOnly = false;
  state.watchOnly = false;
  state.channel = null;
  state.corner = null;
  state.sub = null;
  state.folderFilter = null;
  el.watchOnly.checked = false;
  el.search.value = '';
  el.searchClear.hidden = true;
  updateSourceLabel();
  syncCategories();
  render({ animate: true });
});

/* ─────────────────  Saved, read and followed stories  ────────────────── */

function updateToolCounts() {
  const saved = state.saved.size;
  el.savedCount.textContent = saved;
  el.savedCount.hidden = saved === 0;
  el.savedBtn.classList.toggle('is-on', state.savedOnly);
  el.savedBtn.setAttribute('aria-pressed', String(state.savedOnly));

  const watched = state.watched.length;
  el.watchCount.textContent = watched;
  el.watchCount.hidden = watched === 0;
  el.watchBtn.classList.toggle('is-on', state.watchOnly && watched > 0);

  const blindspots = state.stories.filter((story) => blindspotInfo(story)).length;
  el.blindspotCount.textContent = blindspots;
  el.blindspotCount.hidden = blindspots === 0;
  el.blindspotBtn.classList.toggle('is-on', state.blindspotOnly);
  el.blindspotBtn.setAttribute('aria-pressed', String(state.blindspotOnly));
}

function toggleSave(id, button) {
  if (!id) return;
  const on = !state.saved.has(id);
  if (on) state.saved.add(id);
  else state.saved.delete(id);
  writeList(STORAGE.saved, [...state.saved]);
  const filed = on ? autoFile(state.stories.find((story) => story.id === id)) : null;
  if (button) {
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Remove from saved' : 'Save for later');
    button.title = on ? 'Remove from saved' : 'Save for later';
  }
  updateToolCounts();
  if (state.savedOnly) render({ animate: false });
  showToast(on ? (filed ? `Saved to “${filed.name}”` : 'Saved for later') : 'Removed from saved');
}

/* A folder can own words. A new save that matches them files itself. */
function autoFile(story) {
  if (!story || state.folderMap[story.id]) return null;
  const text = storyText(story);
  const folder = state.folders.find((item) =>
    Array.isArray(item.terms) && item.terms.some((term) => term && text.includes(term))
  );
  if (!folder) return null;
  state.folderMap[story.id] = folder.id;
  try { localStorage.setItem(STORAGE.folderMap, JSON.stringify(state.folderMap)); } catch { /* private mode */ }
  return folder;
}

function markRead(id) {
  if (!id || state.read.has(id)) return;
  state.read.add(id);
  writeList(STORAGE.read, [...state.read]);
  state.stats.push(Date.now());
  state.stats = state.stats.slice(-400);
  writeList(STORAGE.stats, state.stats);
  const card = el.grid.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (card) card.classList.add('is-read');
  renderStatus();
}

function renderWatchMenu() {
  el.watchList.innerHTML = state.watched.length
    ? state.watched
      .map((word) => `<button class="watch-chip" type="button" data-unwatch="${escapeHtml(word)}" title="Stop following ${escapeHtml(word)}">${escapeHtml(word)}<span aria-hidden="true">×</span></button>`)
      .join('')
    : '<p class="watch-empty">No words yet. Add one and matching cards get a tag.</p>';
  el.watchOnly.checked = state.watchOnly;
  el.watchOnly.disabled = state.watched.length === 0;
  renderMuteList();
  updateToolCounts();
}

function renderMuteList() {
  el.muteList.innerHTML = state.muted.length
    ? state.muted.map((word) => `<button class="watch-chip" type="button" data-unmute="${escapeHtml(word)}" title="Stop hiding ${escapeHtml(word)}">${escapeHtml(word)}<span aria-hidden="true">×</span></button>`).join('')
    : '<p class="watch-empty">Muted words are hidden from the feed.</p>';
}

function applyWatchChange() {
  writeList(STORAGE.watched, state.watched);
  pushAlerts();
  if (!state.watched.length) {
    state.watchOnly = false;
    try { localStorage.setItem(STORAGE.watchOnly, '0'); } catch { /* private mode */ }
  }
  renderWatchMenu();
  state.limit = PAGE_SIZE;
  render({ animate: false });
}

el.savedBtn.addEventListener('click', () => {
  state.savedOnly = !state.savedOnly;
  state.limit = PAGE_SIZE;
  render({ animate: false });
  showToast(state.savedOnly ? 'Showing saved stories' : 'Showing all stories');
});

el.watchBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  const open = el.watchMenu.hidden;
  el.watchMenu.hidden = !open;
  el.watchBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    renderWatchMenu();
    el.watchInput.focus();
  }
});

el.watchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const word = el.watchInput.value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!word) return;
  if (!state.watched.includes(word)) {
    if (state.watched.length >= 8) {
      showToast('Follow up to 8 words');
      return;
    }
    state.watched.push(word);
  }
  el.watchInput.value = '';
  applyWatchChange();
  showToast(`Following “${word}”`);
});

el.watchList.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-unwatch]');
  if (!chip) return;
  state.watched = state.watched.filter((word) => word !== chip.dataset.unwatch);
  applyWatchChange();
});

el.watchOnly.addEventListener('change', () => {
  state.watchOnly = el.watchOnly.checked && state.watched.length > 0;
  try { localStorage.setItem(STORAGE.watchOnly, state.watchOnly ? '1' : '0'); } catch { /* private mode */ }
  state.limit = PAGE_SIZE;
  render({ animate: false });
});

el.watchClear.addEventListener('click', () => {
  state.watched = [];
  applyWatchChange();
  showToast('Stopped following every word');
});

el.hideDead.addEventListener('click', () => {
  let changed = 0;
  for (const [id, health] of state.health) {
    if (health.ok || state.hidden.has(id)) continue;
    state.hidden.add(id);
    changed += 1;
  }
  writeList(STORAGE.hidden, [...state.hidden]);
  renderSourceMenu();
  render({ animate: false });
  showToast(changed ? `Hid ${changed} dead outlet${changed === 1 ? '' : 's'}` : 'No dead outlets to hide');
});

el.showHidden.addEventListener('click', () => {
  state.showHidden = !state.showHidden;
  renderSourceMenu();
});

el.sourceList.addEventListener('click', (event) => {
  const remove = event.target.closest('[data-remove-feed]');
  if (remove) {
    event.preventDefault();
    event.stopPropagation();
    removeCustomFeed(remove.dataset.removeFeed);
    return;
  }
  const button = event.target.closest('[data-unhide]');
  if (!button) return;
  event.preventDefault();
  state.hidden.delete(button.dataset.unhide);
  writeList(STORAGE.hidden, [...state.hidden]);
  renderSourceMenu();
  render({ animate: false });
});

/* ───────────────────────  Coverage panel  ───────────────────────────── */

function renderCoverage(id) {
  const members = state.clusters.get(id) || [];
  if (!members.length) return;

  const seen = new Set();
  const rows = members
    .filter((story) => {
      if (seen.has(story.source)) return false;
      seen.add(story.source);
      return true;
    })
    .sort((a, b) => {
      const at = Date.parse(a.published) || 0;
      const bt = Date.parse(b.published) || 0;
      return state.dialogOrder === 'first' ? at - bt : bt - at;
    });

  const leans = { left: 0, center: 0, right: 0 };
  for (const story of rows) {
    const lean = metaFor(story.source)?.lean;
    if (lean) leans[lean] += 1;
  }
  const labelled = leans.left + leans.center + leans.right;

  state.dialogRows = rows;
  el.dialogReader.hidden = true;
  el.dialogReader.innerHTML = '';
  el.compareToggle.setAttribute('aria-pressed', String(state.compare));
  const tracked = state.tracked.some((item) => item.id === rows[0].id);
  el.trackBtn.setAttribute('aria-pressed', String(tracked));
  el.trackBtn.textContent = tracked ? 'Tracking this story' : 'Track this story';
  stopSpeech();

  el.dialogKicker.textContent = `${rows.length} outlet${rows.length === 1 ? '' : 's'} on this story`;
  el.dialogTitle.textContent = rows[0].title;
  el.dialogLean.innerHTML = labelled
    ? `<span class="lean lean-left">Left ${leans.left}</span>
       <span class="lean lean-center">Center ${leans.center}</span>
       <span class="lean lean-right">Right ${leans.right}</span>
       <span class="dialog-note">${rows.length - labelled} without a lean label</span>`
    : '<span class="dialog-note">No political lean labels for these outlets.</span>';

  el.dialogDigest.hidden = rows.length < 2;
  el.dialogDigest.innerHTML = rows.length < 2
    ? ''
    : `<p class="digest-label">Digest of what they wrote</p><p class="digest-text">${escapeHtml(digestText(rows))}</p>`;

  el.timelineToggle.setAttribute('aria-pressed', String(state.dialogOrder === 'first'));
  el.timelineToggle.textContent = state.dialogOrder === 'first' ? 'Newest first' : 'First reported';
  const oldest = rows.reduce((best, story) => {
    const time = Date.parse(story.published) || Infinity;
    return time < best.time ? { time, story } : best;
  }, { time: Infinity, story: null });
  el.timelineNote.textContent = oldest.story
    ? `First reported by ${oldest.story.sourceName}, ${timeAgo(oldest.story.published)}`
    : '';

  el.dialogList.classList.toggle('is-timeline', state.dialogOrder === 'first');
  el.dialogList.innerHTML = state.compare ? compareHtml(rows) : rows.map((story, index) => {
    const colour = sourceMeta(story).color;
    const firstMark = state.dialogOrder === 'first' && index === 0
      ? '<span class="timeline-first">First report</span>'
      : '';
    return `<li class="dialog-item">
      <span class="pip" style="--c:${escapeHtml(colour)}"></span>
      <div>
        <div class="dialog-meta">
          <span class="dialog-src">${escapeHtml(story.sourceName)}</span>
          ${firstMark}
          ${leanChip(story.source)}
          <span class="dotsep" aria-hidden="true">·</span>
          <time datetime="${escapeHtml(story.published || '')}">${timeAgo(story.published)}</time>
        </div>
        <a class="dialog-link" data-read="${escapeHtml(story.id)}" href="${escapeHtml(story.url)}"
           target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a>
      </div>
    </li>`;
  }).join('');

  if (!el.dialog.open) {
    if (typeof el.dialog.showModal === 'function') el.dialog.showModal();
    else el.dialog.setAttribute('open', '');
  }
}

function openCoverage(card) {
  const id = card?.dataset.cluster;
  if (!id) return;
  state.dialogCluster = id;
  state.compare = false;
  renderCoverage(id);
}

function compareHtml(rows) {
  const groups = { left: [], center: [], right: [], none: [] };
  for (const story of rows) {
    const lean = metaFor(story.source)?.lean || 'none';
    groups[lean].push(story);
  }
  const column = (side, list) => `
    <div class="compare-col${side === 'none' ? ' is-wide' : ''}">
      <h3>${side === 'none' ? 'No label' : LEAN_LABELS[side]} ${list.length}</h3>
      ${list.length
        ? list.map((story) => `<p class="compare-item"><a href="${escapeHtml(story.url)}" data-read="${escapeHtml(story.id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a><span>${escapeHtml(story.sourceName)}</span></p>`).join('')
        : '<p class="compare-empty">No stories</p>'}
    </div>`;
  return `<li class="compare-grid">
    ${column('left', groups.left)}
    ${column('center', groups.center)}
    ${column('right', groups.right)}
    ${groups.none.length ? column('none', groups.none) : ''}
  </li>`;
}

el.dialogClose.addEventListener('click', () => el.dialog.close());
el.dialog.addEventListener('click', (event) => {
  if (event.target === el.dialog) el.dialog.close();
});
el.dialogList.addEventListener('click', (event) => {
  const link = event.target.closest('[data-read]');
  if (link) markRead(link.dataset.read);
});

/* Card actions: save a story, mark it read, or open its coverage panel. */
el.grid.addEventListener('click', (event) => {
  const fact = event.target.closest('[data-factcheck]');
  if (fact) {
    event.preventDefault();
    event.stopPropagation();
    openFactCheck(fact.dataset.factcheck);
    return;
  }
  const pin = event.target.closest('[data-pin]');
  if (pin) {
    event.preventDefault();
    event.stopPropagation();
    togglePin(pin.dataset.pin);
    return;
  }
  const save = event.target.closest('[data-save]');
  if (save) {
    event.preventDefault();
    event.stopPropagation();
    toggleSave(save.dataset.save, save);
    return;
  }
  const sourceLink = event.target.closest('[data-source]');
  if (sourceLink) {
    event.preventDefault();
    event.stopPropagation();
    openOutlet(sourceLink.dataset.source);
    return;
  }
  const coverage = event.target.closest('.coverage');
  if (coverage) {
    event.preventDefault();
    openCoverage(coverage.closest('.card'));
    return;
  }
  const link = event.target.closest('.card-title a');
  if (link) markRead(link.closest('.card')?.dataset.id);
});

el.grid.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  /* The card itself is a tab stop: Enter opens the story, as a click on the title does. */
  const focusedCard = event.target.closest('.card');
  if (focusedCard && event.target === focusedCard && event.key === 'Enter') {
    const titleLink = focusedCard.querySelector('.card-title a');
    if (titleLink) {
      event.preventDefault();
      titleLink.click();
    }
    return;
  }
  const sourceLink = event.target.closest('[data-source]');
  if (sourceLink) {
    event.preventDefault();
    openOutlet(sourceLink.dataset.source);
    return;
  }
  const coverage = event.target.closest('.coverage');
  if (!coverage) return;
  event.preventDefault();
  openCoverage(coverage.closest('.card'));
});

/* ─────────────  Trending, blindspots, views and outlets  ────────────── */

function renderTrending() {
  const counts = new Map();
  for (const story of state.stories) {
    for (const token of tokenize(story.title)) {
      if (token.length < 4) continue;
      counts.set(token, (counts.get(token) || 0) + 1);
    }
  }
  const top = [...counts.entries()]
    .filter(([, count]) => count >= 4)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 9);
  el.trending.hidden = top.length < 3;
  el.trendingList.innerHTML = top
    .map(([word, count]) => `<button class="trending-chip" type="button" data-word="${escapeHtml(word)}">${escapeHtml(word)}<span>${count}</span></button>`)
    .join('');
}

el.trendingList.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-word]');
  if (!chip) return;
  const word = chip.dataset.word;
  el.search.value = word;
  el.searchClear.hidden = false;
  state.query = word;
  state.limit = PAGE_SIZE;
  render({ animate: false });
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

el.blindspotBtn.addEventListener('click', () => {
  state.blindspotOnly = !state.blindspotOnly;
  state.limit = PAGE_SIZE;
  render({ animate: false });
  showToast(state.blindspotOnly ? 'Showing stories only one side covers' : 'Showing all stories');
});

el.viewBtn.addEventListener('click', () => {
  state.compact = !state.compact;
  document.body.classList.toggle('compact', state.compact);
  el.viewBtn.setAttribute('aria-pressed', String(state.compact));
  try { localStorage.setItem('pulse:compact', state.compact ? '1' : '0'); } catch { /* private mode */ }
});

function openOutlet(id) {
  const meta = metaFor(id);
  if (!meta) return;
  state.outletId = id;
  const rows = state.stories.filter((story) => story.source === id).slice(0, 14);
  const health = state.health.get(id);

  el.outletKicker.textContent = health
    ? `${health.count} stor${health.count === 1 ? 'y' : 'ies'} · feed ${health.ok ? 'healthy' : 'failed'}`
    : `${rows.length} stories`;
  el.outletTitle.textContent = meta.name;
  const history = state.healthHistory;
  const days = history ? Object.keys(history).sort().slice(-7) : [];
  const uptime = days.length
    ? `<span class="uptime" title="Last ${days.length} recorded days">${days.map((day) => {
        const row = history[day]?.[id];
        const stateName = row ? (row.ok ? 'ok' : 'bad') : '';
        const text = row ? (row.ok ? `${row.count} stories` : 'failed') : 'no data';
        return `<i class="${stateName}" title="${escapeHtml(`${day}: ${text}`)}"></i>`;
      }).join('')}</span>`
    : '';
  el.outletMeta.innerHTML = `<span class="dialog-note">${escapeHtml(
    health?.error ? `Feed error: ${health.error}` : meta.note || 'Live feed'
  )}</span>${uptime}`;
  el.outletList.innerHTML = rows.length
    ? rows.map((story) => `<li class="dialog-item">
        <span class="pip" style="--c:${escapeHtml(sourceMeta(story).color)}"></span>
        <div>
          <div class="dialog-meta">
            <span class="dialog-src">${escapeHtml(story.sourceName)}</span>
            ${leanChip(story.source)}
            <span class="dotsep" aria-hidden="true">·</span>
            <time datetime="${escapeHtml(story.published || '')}">${timeAgo(story.published)}</time>
          </div>
          <a class="dialog-link" data-read="${escapeHtml(story.id)}" href="${escapeHtml(story.url)}"
             target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a>
        </div>
      </li>`).join('')
    : '<li class="dialog-item"><div class="dialog-note">No stories from this outlet right now.</div></li>';
  const followed = state.followed.has(id);
  el.outletFollow.setAttribute('aria-pressed', String(followed));
  el.outletFollow.textContent = followed ? 'Following this outlet' : 'Follow this outlet';
  el.outletRemove.hidden = !meta.custom;
  if (!el.outletDialog.open) el.outletDialog.showModal();
}

el.outletClose.addEventListener('click', () => el.outletDialog.close());
el.outletDialog.addEventListener('click', (event) => {
  if (event.target === el.outletDialog) el.outletDialog.close();
});
el.outletList.addEventListener('click', (event) => {
  const link = event.target.closest('[data-read]');
  if (link) markRead(link.dataset.read);
});
el.outletFollow.addEventListener('click', () => {
  if (!state.outletId) return;
  const id = state.outletId;
  const on = !state.followed.has(id);
  if (on) state.followed.add(id);
  else state.followed.delete(id);
  writeList(STORAGE.followed, [...state.followed]);
  pushAlerts();
  const meta = metaFor(id);
  el.outletFollow.setAttribute('aria-pressed', String(on));
  el.outletFollow.textContent = on ? 'Following this outlet' : 'Follow this outlet';
  showToast(on ? `Following ${meta?.name || 'outlet'} — alerts include it` : `Stopped following ${meta?.name || 'outlet'}`);
});

el.outletFilter.addEventListener('click', () => {
  if (!state.outletId) return;
  state.sources = new Set([state.outletId]);
  state.category = 'all';
  state.limit = PAGE_SIZE;
  el.outletDialog.close();
  syncCategories();
  updateSourceLabel();
  render({ animate: true });
});
el.outletRemove.addEventListener('click', async () => {
  if (!state.outletId) return;
  await removeCustomFeed(state.outletId);
  el.outletDialog.close();
});

async function removeCustomFeed(id) {
  try {
    const response = await fetch(`/api/feeds?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('remove failed');
    state.catalog.delete(id);
    state.hidden.delete(id);
    state.sources.delete(id);
    writeList(STORAGE.hidden, [...state.hidden]);
    updateSourceLabel();
    renderSourceMenu();
    await load({ force: true });
    showToast('Feed removed');
  } catch {
    showToast('Could not remove that feed');
  }
}

function feedCategoryOptions() {
  el.feedCat.innerHTML = CATEGORIES
    .filter((cat) => cat.id !== 'all')
    .map((cat) => `<option value="${cat.id}">${escapeHtml(cat.label)}</option>`)
    .join('');
  el.feedCat.value = 'culture';
}

el.addFeedToggle.addEventListener('click', () => {
  el.addFeed.hidden = !el.addFeed.hidden;
  if (!el.addFeed.hidden) el.feedUrl.focus();
});

el.addFeedForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = el.feedUrl.value.trim();
  if (!url) return;
  const button = el.addFeedForm.querySelector('button[type="submit"]');
  button.disabled = true;
  el.feedNote.textContent = 'Checking that feed…';
  try {
    const response = await fetch('/api/feeds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, name: el.feedName.value.trim(), category: el.feedCat.value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not add that feed');
    state.catalog.set(data.source.id, data.source);
    renderSourceMenu();
    el.feedNote.textContent = `Added ${data.source.name}. Fetching its stories…`;
    el.feedUrl.value = '';
    el.feedName.value = '';
    await load({ force: true });
    el.addFeed.hidden = true;
    showToast(`${data.source.name} added`);
  } catch (error) {
    el.feedNote.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

/* ──────────────────  Digest page and sync code  ─────────────────────── */

el.digestBtn.addEventListener('click', () => window.open('/api/digest', '_blank', 'noopener'));

let digestSpeaking = false;

function stopDigestSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  digestSpeaking = false;
  el.listenDigestBtn.textContent = 'Listen to digest';
  el.listenDigestBtn.setAttribute('aria-pressed', 'false');
}

el.listenDigestBtn.addEventListener('click', () => {
  if (!('speechSynthesis' in window)) {
    showToast('This browser cannot read aloud');
    return;
  }
  if (digestSpeaking) {
    stopDigestSpeech();
    return;
  }
  const seen = new Set();
  const picks = [];
  for (const story of [...state.visible].sort(SORTERS.recent)) {
    const key = story.cluster || story.id;
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(story);
    if (picks.length === 8) break;
  }
  if (!picks.length) {
    showToast('No stories to read in this view');
    return;
  }
  const text = `Pulse digest. ${picks.length} stories. ` +
    picks.map((story) => `${story.title}. From ${story.sourceName}.`).join(' ');
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 1;
  utterance.onend = stopDigestSpeech;
  stopSpeech();
  window.speechSynthesis.speak(utterance);
  digestSpeaking = true;
  el.listenDigestBtn.textContent = 'Stop audio';
  el.listenDigestBtn.setAttribute('aria-pressed', 'true');
});

el.archiveSearch.addEventListener('click', async () => {
  const query = el.search.value.trim();
  if (query.length < 2) {
    showToast('Type at least two letters, then search the archive');
    el.search.focus();
    return;
  }
  el.archiveSearch.disabled = true;
  /* Search every channel, so a hit is not hidden by the current chip. */
  state.category = 'all';
  state.channel = null;
  state.corner = null;
  state.sub = null;
  state.savedOnly = false;
  state.folderFilter = null;
  syncCategories();
  try {
    const response = await fetch(`/api/archive/search?q=${encodeURIComponent(query)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'failed');
    const have = new Set(state.stories.map((story) => story.id));
    const added = (data.stories || []).filter((story) => !have.has(story.id));
    if (added.length) {
      state.stories = [...state.stories, ...added];
      annotateCoverage(state.stories);
      render({ animate: true });
    }
    const found = (data.stories || []).length;
    showToast(
      added.length
        ? `Found ${added.length} older stor${added.length === 1 ? 'y' : 'ies'}`
        : found
          ? 'That story is already in your feed'
          : 'No older stories match'
    );
  } catch {
    showToast('Could not search the archive');
  } finally {
    el.archiveSearch.disabled = false;
  }
});

function syncPayload() {
  return {
    v: 2,
    saved: [...state.saved],
    read: [...state.read],
    watched: state.watched,
    hidden: [...state.hidden],
    muted: state.muted,
    followed: [...state.followed],
    channels: state.channels,
    folders: state.folders,
    folderMap: state.folderMap,
    tabs: state.tabOrder || []
  };
}

el.syncBtn.addEventListener('click', () => {
  el.syncCode.value = toCode(syncPayload());
  el.syncNote.textContent = 'Code ready. Paste it into Pulse on the other device.';
  if (!el.syncDialog.open) el.syncDialog.showModal();
});
el.syncClose.addEventListener('click', () => el.syncDialog.close());
el.syncDialog.addEventListener('click', (event) => {
  if (event.target === el.syncDialog) el.syncDialog.close();
});
el.syncCreate.addEventListener('click', () => {
  el.syncCode.value = toCode(syncPayload());
  el.syncNote.textContent = 'Code ready.';
});
el.syncCopy.addEventListener('click', async () => {
  if (!el.syncCode.value) el.syncCreate.click();
  try {
    await navigator.clipboard.writeText(el.syncCode.value);
    el.syncNote.textContent = 'Copied. Paste it on the other device.';
  } catch {
    el.syncNote.textContent = 'Select the code and copy it.';
  }
});
el.syncApply.addEventListener('click', () => {
  try {
    const data = fromCode(el.syncCode.value);
    for (const id of data.saved || []) state.saved.add(id);
    for (const id of data.read || []) state.read.add(id);
    for (const word of data.watched || []) {
      if (!state.watched.includes(word) && state.watched.length < 8) state.watched.push(word);
    }
    for (const id of data.hidden || []) state.hidden.add(id);
    for (const id of data.followed || []) state.followed.add(id);
    for (const word of data.muted || []) {
      if (typeof word === 'string' && word.trim() && !state.muted.includes(word) && state.muted.length < 10) state.muted.push(word);
    }
    for (const channel of data.channels || []) {
      if (!channel?.name || !Array.isArray(channel.terms) || state.channels.length >= 8) continue;
      if (state.channels.some((item) => item.name === channel.name)) continue;
      state.channels.push({ id: `c-${Date.now().toString(36)}${state.channels.length}`, name: channel.name, terms: channel.terms });
    }
    for (const folder of data.folders || []) {
      if (!folder?.name || state.folders.length >= 12) continue;
      if (state.folders.some((item) => item.id === folder.id || item.name === folder.name)) continue;
      state.folders.push({ id: folder.id || `f-${Date.now().toString(36)}`, name: folder.name });
    }
    if (data.folderMap && typeof data.folderMap === 'object') {
      state.folderMap = { ...data.folderMap, ...state.folderMap };
    }
    if (Array.isArray(data.tabs) && data.tabs.length) state.tabOrder = data.tabs;
    writeList(STORAGE.saved, [...state.saved]);
    writeList(STORAGE.read, [...state.read]);
    writeList(STORAGE.watched, state.watched);
    writeList(STORAGE.hidden, [...state.hidden]);
    writeList(STORAGE.followed, [...state.followed]);
    writeList(STORAGE.muted, state.muted);
    writeList(STORAGE.channels, state.channels);
    writeList(STORAGE.folders, state.folders);
    try { localStorage.setItem(STORAGE.folderMap, JSON.stringify(state.folderMap)); } catch { /* private mode */ }
    try { localStorage.setItem(STORAGE.tabs, JSON.stringify(state.tabOrder || [])); } catch { /* private mode */ }
    renderWatchMenu();
    render({ animate: false });
    el.syncNote.textContent = 'Applied. Saved, read, folders and follow rules now match.';
  } catch {
    el.syncNote.textContent = 'That code is not valid. Copy the whole string.';
  }
});

el.timelineToggle.addEventListener('click', () => {
  state.dialogOrder = state.dialogOrder === 'newest' ? 'first' : 'newest';
  if (state.dialogCluster) renderCoverage(state.dialogCluster);
});

/* ──────────────  Accent colours, pins, read-aloud, reader  ──────────── */

const ACCENTS = [
  { id: 'red', name: 'Red', dark: '#ff3347', darkSoft: 'rgba(255, 51, 71, 0.14)', light: '#d91427', lightSoft: 'rgba(217, 20, 39, 0.09)' },
  { id: 'amber', name: 'Amber', dark: '#f59e0b', darkSoft: 'rgba(245, 158, 11, 0.16)', light: '#b45309', lightSoft: 'rgba(180, 83, 9, 0.10)' },
  { id: 'green', name: 'Green', dark: '#22c55e', darkSoft: 'rgba(34, 197, 94, 0.15)', light: '#15803d', lightSoft: 'rgba(21, 128, 61, 0.10)' },
  { id: 'blue', name: 'Blue', dark: '#3b82f6', darkSoft: 'rgba(59, 130, 246, 0.16)', light: '#1d4ed8', lightSoft: 'rgba(29, 78, 216, 0.10)' },
  { id: 'violet', name: 'Violet', dark: '#a855f7', darkSoft: 'rgba(168, 85, 247, 0.16)', light: '#7c3aed', lightSoft: 'rgba(124, 58, 237, 0.10)' }
];

function applyAccent(id) {
  const accent = ACCENTS.find((item) => item.id === id) || ACCENTS[0];
  const light = document.documentElement.dataset.theme === 'light';
  document.documentElement.style.setProperty('--accent', light ? accent.light : accent.dark);
  document.documentElement.style.setProperty('--accent-soft', light ? accent.lightSoft : accent.darkSoft);
  state.accent = accent.id;
  try { localStorage.setItem(STORAGE.accent, accent.id); } catch { /* private mode */ }
  renderAccentMenu();
}

function renderAccentMenu() {
  el.accentSwatches.innerHTML = ACCENTS.map((accent) => `<button class="swatch" type="button"
    style="background:${accent.dark}" data-accent="${accent.id}"
    aria-pressed="${accent.id === state.accent}" aria-label="${accent.name} accent"
    title="${accent.name}"></button>`).join('');
}

el.accentBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  el.accentMenu.hidden = !el.accentMenu.hidden;
  el.accentBtn.setAttribute('aria-expanded', String(!el.accentMenu.hidden));
});

el.accentSwatches.addEventListener('click', (event) => {
  const swatch = event.target.closest('[data-accent]');
  if (!swatch) return;
  applyAccent(swatch.dataset.accent);
  el.accentMenu.hidden = true;
  el.accentBtn.setAttribute('aria-expanded', 'false');
});

function togglePin(id) {
  if (!id) return;
  const on = !state.pinned.has(id);
  if (on) state.pinned.add(id);
  else state.pinned.delete(id);
  writeList(STORAGE.pinned, [...state.pinned]);
  render({ animate: false });
  showToast(on ? 'Pinned to the top' : 'Unpinned');
}

function stopSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  el.listenBtn.setAttribute('aria-pressed', 'false');
  el.listenBtn.textContent = 'Listen';
}

el.listenBtn.addEventListener('click', () => {
  if (!('speechSynthesis' in window)) {
    showToast('This browser cannot read aloud');
    return;
  }
  if (el.listenBtn.getAttribute('aria-pressed') === 'true') {
    stopSpeech();
    return;
  }
  const text = digestText(state.dialogRows || []);
  if (!text) {
    showToast('Nothing to read for this story');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(`${el.dialogTitle.textContent}. ${text}`);
  utterance.lang = 'en-US';
  utterance.rate = 1;
  utterance.onend = stopSpeech;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  el.listenBtn.setAttribute('aria-pressed', 'true');
  el.listenBtn.textContent = 'Stop';
});

function applyReaderSize() {
  el.dialogReader.style.setProperty('--reader-size', `${state.readerSize}px`);
}

function nudgeReader(delta) {
  state.readerSize = Math.min(20, Math.max(12, state.readerSize + delta));
  try { localStorage.setItem(STORAGE.readerSize, String(state.readerSize)); } catch { /* private mode */ }
  applyReaderSize();
}

el.readerSmall.addEventListener('click', () => nudgeReader(-1));
el.readerBig.addEventListener('click', () => nudgeReader(1));

el.readBtn.addEventListener('click', async () => {
  const story = (state.dialogRows || [])[0];
  if (!story) return;
  el.readBtn.disabled = true;
  el.dialogReader.hidden = false;
  el.dialogReader.innerHTML = '<p class="reader-note">Loading the article…</p>';
  try {
    const response = await fetch(`/api/read?url=${encodeURIComponent(story.url)}`);
    const data = await response.json();
    if (!data.paragraphs?.length) throw new Error('empty');
    saveReadCache(story.url, data.paragraphs.slice(0, 8));
    el.dialogReader.innerHTML =
      `<p class="reader-note">First paragraphs from ${escapeHtml(story.sourceName)}</p>` +
      data.paragraphs.map((text) => `<p class="reader-text">${escapeHtml(text)}</p>`).join('');
  } catch {
    const cached = readCache()[story.url];
    el.dialogReader.innerHTML = cached?.paragraphs?.length
      ? `<p class="reader-note">Offline copy saved ${timeAgo(new Date(cached.t).toISOString())}</p>` +
        cached.paragraphs.map((text) => `<p class="reader-text">${escapeHtml(text)}</p>`).join('')
      : '<p class="reader-note">The article could not be read here. Open the link instead.</p>';
  } finally {
    el.readBtn.disabled = false;
  }
});

function accentValue() {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff3347';
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text).split(/\s+/);
  let line = '';
  let lines = 0;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines += 1;
      line = word;
      if (lines >= maxLines - 1) break;
    } else {
      line = next;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

el.shareImageBtn.addEventListener('click', () => {
  const story = (state.dialogRows || [])[0];
  if (!story) return;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 1200, 630);
  gradient.addColorStop(0, '#0b0e14');
  gradient.addColorStop(1, '#1d2430');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = accentValue();
  ctx.fillRect(0, 0, 12, 630);
  ctx.fillStyle = '#f4f7fb';
  ctx.font = '700 52px system-ui, -apple-system, sans-serif';
  wrapCanvasText(ctx, story.title, 80, 190, 1030, 64, 5);
  ctx.fillStyle = '#9aa6b8';
  ctx.font = '500 27px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${story.sourceName} · ${timeAgo(story.published)}`, 80, 520);
  ctx.fillStyle = accentValue();
  ctx.font = '800 25px system-ui, -apple-system, sans-serif';
  ctx.fillText('PULSE', 80, 580);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pulse-story.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Image saved');
  }, 'image/png');
});

/* ────────────────  Export, archive, chart and alerts  ───────────────── */

el.exportBtn.addEventListener('click', () => {
  const rows = state.stories.filter((story) => state.saved.has(story.id));
  if (!rows.length) {
    showToast('No saved stories to export');
    return;
  }
  const lines = ['# Pulse saved stories', '', `Exported ${new Date().toLocaleString()}`, ''];
  for (const story of rows) {
    const day = story.published ? new Date(story.published).toLocaleDateString() : 'date unknown';
    lines.push(`- [${story.title}](${story.url}) — ${story.sourceName}, ${day}`);
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pulse-saved.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast(`Exported ${rows.length} saved stor${rows.length === 1 ? 'y' : 'ies'}`);
});

el.archiveBtn.addEventListener('click', async () => {
  el.archiveBtn.disabled = true;
  showToast('Loading the past month…');
  try {
    const response = await fetch('/api/news?archive=1');
    const data = await response.json();
    const have = new Set(state.stories.map((story) => story.id));
    const added = normalise(data.stories || []).filter((story) => !have.has(story.id));
    if (added.length) {
      state.stories = [...state.stories, ...added];
      annotateCoverage(state.stories);
      state.limit = PAGE_SIZE;
      render({ animate: true });
    }
    showToast(added.length ? `Added ${added.length} older stories` : 'No older stories in the archive yet');
  } catch {
    showToast('Could not load the archive');
  } finally {
    el.archiveBtn.disabled = false;
  }
});

function openChart() {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const counts = new Map();
  for (const story of state.stories) {
    const time = Date.parse(story.published);
    if (!time || time < cutoff) continue;
    counts.set(story.source, (counts.get(story.source) || 0) + 1);
  }
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  const max = rows[0]?.[1] || 1;
  const week = state.stories.filter((story) => (Date.parse(story.published) || 0) >= cutoff).length;
  const bars = rows.length
    ? rows.map(([id, count]) => {
      const meta = metaFor(id) || {};
      return `<div class="chart-row">
        <span class="name">${escapeHtml(meta.name || id)}</span>
        <span class="bar-wrap"><span class="bar" style="--c:${escapeHtml(meta.color || '#7b8794')};width:${Math.round((count / max) * 100)}%"></span></span>
        <span class="num">${count}</span>
      </div>`;
    }).join('') + `<p class="chart-note">${week} stories in the last seven days.</p>`
    : '<p class="chart-note">No dated stories in the last seven days.</p>';
  const openedWeek = state.stats.filter((time) => time >= cutoff).length;
  el.chartBody.innerHTML = bars + `
    <p class="chart-note">Your reading</p>
    <div class="reading-grid">
      <div class="reading-stat"><strong>${openedWeek}</strong><span>opened this week</span></div>
      <div class="reading-stat"><strong>${state.saved.size}</strong><span>saved</span></div>
      <div class="reading-stat"><strong>${state.pinned.size}</strong><span>pinned</span></div>
      <div class="reading-stat"><strong>${state.followed.size}</strong><span>outlets followed</span></div>
    </div>`;
  el.chartDialog.showModal();
}

el.chartBtn.addEventListener('click', openChart);

el.helpBtn.addEventListener('click', () => el.helpDialog.showModal());
el.helpClose.addEventListener('click', () => el.helpDialog.close());
el.chartClose.addEventListener('click', () => el.chartDialog.close());
el.helpDialog.addEventListener('click', (event) => {
  if (event.target === el.helpDialog) el.helpDialog.close();
});
el.chartDialog.addEventListener('click', (event) => {
  if (event.target === el.chartDialog) el.chartDialog.close();
});

function alertOn() {
  try { return localStorage.getItem('pulse:alerts') === '1'; } catch { return false; }
}

function alertRules(enabled) {
  let since = Date.now();
  try { since = Number(localStorage.getItem('pulse:alert-since')) || Date.now(); } catch { /* private mode */ }
  const quiet = state.quiet || { on: false, from: 22, to: 7 };
  const digest = state.digest || { on: false, hour: 8 };
  return {
    enabled,
    words: state.watched,
    outlets: [...state.followed],
    muted: state.muted,
    since,
    quietFrom: quiet.on ? quiet.from : -1,
    quietTo: quiet.on ? quiet.to : -1,
    digestHour: digest.on ? digest.hour : -1
  };
}

function renderQuiet() {
  if (!el.quietOn) return;
  el.quietOn.checked = state.quiet.on;
  el.quietFrom.value = state.quiet.from;
  el.quietTo.value = state.quiet.to;
  el.quietFrom.disabled = !state.quiet.on;
  el.quietTo.disabled = !state.quiet.on;
}

function saveQuiet() {
  const hour = (value, fallback) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 && number <= 23 ? number : fallback;
  };
  state.quiet = {
    on: el.quietOn.checked,
    from: hour(el.quietFrom.value, 22),
    to: hour(el.quietTo.value, 7)
  };
  try { localStorage.setItem(STORAGE.quiet, JSON.stringify(state.quiet)); } catch { /* private mode */ }
  renderQuiet();
  pushAlerts(true);
}

el.quietOn.addEventListener('change', saveQuiet);
el.quietFrom.addEventListener('input', saveQuiet);
el.quietTo.addEventListener('input', saveQuiet);

function renderTrackedButton() {
  el.trackingBtn.textContent = state.tracked.length ? `Tracking (${state.tracked.length})` : 'Tracking';
}

/* Tell the reader when a tracked story gained coverage. */
function notifyTracked() {
  if (!state.tracked.length) return;
  const updates = [];
  for (const item of state.tracked) {
    const live = state.stories.find((story) => story.id === item.id);
    if (!live) continue;
    const now = live.clusterSize || 1;
    const seen = item.notified || item.count || 1;
    if (now > seen) {
      item.notified = now;
      updates.push({ title: item.title, add: now - seen });
    }
  }
  if (!updates.length) return;
  writeList(STORAGE.tracked, state.tracked);
  renderTrackedButton();
  if (el.trackingDialog.open) renderTracking();
  showToast(updates.length === 1
    ? `Tracked story has ${updates[0].add} new outlet${updates[0].add === 1 ? '' : 's'}`
    : `${updates.length} tracked stories have new coverage`);
}

function renderTracking() {
  el.trackingList.innerHTML = state.tracked.length
    ? state.tracked.map((item) => {
        const live = state.stories.find((story) => story.id === item.id);
        const now = live ? (live.clusterSize || 1) : 0;
        const before = item.count || 1;
        const line = now
          ? `${now} outlet${now === 1 ? '' : 's'} now · ${now > before ? `+${now - before} new` : 'no new outlets'} · started at ${before}`
          : 'Not in the live feed right now';
        return `<div class="tracking-item">
          <div>
            <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>
            <small>${escapeHtml(line)}</small>
          </div>
          <button class="link-btn" type="button" data-untrack="${escapeHtml(item.id)}">Remove</button>
        </div>`;
      }).join('')
    : '<p class="watch-empty">No tracked stories. Open a story and choose “Track this story”.</p>';
}

el.trackBtn.addEventListener('click', () => {
  const story = (state.dialogRows || [])[0];
  if (!story) return;
  const tracked = state.tracked.some((item) => item.id === story.id);
  if (tracked) {
    state.tracked = state.tracked.filter((item) => item.id !== story.id);
    showToast('Stopped tracking');
  } else {
    if (state.tracked.length >= 20) {
      showToast('Track up to 20 stories');
      return;
    }
    state.tracked.unshift({
      id: story.id,
      title: story.title,
      url: story.url,
      sourceName: story.sourceName,
      count: (state.dialogRows || []).length,
      at: Date.now()
    });
    showToast('Tracking this story');
  }
  writeList(STORAGE.tracked, state.tracked);
  renderTrackedButton();
  renderCoverage(state.dialogCluster);
});

el.trackingBtn.addEventListener('click', () => {
  renderTracking();
  if (!el.trackingDialog.open) el.trackingDialog.showModal();
});
el.trackingClose.addEventListener('click', () => el.trackingDialog.close());
el.trackingDialog.addEventListener('click', (event) => {
  if (event.target === el.trackingDialog) el.trackingDialog.close();
});
el.trackingList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-untrack]');
  if (!button) return;
  state.tracked = state.tracked.filter((item) => item.id !== button.dataset.untrack);
  writeList(STORAGE.tracked, state.tracked);
  renderTrackedButton();
  renderTracking();
  showToast('Stopped tracking');
});

function openCatchUp() {
  const seen = new Set();
  const picks = [];
  for (const story of [...state.visible].sort(SORTERS.coverage)) {
    const key = story.cluster || story.id;
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(story);
    if (picks.length === 5) break;
  }
  el.catchUpNote.textContent = picks.length
    ? `The five most covered stories in this view. Each line links to the original.`
    : 'No stories in this view. Clear a filter and try again.';
  el.catchUpList.innerHTML = picks.map((story) => `<li class="dialog-item">
    <span class="pip" style="--c:${escapeHtml(sourceMeta(story).color)}"></span>
    <div>
      <div class="dialog-meta">
        <span class="dialog-src">${escapeHtml(story.sourceName)}</span>
        <span class="dotsep" aria-hidden="true">·</span>
        <span>${story.clusterSize || 1} outlet${(story.clusterSize || 1) === 1 ? '' : 's'}</span>
      </div>
      <a class="dialog-link" href="${escapeHtml(story.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a>
    </div>
  </li>`).join('');
  if (!el.catchUpDialog.open) el.catchUpDialog.showModal();
}

el.catchUpBtn.addEventListener('click', openCatchUp);
el.catchUpClose.addEventListener('click', () => el.catchUpDialog.close());
el.catchUpDialog.addEventListener('click', (event) => {
  if (event.target === el.catchUpDialog) el.catchUpDialog.close();
});

/* A queue that fits a short block of time. */
function openReadQueue(minutes) {
  const pool = state.visible.filter((story) => !state.read.has(story.id) && !isMuted(story));
  const groups = new Map();
  for (const story of pool) {
    const cat = storyCategory(story);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(story);
  }
  for (const list of groups.values()) list.sort(SORTERS.coverage);
  const lists = [...groups.values()];
  const seen = new Set();
  const picks = [];
  let total = 0;
  while (picks.length < 15 && total < minutes && lists.some((list) => list.length)) {
    for (const list of lists) {
      let story;
      while ((story = list.shift()) && seen.has(story.cluster || story.id)) { /* next */ }
      if (!story) continue;
      seen.add(story.cluster || story.id);
      picks.push(story);
      total += readingMinutes(story);
      if (picks.length >= 15 || total >= minutes) break;
    }
  }
  el.queueNote.textContent = picks.length
    ? `${picks.length} unread stories · about ${total} minutes. A mix from this view.`
    : 'No unread stories in this view. Clear a filter and try again.';
  el.queueList.innerHTML = picks.map((story) => `<li class="dialog-item">
    <span class="pip" style="--c:${escapeHtml(sourceMeta(story).color)}"></span>
    <div>
      <div class="dialog-meta">
        <span class="dialog-src">${escapeHtml(story.sourceName)}</span>
        <span class="dotsep" aria-hidden="true">·</span>
        <span>${readingMinutes(story)} min</span>
      </div>
      <a class="dialog-link" data-read="${escapeHtml(story.id)}" href="${escapeHtml(story.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a>
    </div>
  </li>`).join('');
  if (!el.queueDialog.open) el.queueDialog.showModal();
}

el.read10Btn.addEventListener('click', () => openReadQueue(10));
el.read20Btn.addEventListener('click', () => openReadQueue(20));
el.queueClose.addEventListener('click', () => el.queueDialog.close());
el.queueDialog.addEventListener('click', (event) => {
  if (event.target === el.queueDialog) el.queueDialog.close();
});
el.queueList.addEventListener('click', (event) => {
  const link = event.target.closest('[data-read]');
  if (link) markRead(link.dataset.read);
});

/* Feed health is already in the news payload. Show it in the header. */
function healthFailures() {
  return [...state.health.values()].filter((source) => source && !source.ok);
}

function renderHealth() {
  const failures = healthFailures();
  if (state.mode === 'snapshot') {
    el.healthBadge.hidden = true;
    return;
  }
  if (state.mode !== 'live') {
    el.healthBadge.hidden = false;
    el.healthBadge.textContent = 'Feeds unreachable';
    el.healthBadge.classList.add('is-bad');
    return;
  }
  el.healthBadge.hidden = !failures.length;
  el.healthBadge.classList.toggle('is-bad', Boolean(failures.length));
  el.healthBadge.textContent = failures.length
    ? `${failures.length} feed${failures.length === 1 ? '' : 's'} down`
    : '';
}

function openHealth() {
  const failures = healthFailures();
  el.healthNote.textContent = state.mode === 'live'
    ? `${state.health.size - failures.length} of ${state.health.size} sources answered · ${state.fetchedAt ? `checked ${timeAgo(state.fetchedAt)}` : 'last check unknown'}`
    : 'Pulse is using a fallback feed. Source health is not available.';
  el.healthList.innerHTML = failures.length
    ? failures.map((source) => `<div class="tracking-item">
        <div><strong>${escapeHtml(source.name || source.id)}</strong><small>${escapeHtml(source.error || 'No items returned')}</small></div>
      </div>`).join('')
    : '<p class="watch-empty">Every source answered in the last check.</p>';
  if (!el.healthDialog.open) el.healthDialog.showModal();
}

el.healthBadge.addEventListener('click', openHealth);
el.healthClose.addEventListener('click', () => el.healthDialog.close());
el.healthDialog.addEventListener('click', (event) => {
  if (event.target === el.healthDialog) el.healthDialog.close();
});
el.healthRetry.addEventListener('click', async () => {
  el.healthRetry.disabled = true;
  await load({ force: true });
  el.healthRetry.disabled = false;
  openHealth();
});

function dayStamp(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function renderStats() {
  const DAYS = 84;
  const counts = new Map();
  for (const stamp of state.stats) {
    const key = dayStamp(new Date(stamp));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (DAYS - 1));

  let total = 0;
  let active = 0;
  let cells = '';
  for (let index = 0; index < DAYS; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const count = counts.get(dayStamp(date)) || 0;
    total += count;
    if (count) active += 1;
    const level = count === 0 ? 0 : count < 2 ? 1 : count < 4 ? 2 : count < 8 ? 3 : 4;
    cells += `<i data-l="${level}" title="${escapeHtml(date.toLocaleDateString())} · ${count} read"></i>`;
  }

  let streak = 0;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  while (counts.get(dayStamp(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  el.statsSummary.textContent = `${total} stor${total === 1 ? 'y' : 'ies'} read in 12 weeks · ${active} active day${active === 1 ? '' : 's'} · ${streak}-day streak`;
  el.statsHeatmap.innerHTML = cells;
}

el.statsBtn.addEventListener('click', () => {
  renderStats();
  if (!el.statsDialog.open) el.statsDialog.showModal();
});
el.statsClose.addEventListener('click', () => el.statsDialog.close());
el.statsDialog.addEventListener('click', (event) => {
  if (event.target === el.statsDialog) el.statsDialog.close();
});

el.savedDigestBtn.addEventListener('click', () => {
  const rows = state.stories.filter((story) => state.saved.has(story.id));
  if (!rows.length) {
    showToast('No saved stories yet');
    return;
  }
  const groups = new Map();
  for (const story of rows) {
    const folder = state.folders.find((item) => item.id === (state.folderMap[story.id] || ''));
    const name = folder?.name || 'Unfiled';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(story);
  }
  const sections = [...groups.entries()].map(([name, list]) => `<section>
    <h2>${escapeHtml(name)}</h2>
    <ol>${list.map((story) => `<li>
      <a href="${escapeHtml(story.url)}">${escapeHtml(story.title)}</a>
      <span>${escapeHtml(story.sourceName)} · ${escapeHtml(story.published ? new Date(story.published).toLocaleDateString() : 'date unknown')}</span>
    </li>`).join('')}</ol>
  </section>`).join('');
  const win = window.open('', '_blank');
  if (!win) {
    showToast('Allow pop-ups to make the PDF');
    return;
  }
  win.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8" />
    <title>Pulse saved stories</title>
    <style>
      body { max-width: 760px; margin: 0 auto; padding: 32px 26px; font: 14px/1.5 Georgia, serif; color: #14171c; }
      h1 { font: 800 26px/1.1 ui-sans-serif, system-ui, sans-serif; margin: 0 0 4px; }
      .sub { margin: 0 0 24px; color: #6b7280; font: 12px ui-sans-serif, system-ui, sans-serif; }
      h2 { font: 800 12px/1 ui-sans-serif, system-ui, sans-serif; text-transform: uppercase; letter-spacing: .12em; color: #b91c1c; margin: 22px 0 8px; }
      ol { margin: 0; padding-left: 20px; } li { margin: 0 0 10px; break-inside: avoid; }
      a { color: #14171c; text-decoration: none; font-weight: 600; }
      li span { display: block; margin-top: 2px; color: #6b7280; font: 11px ui-sans-serif, system-ui, sans-serif; }
      @media print { body { padding: 0; } }
    </style></head><body>
    <h1>Pulse — saved stories</h1>
    <p class="sub">${rows.length} saved stories · ${new Date().toLocaleDateString()}</p>
    ${sections}
    <script>window.print()</script>
    </body></html>`);
  win.document.close();
  win.focus();
});

el.trackBtn.setAttribute('aria-pressed', 'false');

function alertLabel() {
  const on = alertOn();
  el.alertBtn.textContent = on ? 'Desktop alerts on' : 'Turn on desktop alerts';
  el.alertBtn.setAttribute('aria-pressed', String(on));
}

async function setAlerts(on) {
  try {
    localStorage.setItem('pulse:alerts', on ? '1' : '0');
    if (on) localStorage.setItem('pulse:alert-since', String(Date.now()));
  } catch { /* private mode */ }
  alertLabel();
  try {
    const response = await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(alertRules(on))
    });
    if (!response.ok) throw new Error('bad status');
    showToast(on ? 'Desktop alerts on' : 'Alerts off');
  } catch {
    showToast('Could not reach the alert service');
  }
}

el.alertBtn.addEventListener('click', () => setAlerts(!alertOn()));

let alertsPushedAt = 0;

/* Keep the server rules in step with words, outlets and mute words. */
function pushAlerts(force = false) {
  if (!alertOn()) return;
  if (!force && Date.now() - alertsPushedAt < 20_000) return;
  alertsPushedAt = Date.now();
  fetch('/api/alerts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alertRules(true))
  }).catch(() => undefined);
}

/* ───────────────────────  Keyboard navigation  ──────────────────────── */

let focusIndex = -1;

function moveFocus(delta) {
  const cards = [...el.grid.querySelectorAll('.card')];
  if (!cards.length) return;
  focusIndex = Math.max(0, Math.min(cards.length - 1, focusIndex + delta));
  for (const card of cards) card.classList.remove('is-focused');
  const card = cards[focusIndex];
  card.classList.add('is-focused');
  card.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openPalette();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '?') {
    event.preventDefault();
    el.helpDialog.showModal();
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  const focused = el.grid.querySelector('.card.is-focused');
  if (event.key === 'j') {
    event.preventDefault();
    moveFocus(1);
  } else if (event.key === 'k') {
    event.preventDefault();
    moveFocus(-1);
  } else if (event.key === 'Enter' && focused) {
    event.preventDefault();
    focused.querySelector('.card-title a')?.click();
  } else if (event.key === 's' && focused) {
    event.preventDefault();
    toggleSave(focused.dataset.id, focused.querySelector('.save-btn'));
  } else if (event.key === 'c' && focused) {
    event.preventDefault();
    openCoverage(focused);
  } else if (event.key === 'r' && focused) {
    event.preventDefault();
    if (state.mode === 'snapshot') {
      showToast('The reader needs the desktop app');
      return;
    }
    openCoverage(focused);
    setTimeout(() => el.readBtn.click(), 160);
  }
});

/* ────────────  Custom channels, folders, mute and comparison  ───────── */

function openChannels() {
  renderChannelList();
  if (!el.channelDialog.open) el.channelDialog.showModal();
  el.channelName.focus();
}

function renderChannelList() {
  el.channelList.innerHTML = state.channels.length
    ? state.channels.map((channel) => `<button class="watch-chip" type="button" data-remove-channel="${escapeHtml(channel.id)}" title="Remove ${escapeHtml(channel.name)}">${escapeHtml(channel.name)}<span aria-hidden="true">×</span></button>`).join('')
    : '<p class="watch-empty">No channels yet. Name one and add a few words.</p>';
}

el.channelClose.addEventListener('click', () => el.channelDialog.close());

el.channelForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = el.channelName.value.trim();
  const terms = el.channelTerms.value.split(',').map((term) => term.trim().toLowerCase()).filter(Boolean);
  if (!name || !terms.length) return;
  if (state.channels.length >= 8) {
    showToast('Make up to 8 channels');
    return;
  }
  const channel = { id: `c-${Date.now().toString(36)}`, name, terms };
  state.channels.push(channel);
  writeList(STORAGE.channels, state.channels);
  el.channelName.value = '';
  el.channelTerms.value = '';
  renderChannelList();
  state.channel = channel.id;
  state.category = 'all';
  state.limit = PAGE_SIZE;
  render({ animate: true });
  showToast(`Channel “${name}” added`);
});

el.channelList.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-remove-channel]');
  if (!chip) return;
  const id = chip.dataset.removeChannel;
  state.channels = state.channels.filter((channel) => channel.id !== id);
  if (state.channel === id) state.channel = null;
  writeList(STORAGE.channels, state.channels);
  renderChannelList();
  render({ animate: false });
  showToast('Channel removed');
});

el.channelDialog.addEventListener('click', (event) => {
  if (event.target === el.channelDialog) el.channelDialog.close();
});

/* ── Saved folders ─────────────────────────────────────────────────────── */

function openFolders() {
  renderFolderList();
  if (!el.folderDialog.open) el.folderDialog.showModal();
  el.folderName.focus();
}

function renderFolderList() {
  el.folderList.innerHTML = state.folders.length
    ? state.folders.map((folder) => {
      const count = Object.values(state.folderMap).filter((id) => id === folder.id).length;
      return `<button class="watch-chip" type="button" data-remove-folder="${escapeHtml(folder.id)}" title="Remove ${escapeHtml(folder.name)}">${escapeHtml(folder.name)} · ${count}<span aria-hidden="true">×</span></button>`;
    }).join('')
    : '<p class="watch-empty">No folders yet.</p>';
}

function renderFolders() {
  el.folderBar.hidden = !state.savedOnly;
  if (!state.savedOnly) return;
  const counts = {};
  const unread = {};
  for (const id of state.saved) {
    const folder = state.folderMap[id] || '';
    counts[folder] = (counts[folder] || 0) + 1;
    if (!state.read.has(id)) unread[folder] = (unread[folder] || 0) + 1;
  }
  const chip = (value, label, count, fresh) => {
    const selected = value === '*' ? state.folderFilter === null : state.folderFilter === value;
    return `<button class="pill${selected ? ' is-on' : ''}" type="button" data-folder-filter="${escapeHtml(value)}">${escapeHtml(label)}<span class="pill-count">${count}</span>` +
      `<span class="pill-unread"${fresh ? '' : ' hidden'}>${fresh}</span></button>`;
  };
  const totalUnread = Object.values(unread).reduce((a, b) => a + b, 0);
  el.folderChips.innerHTML = chip('*', 'All', state.saved.size, totalUnread) +
    chip('', 'Unfiled', counts[''] || 0, unread[''] || 0) +
    state.folders.map((folder) => chip(folder.id, folder.name, counts[folder.id] || 0, unread[folder.id] || 0)).join('');
}

el.folderNew.addEventListener('click', openFolders);
el.folderClose.addEventListener('click', () => el.folderDialog.close());
el.folderDialog.addEventListener('click', (event) => {
  if (event.target === el.folderDialog) el.folderDialog.close();
});

el.folderForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = el.folderName.value.trim();
  if (!name) return;
  if (state.folders.length >= 12) {
    showToast('Make up to 12 folders');
    return;
  }
  const terms = el.folderTerms.value.split(',').map((term) => term.trim().toLowerCase()).filter(Boolean).slice(0, 6);
  state.folders.push({ id: `f-${Date.now().toString(36)}`, name, terms });
  writeList(STORAGE.folders, state.folders);
  el.folderName.value = '';
  el.folderTerms.value = '';
  renderFolderList();
  render({ animate: false });
  showToast(`Folder “${name}” added`);
});

el.folderList.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-remove-folder]');
  if (!chip) return;
  const id = chip.dataset.removeFolder;
  state.folders = state.folders.filter((folder) => folder.id !== id);
  for (const [storyId, folder] of Object.entries(state.folderMap)) {
    if (folder === id) delete state.folderMap[storyId];
  }
  if (state.folderFilter === id) state.folderFilter = null;
  writeList(STORAGE.folders, state.folders);
  try { localStorage.setItem(STORAGE.folderMap, JSON.stringify(state.folderMap)); } catch { /* private mode */ }
  renderFolderList();
  render({ animate: false });
  showToast('Folder removed');
});

el.folderChips.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-folder-filter]');
  if (!chip) return;
  state.folderFilter = chip.dataset.folderFilter === '*' ? null : chip.dataset.folderFilter;
  state.limit = PAGE_SIZE;
  render({ animate: false });
});

el.grid.addEventListener('change', (event) => {
  const select = event.target.closest('[data-folder-for]');
  if (!select) return;
  const id = select.dataset.folderFor;
  if (select.value) state.folderMap[id] = select.value;
  else delete state.folderMap[id];
  try { localStorage.setItem(STORAGE.folderMap, JSON.stringify(state.folderMap)); } catch { /* private mode */ }
  showToast(select.value ? 'Moved to a folder' : 'Moved to Unfiled');
  render({ animate: false });
});

/* ── Muted words ──────────────────────────────────────────────────────── */

el.muteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const word = el.muteInput.value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!word) return;
  if (state.muted.includes(word)) {
    showToast('Already muted');
    return;
  }
  if (state.muted.length >= 10) {
    showToast('Mute up to 10 words');
    return;
  }
  state.muted.push(word);
  writeList(STORAGE.muted, state.muted);
  pushAlerts();
  el.muteInput.value = '';
  renderMuteList();
  render({ animate: false });
  showToast(`Hiding stories with “${word}”`);
});

el.muteList.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-unmute]');
  if (!chip) return;
  state.muted = state.muted.filter((word) => word !== chip.dataset.unmute);
  writeList(STORAGE.muted, state.muted);
  pushAlerts();
  renderMuteList();
  render({ animate: false });
});

/* ── Comparison view and offline reader ──────────────────────────────── */

el.compareToggle.addEventListener('click', () => {
  state.compare = !state.compare;
  if (state.dialogCluster) renderCoverage(state.dialogCluster);
});

function readCache() {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE.readCache) || '{}');
    return map && typeof map === 'object' ? map : {};
  } catch {
    return {};
  }
}

let prefetchRun = false;

async function prefetchFollowed() {
  if (prefetchRun || !navigator.onLine || !state.watched.length) return;
  prefetchRun = true;
  const cached = readCache();
  const targets = state.stories
    .filter((story) => watchHits(story) && !cached[story.url])
    .slice(0, 4);
  for (const story of targets) {
    try {
      const response = await fetch(`/api/read?url=${encodeURIComponent(story.url)}`);
      const data = await response.json();
      if (data.paragraphs?.length) saveReadCache(story.url, data.paragraphs.slice(0, 8));
    } catch {
      /* offline or unsupported article */
    }
  }
}

function saveReadCache(url, paragraphs) {
  const map = readCache();
  readCacheMemo = null;
  map[url] = { t: Date.now(), paragraphs };
  const keys = Object.keys(map);
  if (keys.length > 12) {
    keys.sort((a, b) => map[a].t - map[b].t).slice(0, keys.length - 12).forEach((key) => delete map[key]);
  }
  try { localStorage.setItem(STORAGE.readCache, JSON.stringify(map)); } catch { /* full */ }
}

/* ─────────────────  Thumbnails for image-less feeds  ─────────────────── */

const imageQueue = [];
let imageWorkers = 0;

function fixMissingImages(list) {
  if (state.mode !== 'live') return;
  for (const story of list) {
    if (story.image || state.imageAsked.has(story.url)) continue;
    state.imageAsked.add(story.url);
    imageQueue.push(story);
  }
  runImageQueue();
}

function runImageQueue() {
  while (imageWorkers < 6 && imageQueue.length) {
    const story = imageQueue.shift();
    imageWorkers += 1;
    fetch(`/api/image?url=${encodeURIComponent(story.url)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data?.image) return;
        story.image = data.image;
        const img = el.grid.querySelector(`img[data-article="${CSS.escape(story.url)}"]`);
        if (img) {
          img.src = data.image;
          img.removeAttribute('data-article');
        }
      })
      .catch(() => undefined)
      .finally(() => {
        imageWorkers -= 1;
        runImageQueue();
      });
  }
}

/* Broken or hotlink-blocked thumbnails fall back to generated artwork. */
el.grid.addEventListener('error', (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fallback === '1') return;
  img.dataset.fallback = '1';
  img.src = artFor(img.dataset.cat || 'all', img.dataset.seed || 'pulse');
}, true);

/* Some feeds only expose 90px thumbnails, which look mushy at card size. */
el.grid.addEventListener('load', (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fallback === '1') return;
  if (img.naturalWidth > 0 && img.naturalWidth < 300) {
    img.dataset.fallback = '1';
    img.src = artFor(img.dataset.cat || 'all', img.dataset.seed || 'pulse');
  }
}, true);

/* ───────────────────────────  Fact check panel  ──────────────────────── */

let factRequest = 0;

function openFactCheck(id, claim = '') {
  const story = state.stories.find((row) => row.id === id);
  if (!story) return;
  const rows = state.clusters.get(story.cluster) || [story];
  const outlets = new Set(rows.map((row) => row.source));
  const leans = { left: 0, center: 0, right: 0 };
  for (const row of rows) {
    const lean = metaFor(row.source)?.lean;
    if (lean) leans[lean] += 1;
  }
  const labelled = leans.left + leans.center + leans.right;
  const first = rows.reduce((best, row) => {
    const time = Date.parse(row.published) || Infinity;
    return time < best.time ? { time, row } : best;
  }, { time: Infinity, row: null });
  const checking = String(claim || '').trim().slice(0, 300);
  const matches = checking ? [] : factMatches(story);
  const query = encodeURIComponent(checking || story.title);
  const links = [
    ['Snopes', `https://www.snopes.com/?s=${query}`],
    ['PolitiFact', `https://www.politifact.com/search/?q=${query}`],
    ['Full Fact', `https://fullfact.org/search/?q=${query}`],
    ['Google', `https://www.google.com/search?q=${query}+fact+check`]
  ];

  el.factBody.innerHTML = `
    <p class="fact-story">“<a href="${escapeHtml(story.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a>”</p>
    ${checking ? `<p class="fact-claim">Checking the selected text: “${escapeHtml(checking)}”</p>` : ''}
    <p class="dialog-note">Pulse does not decide what is true. It shows published fact checks and who reported the story.</p>
    <h3 class="fact-h">Published fact checks</h3>
    ${matches.length
      ? matches.map((item) => `<a class="fact-result" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.source)}${item.published ? ` · ${escapeHtml(new Date(item.published).toLocaleDateString())}` : ''}</span>
        </a>`).join('')
      : '<p class="dialog-note">No close match in Snopes, PolitiFact or Full Fact right now.</p>'}
    <div id="factApiResults" class="fact-api"><p class="dialog-note">Looking for published ratings…</p></div>
    <h3 class="fact-h">Who reported it</h3>
    <p class="fact-evidence">${outlets.size} outlet${outlets.size === 1 ? '' : 's'} · ${labelled ? `${leans.left} left · ${leans.center} center · ${leans.right} right` : 'no lean labels'}</p>
    ${first.row ? `<p class="fact-evidence">First reported by ${escapeHtml(first.row.sourceName)}, ${escapeHtml(timeAgo(first.row.published))}</p>` : ''}
    <h3 class="fact-h">Search fact-checkers</h3>
    <div class="fact-links">${links.map(([name, url]) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(name)}</a>`).join('')}</div>`;

  const request = ++factRequest;
  fetch(`/api/factcheck?q=${encodeURIComponent(checking || story.title)}`)
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (request !== factRequest) return;
      const box = document.getElementById('factApiResults');
      if (!box || !data) return;
      if (!data.configured) {
        box.innerHTML = '<p class="dialog-note">No rating service is connected. The search links below work now.</p>';
      } else if (!data.reviews?.length) {
        box.innerHTML = '<p class="dialog-note">No published rating found for this text.</p>';
      } else {
        box.innerHTML = data.reviews.map((review) => `<a class="fact-result" href="${escapeHtml(review.url)}" target="_blank" rel="noopener noreferrer">
          <strong>${escapeHtml(review.rating || 'Published review')}${review.publisher ? ` · ${escapeHtml(review.publisher)}` : ''}</strong>
          <span>${escapeHtml(review.claim || review.title || '')}</span>
        </a>`).join('');
      }
    })
    .catch(() => {
      if (request !== factRequest) return;
      const box = document.getElementById('factApiResults');
      if (box) box.innerHTML = '<p class="dialog-note">The rating service did not answer. The search links below work now.</p>';
    });

  if (!el.factDialog.open) el.factDialog.showModal();
}

el.factClose.addEventListener('click', () => el.factDialog.close());
el.factDialog.addEventListener('click', (event) => {
  if (event.target === el.factDialog) el.factDialog.close();
});

el.checkClaimBtn.addEventListener('click', () => {
  const selection = window.getSelection();
  const text = (selection?.toString() || '').trim().replace(/\s+/g, ' ');
  const node = selection?.anchorNode;
  const inside = node && el.dialogReader.contains(node.nodeType === 3 ? node.parentNode : node);
  if (!inside || text.length < 8) {
    showToast('Select some text in the reader first');
    return;
  }
  const story = (state.dialogRows || [])[0];
  if (story) openFactCheck(story.id, text);
});

/* ─────────────  Theme, command palette and extra panels  ──────────────── */

function autoThemeDark() {
  const hour = new Date().getHours();
  return hour >= 19 || hour < 7;
}

function applyThemeMode() {
  const mode = state.theme || 'auto';
  document.documentElement.dataset.theme =
    mode === 'auto' ? (autoThemeDark() ? 'dark' : 'light') : mode;
  applyAccent(state.accent);
  const label = mode === 'auto'
    ? 'Theme: auto, dark from 19:00 to 07:00'
    : `Theme: ${mode}`;
  el.theme.title = label;
  el.theme.setAttribute('aria-label', label);
}

setInterval(() => { if (state.theme === 'auto') applyThemeMode(); }, 10 * 60 * 1000);

function renderDigest() {
  el.digestOn.checked = state.digest.on;
  el.digestHour.value = state.digest.hour;
  el.digestHour.disabled = !state.digest.on;
}

function saveDigest() {
  const hour = Number(el.digestHour.value);
  state.digest = {
    on: el.digestOn.checked,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 8
  };
  try { localStorage.setItem(STORAGE.digest, JSON.stringify(state.digest)); } catch { /* private mode */ }
  renderDigest();
  pushAlerts(true);
}

el.digestOn.addEventListener('change', saveDigest);
el.digestHour.addEventListener('input', saveDigest);

function switchTab(kind, id) {
  state.category = 'all';
  state.channel = null;
  state.corner = null;
  state.sub = null;
  state.savedOnly = false;
  state.folderFilter = null;
  state.query = '';
  el.search.value = '';
  el.searchClear.hidden = true;
  el.savedBtn.setAttribute('aria-pressed', 'false');
  if (kind === 'cat') state.category = id;
  else if (kind === 'corner') state.corner = id;
  else if (kind === 'channel') state.channel = id;
  state.limit = PAGE_SIZE;
  syncCategories();
  render({ animate: true });
}

const palette = { items: [], index: 0 };

function paletteCommands() {
  /* Sports is shown as a corner. Do not add its hidden category as well. */
  const commands = CATEGORIES
    .filter((cat) => !CORNERS.some((corner) => corner.id === cat.id))
    .map((cat) => ({
      label: cat.id === 'all' ? 'All stories' : cat.label,
      hint: 'Channel',
      run: () => switchTab('cat', cat.id)
    }));
  commands.push(...CORNERS.map((corner) => ({
    label: corner.label,
    hint: 'Corner',
    run: () => switchTab('corner', corner.id)
  })));
  commands.push(...state.channels.map((channel) => ({
    label: channel.name,
    hint: 'Your channel',
    run: () => switchTab('channel', channel.id)
  })));
  commands.push(
    { label: 'Catch me up', hint: 'Action', run: () => el.catchUpBtn.click() },
    { label: 'Read for 10 minutes', hint: 'Action', run: () => openReadQueue(10) },
    { label: 'Read for 20 minutes', hint: 'Action', run: () => openReadQueue(20) },
    { label: 'Listen to digest', hint: 'Action', run: () => el.listenDigestBtn.click() },
    { label: 'Feed health', hint: 'Action', run: () => openHealth() },
    { label: 'Sort: For you', hint: 'Action', run: () => { el.sort.value = 'forYou'; el.sort.dispatchEvent(new Event('change')); } },
    { label: 'Turn off For you', hint: 'Action', run: () => { el.sort.value = 'recent'; el.sort.dispatchEvent(new Event('change')); showToast('For you sort off'); } },
    { label: 'Saved stories', hint: 'Action', run: () => { if (!state.savedOnly) el.savedBtn.click(); } },
    { label: 'Reading stats', hint: 'Action', run: () => el.statsBtn.click() },
    { label: 'Topics', hint: 'Action', run: () => el.topicsBtn.click() },
    { label: 'Quotes', hint: 'Action', run: () => el.quotesBtn.click() },
    { label: 'Tracking', hint: 'Action', run: () => el.trackingBtn.click() },
    { label: 'Storage', hint: 'Action', run: () => el.storageBtn.click() },
    { label: 'Sync devices', hint: 'Action', run: () => el.syncBtn.click() },
    { label: 'Refresh feeds', hint: 'Action', run: () => load({ force: true }) },
    { label: 'Search', hint: 'Action', run: () => el.search.focus() },
    { label: 'Toggle compact view', hint: 'Action', run: () => el.viewBtn.click() },
    { label: 'Change theme', hint: 'Action', run: () => el.theme.click() },
    { label: 'Shortcuts', hint: 'Action', run: () => el.helpDialog.showModal() }
  );
  /* A static snapshot has no server, so leave out commands that need one. */
  if (state.mode === 'snapshot') return commands.filter((command) => command.label !== 'Storage');
  /* Fixed names keep their labels. A custom channel that uses one gets a qualifier. */
  const seen = new Set(commands.filter((c) => c.hint !== 'Your channel').map((c) => c.label.toLowerCase()));
  for (const command of commands.filter((c) => c.hint === 'Your channel')) {
    const base = command.label;
    for (let n = 2; seen.has(command.label.toLowerCase()); n += 1) {
      command.label = `${base} (your channel${n > 2 ? ` ${n}` : ''})`;
    }
    seen.add(command.label.toLowerCase());
  }
  return commands;
}

function renderPalette() {
  const query = el.paletteInput.value.trim().toLowerCase();
  palette.items = paletteCommands()
    .filter((command) => !query || command.label.toLowerCase().includes(query) || command.hint.toLowerCase().includes(query));
  if (palette.index >= palette.items.length) palette.index = 0;
  el.paletteList.innerHTML = palette.items.length
    ? palette.items.map((command, index) => `<button class="palette-item${index === palette.index ? ' is-on' : ''}"
        type="button" role="option" data-command="${index}" aria-selected="${index === palette.index}">
        <span>${escapeHtml(command.label)}</span><span>${escapeHtml(command.hint)}</span>
      </button>`).join('')
    : '<p class="watch-empty">No match.</p>';
  el.paletteList.querySelector('.palette-item.is-on')?.scrollIntoView({ block: 'nearest' });
}

function openPalette() {
  palette.index = 0;
  el.paletteInput.value = '';
  renderPalette();
  if (!el.paletteDialog.open) el.paletteDialog.showModal();
  el.paletteInput.focus();
}

function runPalette(index) {
  const command = palette.items[index];
  if (!command) return;
  el.paletteDialog.close();
  setTimeout(() => { try { command.run(); } catch { /* skip */ } }, 0);
}

el.paletteInput.addEventListener('input', () => { palette.index = 0; renderPalette(); });

el.paletteInput.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    palette.index = Math.min(palette.items.length - 1, palette.index + 1);
    renderPalette();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    palette.index = Math.max(0, palette.index - 1);
    renderPalette();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    runPalette(palette.index);
  } else if (event.key === 'Escape') {
    el.paletteDialog.close();
  }
});

el.paletteList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-command]');
  if (button) runPalette(Number(button.dataset.command));
});

el.paletteDialog.addEventListener('click', (event) => {
  if (event.target === el.paletteDialog) el.paletteDialog.close();
});

/* ──────────────────────────────  Topics  ─────────────────────────────── */

async function showTopic(word) {
  el.topicNote.textContent = 'Loading the last 60 days…';
  let archived = state.topicCache.get(word);
  if (!archived) {
    try {
      const response = await fetch(`/api/archive/search?q=${encodeURIComponent(word)}`);
      const data = await response.json();
      archived = Array.isArray(data.stories) ? data.stories : [];
      state.topicCache.set(word, archived);
    } catch {
      archived = [];
    }
  }
  const live = state.stories.filter((story) => termHit(storyText(story), word));
  const seen = new Set();
  const rows = [...live, ...archived]
    .filter((story) => {
      if (seen.has(story.id)) return false;
      seen.add(story.id);
      return true;
    })
    .sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
    .slice(0, 40);
  el.topicNote.textContent = `${rows.length} stories for “${word}” · live feed and saved archive`;
  el.topicList.innerHTML = rows.length
    ? rows.map((story) => `<li class="dialog-item">
        <span class="pip" style="--c:${escapeHtml(sourceMeta(story).color)}"></span>
        <div>
          <div class="dialog-meta">
            <span class="dialog-src">${escapeHtml(story.sourceName)}</span>
            <span class="dotsep" aria-hidden="true">·</span>
            <time datetime="${escapeHtml(story.published || '')}">${story.published ? new Date(story.published).toLocaleDateString() : 'date unknown'}</time>
          </div>
          <a class="dialog-link" data-read="${escapeHtml(story.id)}" href="${escapeHtml(story.url)}"
             target="_blank" rel="noopener noreferrer">${escapeHtml(story.title)}</a>
        </div>
      </li>`).join('')
    : '<li class="dialog-item"><div class="dialog-note">No stories for this word yet.</div></li>';
}

function openTopics() {
  el.topicWords.innerHTML = state.watched.length
    ? state.watched.map((word) => {
        const count = state.stories.filter((story) => termHit(storyText(story), word)).length;
        return `<button class="watch-chip" type="button" data-topic="${escapeHtml(word)}">${escapeHtml(word)}<span class="sub-count">${count}</span></button>`;
      }).join('')
    : '<p class="watch-empty">Follow a word first, under Watching.</p>';
  el.topicNote.textContent = state.watched.length ? 'Choose a word to see its last 60 days.' : '';
  el.topicList.innerHTML = '';
  if (!el.topicsDialog.open) el.topicsDialog.showModal();
}

el.topicsBtn.addEventListener('click', openTopics);
el.topicsClose.addEventListener('click', () => el.topicsDialog.close());
el.topicsDialog.addEventListener('click', (event) => {
  if (event.target === el.topicsDialog) el.topicsDialog.close();
});
el.topicWords.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-topic]');
  if (chip) showTopic(chip.dataset.topic);
});
el.topicList.addEventListener('click', (event) => {
  const link = event.target.closest('[data-read]');
  if (link) markRead(link.dataset.read);
});

/* ──────────────────────────────  Quotes  ─────────────────────────────── */

function renderQuotes() {
  el.quotesList.innerHTML = state.quotes.length
    ? [...state.quotes].reverse().map((quote) => `<div class="quote-item">
        <blockquote>“${escapeHtml(quote.text)}”</blockquote>
        <small>${escapeHtml(quote.sourceName || '')} ·
          <a href="${escapeHtml(quote.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(quote.title || 'Story')}</a></small>
        <button class="link-btn" type="button" data-remove-quote="${escapeHtml(quote.id)}">Remove</button>
      </div>`).join('')
    : '<p class="watch-empty">No quotes yet. Select text in the reader.</p>';
}

/* Keep the selected passage when the reader clicks a text action. */
for (const button of [el.saveQuoteBtn, el.checkClaimBtn]) {
  button.addEventListener('mousedown', (event) => event.preventDefault());
}

el.saveQuoteBtn.addEventListener('click', () => {
  const selection = window.getSelection();
  const text = (selection?.toString() || '').trim().replace(/\s+/g, ' ');
  const node = selection?.anchorNode;
  const inside = node && el.dialogReader.contains(node.nodeType === 3 ? node.parentNode : node);
  if (!inside || text.length < 8) {
    showToast('Select some text in the reader first');
    return;
  }
  const story = (state.dialogRows || [])[0];
  if (!story) return;
  state.quotes.push({
    id: `q-${Date.now()}`,
    text: text.slice(0, 500),
    title: story.title,
    url: story.url,
    sourceName: story.sourceName,
    at: Date.now()
  });
  state.quotes = state.quotes.slice(-100);
  writeList(STORAGE.quotes, state.quotes);
  showToast('Quote saved');
});

el.quotesBtn.addEventListener('click', () => {
  renderQuotes();
  if (!el.quotesDialog.open) el.quotesDialog.showModal();
});
el.quotesClose.addEventListener('click', () => el.quotesDialog.close());
el.quotesDialog.addEventListener('click', (event) => {
  if (event.target === el.quotesDialog) el.quotesDialog.close();
});
el.quotesList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-quote]');
  if (!button) return;
  state.quotes = state.quotes.filter((quote) => quote.id !== button.dataset.removeQuote);
  writeList(STORAGE.quotes, state.quotes);
  renderQuotes();
  showToast('Quote removed');
});

/* ────────────────────────────  OPML export  ──────────────────────────── */

el.opmlBtn.addEventListener('click', () => {
  const groups = new Map();
  for (const source of state.catalog.values()) {
    const feeds = (source.feeds || []).filter((url) => /^https?:\/\//i.test(url));
    if (!feeds.length) continue;
    const label = CATEGORY_META[source.categories?.[0]]?.label || 'Other';
    if (!groups.has(label)) groups.set(label, []);
    for (const url of feeds) groups.get(label).push({ name: source.name, url });
  }
  const body = [...groups.entries()].map(([label, feeds]) => `<outline text="${escapeHtml(label)}">
${feeds.map((feed) => `  <outline type="rss" text="${escapeHtml(feed.name)}" xmlUrl="${escapeHtml(feed.url)}" />`).join('\n')}
</outline>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>Pulse feeds</title></head><body>\n${body}\n</body></opml>`;
  const blob = new Blob([xml], { type: 'text/x-opml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'pulse-feeds.opml';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const count = [...state.catalog.values()].filter((source) => (source.feeds || []).length).length;
  showToast(`Exported ${count} feeds`);
});

/* ──────────────────────────────  Storage  ───────────────────────────── */

function formatSize(bytes) {
  if (!bytes) return '0 KB';
  return bytes > 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function localPulseBytes() {
  let bytes = 0;
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith('pulse:')) continue;
    bytes += (key.length + (localStorage.getItem(key) || '').length) * 2;
  }
  return bytes;
}

async function renderStorage() {
  const cache = readCache();
  const cached = Object.keys(cache).length;
  const readerBytes = (localStorage.getItem(STORAGE.readCache) || '').length * 2;
  const quoteBytes = (localStorage.getItem(STORAGE.quotes) || '').length * 2;
  let server = null;
  try {
    const response = await fetch('/api/storage');
    if (response.ok) server = await response.json();
  } catch { /* server down */ }
  el.storageBody.innerHTML = `
    <div class="storage-row"><span>Reader cache</span><span>${cached} article${cached === 1 ? '' : 's'} · ${formatSize(readerBytes)}</span></div>
    <div class="storage-row"><span>Quotes</span><span>${state.quotes.length} · ${formatSize(quoteBytes)}</span></div>
    <div class="storage-row"><span>Saved and read marks</span><span>${state.saved.size} saved · ${state.read.size} read</span></div>
    <div class="storage-row"><span>All Pulse data on this browser</span><span>${formatSize(localPulseBytes())}</span></div>
    <div class="storage-row"><span>Image cache on the server</span><span>${server ? `${server.images} images · ${formatSize(server.files.images)}` : 'unavailable'}</span></div>
    <div class="storage-row"><span>Story archive</span><span>${server ? `${server.archived} stories · ${formatSize(server.files.archive)}` : 'unavailable'}</span></div>
    <div class="storage-row"><span>Saved feed copy</span><span>${server ? `${server.live} stories · ${formatSize(server.files.snapshot)}` : 'unavailable'}</span></div>`;
}

el.storageBtn.addEventListener('click', async () => {
  el.storageBody.innerHTML = '<p class="dialog-note">Reading storage…</p>';
  if (!el.storageDialog.open) el.storageDialog.showModal();
  await renderStorage();
});
el.storageClose.addEventListener('click', () => el.storageDialog.close());
el.storageDialog.addEventListener('click', (event) => {
  if (event.target === el.storageDialog) el.storageDialog.close();
});
el.clearReaderCache.addEventListener('click', () => {
  try { localStorage.removeItem(STORAGE.readCache); } catch { /* private mode */ }
  readCacheMemo = null;
  showToast('Reader cache cleared');
  renderStorage();
});

/* ─────────────────────────────  Boot  ─────────────────────────────────── */

el.refresh.setAttribute('aria-label', 'Refresh all feeds');
loadPrefs();
try { state.compact = localStorage.getItem('pulse:compact') === '1'; } catch { state.compact = false; }
document.body.classList.toggle('compact', state.compact);
el.viewBtn.setAttribute('aria-pressed', String(state.compact));
feedCategoryOptions();
applyThemeMode();
alertLabel();
applyReaderSize();
renderQuiet();
renderDigest();
renderTrackedButton();
if (!state.watched.length) state.watchOnly = false;
updateSourceLabel();
renderFooter();
readAppVersion().then((version) => {
  if (!version) return;
  state.appVersion = version;
  renderModeNote();
});
renderWatchMenu();
renderFolderList();
paintSkeletons();
renderCategories();
setStatus('Connecting to the wire…', true);
load();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
