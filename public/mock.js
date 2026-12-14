/* Bundled demo feed.
 * Used only when the local API and the static snapshot are both unreachable,
 * so the layout always renders fully populated (even offline).
 * `hours` is converted to a real timestamp at runtime, keeping it evergreen.
 */

export const MOCK_STORIES = [
  // Same event, four outlets — demonstrates the coverage bar.
  {
    source: 'theverge', hours: 1.2,
    title: 'Apple unveils M5 MacBook Pro with a renewed on-device AI push',
    preview: 'The refreshed 14- and 16-inch MacBook Pros arrive with the M5 chip, a brighter display and a neural engine Apple says is built for local model inference. Prices start where the M4 lineup left off, with pre-orders opening this week.',
    url: 'https://www.theverge.com/'
  },
  {
    source: 'techcrunch', hours: 2.4,
    title: 'Apple M5 MacBook Pro brings a 20% GPU jump and longer battery life',
    preview: 'Benchmarks shared with press show meaningful gains in graphics workloads, while Apple claims two extra hours of video playback. The company is positioning the laptop as a developer machine for running models locally.',
    url: 'https://techcrunch.com/'
  },
  {
    source: 'arstechnica', hours: 3.1,
    title: 'M5 MacBook Pro review: Apple\u2019s quietest performance leap in years',
    preview: 'The M5 is not a reinvention, but a disciplined refinement. Sustained loads hold their clocks far better than the previous generation, and the fan profile is noticeably calmer under pressure.',
    url: 'https://arstechnica.com/'
  },
  {
    source: 'wired', hours: 5.5,
    title: 'Apple M5 MacBook Pro: what the benchmarks actually show',
    preview: 'Synthetic scores tell one story, real workloads tell another. We ran video exports, local language models and a week of normal use to see where the new chip genuinely pulls ahead.',
    url: 'https://www.wired.com/'
  },

  // Same event, three outlets.
  {
    source: 'eurogamer', hours: 0.6,
    title: 'Nintendo Switch 2 sales top 20 million units in its first year',
    preview: 'Nintendo says the console has become its fastest-selling hardware ever, driven by a strong launch slate and steady supply. The company also confirmed a new bundle for the holiday quarter.',
    url: 'https://www.eurogamer.net/'
  },
  {
    source: 'eurogamer', hours: 1.8,
    title: 'Nintendo Switch 2 hits 20 million units, raises full-year forecast',
    preview: 'Strong software attach rates pushed the company to lift its guidance. Executives pointed to digital sales and a healthy lineup of first-party titles arriving before spring.',
    url: 'https://www.eurogamer.net/'
  },
  {
    source: 'kotaku', hours: 2.9,
    title: 'Nintendo Switch 2 sales hit 20 million units, and the console is only getting started',
    preview: 'A year into its life, the Switch 2 has cleared a milestone most consoles never reach. Analysts credit backwards compatibility and a steady drip of remasters that kept the library deep.',
    url: 'https://kotaku.com/'
  },

  // Same event, three entertainment outlets.
  {
    source: 'variety', hours: 4.2,
    title: 'Denis Villeneuve begins filming Dune: Part Three in Budapest',
    preview: 'Production has officially started on the next chapter of the sci-fi saga, with the core cast returning and a handful of new names joining the ensemble. The studio is targeting a late 2027 release.',
    url: 'https://variety.com/'
  },
  {
    source: 'deadline', hours: 5.1,
    title: 'Dune: Part Three starts production in Budapest for 2027 release',
    preview: 'Sources close to the production say the shoot will run through the winter across Hungary and Jordan. The budget is expected to eclipse the previous film, which grossed more than $700 million worldwide.',
    url: 'https://deadline.com/'
  },
  {
    source: 'thr', hours: 6.7,
    title: 'Dune: Part Three begins filming in Budapest with returning ensemble',
    preview: 'The third installment adapts the later chapters of Frank Herbert\u2019s novel, a tonal shift that the filmmakers have described as the most challenging material yet. IMAX cameras are being used throughout.',
    url: 'https://www.hollywoodreporter.com/'
  },

  // Science cluster.
  {
    source: 'spacecom', hours: 2.1,
    title: 'James Webb telescope detects water vapor on a nearby exoplanet',
    preview: 'Astronomers using the James Webb Space Telescope report a clear water signature in the atmosphere of a world roughly 40 light-years away. The finding strengthens the case for follow-up observations with larger instruments.',
    url: 'https://www.space.com/'
  },
  {
    source: 'physorg', hours: 7.4,
    title: 'James Webb spots water vapor in the atmosphere of exoplanet K2-18b',
    preview: 'The detection, made during a transit observation, adds to a growing body of evidence that temperate sub-Neptunes can retain substantial volatiles. Researchers caution that the signal is not yet a biosignature.',
    url: 'https://phys.org/'
  },
  {
    source: 'nature', hours: 9.2,
    title: 'CRISPR therapy restores hearing in children born with rare genetic deafness',
    preview: 'A small clinical trial reports that five of six participants gained measurable hearing after a single injection. Researchers say the results, while early, suggest gene editing can address structural causes of hearing loss.',
    url: 'https://www.nature.com/'
  },
  {
    source: 'sciam', hours: 11.5,
    title: 'Inside the race to build a quantum computer that actually helps chemists',
    preview: 'Error correction remains the central obstacle, but new architectures are bringing modest molecular simulations within reach. Chemists explain what they would do with 100 reliable logical qubits.',
    url: 'https://www.scientificamerican.com/'
  },

  // Tech singles.
  {
    source: 'pcgamer', hours: 3.8,
    title: 'Valve quietly ships a Steam Deck update that adds frame generation',
    preview: 'The optional toggle is available in the beta channel and targets a locked 30 fps baseline. Early testers report playable results in demanding titles, with some visual artifacts at lower resolutions.',
    url: 'https://www.pcgamer.com/'
  },
  {
    source: 'tomsguide', hours: 6.2,
    title: 'We tested the first PCIe 6.0 SSD and it runs alarmingly hot',
    preview: 'Sequential reads hit 28 GB/s in our test bench, roughly double the best PCIe 5.0 drives. A substantial heatsink is not optional, and sustained writes throttle quickly without airflow.',
    url: 'https://www.tomshardware.com/'
  },
  {
    source: 'gamesradar', hours: 8.9,
    title: 'The next Elder Scrolls game is still years away, Bethesda confirms',
    preview: 'Studio leadership says the team remains focused on Starfield support and Fallout 76 updates. Concept work on the next entry continues, but no release window has been discussed internally.',
    url: 'https://www.gamesradar.com/'
  },
  {
    source: 'polygon', hours: 10.1,
    title: 'The best games of 2026 so far, according to our critics',
    preview: 'From a sprawling open-world RPG to a two-hour puzzle game about grief, this year\u2019s standouts share a willingness to slow down. Here are the titles worth your weekend.',
    url: 'https://www.polygon.com/'
  },
  {
    source: 'pitchfork', hours: 12.6,
    title: 'The 25 best albums of the year so far',
    preview: 'A mid-year accounting of records that reward patience: art-rock epics, bedroom pop exorcisms and one genuinely surprising country reinvention. Every entry includes a listening note.',
    url: 'https://pitchfork.com/'
  },
  {
    source: 'rollingstone', hours: 14.3,
    title: 'Inside the strange, brilliant return of the concept album',
    preview: 'Artists are increasingly treating records as complete narratives again, complete with interludes and recurring characters. We spoke to five of them about why the format is suddenly viable.',
    url: 'https://www.rollingstone.com/'
  },
  {
    source: 'npr', hours: 1.5,
    title: 'A small town tried four-day workweeks. Almost no one wants to go back.',
    preview: 'Two years into a municipal pilot, employees report lower burnout and the city says services held steady. The results add to a growing, if contested, body of evidence on shorter schedules.',
    url: 'https://www.npr.org/'
  },
  {
    source: 'reuters', hours: 0.9,
    title: 'Global climate talks extend past deadline as financing dispute drags on',
    preview: 'Negotiators worked through the night on a package covering adaptation funding for low-lying states. Several delegations said the current draft leaves too much unresolved.',
    url: 'https://www.reuters.com/'
  },
  {
    source: 'bbc', hours: 2.7,
    title: 'Central bank holds rates steady, signals a slower path to cuts',
    preview: 'Policymakers cited sticky services inflation and a resilient labour market. Markets had priced in a modest chance of a cut, and bond yields rose modestly after the announcement.',
    url: 'https://www.bbc.co.uk/news'
  },
  {
    source: 'ap', hours: 4.6,
    title: 'Record heat drives emergency grid measures across three states',
    preview: 'Utilities asked residents to reduce consumption during peak hours as demand approached all-time highs. Hospitals and cooling centres extended their hours through the weekend.',
    url: 'https://apnews.com/'
  },
  {
    source: 'aljazeera', hours: 5.8,
    title: 'Aid convoys reach besieged region after weeks of negotiation',
    preview: 'Trucks carrying food, water and medical supplies crossed the border under a temporary agreement. Aid agencies warn the window is narrow and access remains fragile.',
    url: 'https://www.aljazeera.com/'
  },
  {
    source: 'bloomberg', hours: 7.1,
    title: 'Chipmakers extend rally as AI infrastructure orders accelerate',
    preview: 'Suppliers reported a surge in bookings for networking and power components, suggesting the buildout is broadening beyond flagship accelerators. Analysts raised targets across the sector.',
    url: 'https://www.bloomberg.com/'
  },
  {
    source: 'ft', hours: 8.4,
    title: 'Private credit boom draws scrutiny from regulators',
    preview: 'Supervisors are asking banks to disclose more about their exposure to fast-growing private lenders. The concern is that risk has migrated outside traditional oversight without being fully priced.',
    url: 'https://www.ft.com/'
  },
  {
    source: 'dw', hours: 9.8,
    title: 'European manufacturers warn of a widening skills gap',
    preview: 'Industry groups say vacancies in electrical and mechanical trades are delaying factory upgrades. Apprenticeship programmes are expanding, but trainers say the pipeline is years from catching up.',
    url: 'https://www.dw.com/'
  },
  {
    source: 'wsj', hours: 13.2,
    title: 'Retailers rethink the holiday calendar as shipping costs climb',
    preview: 'Some chains are pulling promotions earlier and leaning harder on regional warehouses. Executives say the shift is less about demand and more about protecting margins.',
    url: 'https://www.wsj.com/'
  },
  {
    source: 'livescience', hours: 15.6,
    title: 'A new species of deep-sea sponge was found growing on a shipping container',
    preview: 'Researchers surveying a debris field off the coast found the sponge colonising a sunken container at 3,000 metres. The discovery complicates assumptions about how quickly life adapts to artificial surfaces.',
    url: 'https://www.livescience.com/'
  },
  {
    source: 'eurogamer', hours: 16.9,
    title: 'A cult-classic RPG is getting a full remake, and the original director is involved',
    preview: 'The studio confirmed a ground-up rebuild with modernised combat and a re-recorded score. The original director is consulting on narrative changes, which will be optional at key story beats.',
    url: 'https://www.eurogamer.net/'
  },
  {
    source: 'deadline', hours: 18.4,
    title: 'Streaming services are quietly betting on fewer, bigger shows',
    preview: 'Order volumes are down, but budgets per project are up. Executives describe a shift from volume to event programming, with longer gaps between seasons.',
    url: 'https://deadline.com/'
  }
];
