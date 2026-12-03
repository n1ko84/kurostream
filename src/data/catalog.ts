export type TitleLang = 'EN' | 'JP';
export type SubFilter = 'ALL' | 'SUB' | 'DUB';
export type TrendingPeriod = 'DAY' | 'WEEK' | 'MONTH';
export type ScheduleDay = 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN' | 'MON';
export type RankStyle = 'circuit' | 'sakura' | 'ember' | 'tidal' | 'carbon';

export interface AnimeEntry {
  id: number;
  titleEn: string;
  titleJp: string;
  synopsis: string;
  coverImage: string;
  bannerImage: string;
  accentColor: string;
  score: number;
  format: 'TV' | 'ONA' | 'MOVIE' | 'OVA' | 'SPECIAL';
  status: 'RELEASING' | 'FINISHED' | 'NOT_YET_RELEASED';
  year: number;
  duration: number;
  episodesTotal: number | null;
  episodesSub: number;
  episodesDub: number;
  rating: string;
  genres: string[];
  studio: string;
  trailerYoutubeId?: string;
  demoStreamUrl: string;
  airingDay: ScheduleDay;
  airingTime: string;
  section: 'latest' | 'new' | 'upcoming';
  popularityRank: number;
}

export interface CommunityPost {
  id: string;
  tag: 'DISCUSSION' | 'THEORY' | 'REVIEW' | 'NEWS' | 'SPOILER';
  title: string;
  author: string;
  rankStyle: RankStyle;
  rankLabel: string;
  votes: number;
  replies: number;
  timeAgo: string;
}

export interface ChatMessage {
  id: string;
  user: string;
  rankStyle: RankStyle;
  text: string;
  time: string;
}

/**
 * Generates crisp procedural cyber-anime poster SVGs as instant zero-latency fallback
 * artwork when offline or while external AniList posters load.
 */
export function makePosterSvg(title: string, badge: string, c1: string, c2: string, accent: string): string {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 22);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 430" width="300" height="430">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
      <linearGradient id="fade" x1="0" y1="0.45" x2="0" y2="1">
        <stop offset="0%" stop-color="#050609" stop-opacity="0"/>
        <stop offset="100%" stop-color="#050609" stop-opacity="0.96"/>
      </linearGradient>
    </defs>
    <rect width="300" height="430" fill="url(#bg)"/>
    <circle cx="220" cy="110" r="110" fill="${accent}" opacity="0.16"/>
    <polygon points="0,250 300,150 300,430 0,430" fill="#06080f" opacity="0.48"/>
    <line x1="22" y1="30" x2="278" y2="30" stroke="${accent}" stroke-width="2" opacity="0.7"/>
    <polygon points="48,190 150,74 252,190 212,248 88,248" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
    <circle cx="150" cy="162" r="44" fill="none" stroke="${accent}" stroke-width="3" stroke-dasharray="10 6"/>
    <rect width="300" height="430" fill="url(#fade)"/>
    <text x="22" y="362" fill="${accent}" font-family="monospace" font-size="12" font-weight="800" letter-spacing="3">${badge}</text>
    <text x="22" y="392" fill="#ffffff" font-family="sans-serif" font-size="22" font-weight="900">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function makeBannerSvg(title: string, c1: string, c2: string, accent: string): string {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 540" width="1280" height="540">
    <defs>
      <linearGradient id="b" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="#050609"/>
      </linearGradient>
    </defs>
    <rect width="1280" height="540" fill="url(#b)"/>
    <circle cx="960" cy="210" r="240" fill="${accent}" opacity="0.18"/>
    <polygon points="740,540 1040,40 1280,40 1280,540" fill="#07090f" opacity="0.45"/>
    <circle cx="960" cy="240" r="135" fill="none" stroke="${accent}" stroke-width="3" stroke-dasharray="18 10" opacity="0.65"/>
    <text x="820" y="255" fill="#ffffff" opacity="0.08" font-family="sans-serif" font-size="78" font-weight="900">${safeTitle.slice(0, 12)}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Legal, open-license Creative Commons animated short films (Blender Foundation) for instant HTML5 player playback
export const OPEN_LICENSE_STREAMS = [
  {
    label: 'Sintel (Blender Open Movie — 720p CC-BY)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
  },
  {
    label: 'Tears of Steel (Blender Sci-Fi Short — CC-BY)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  },
  {
    label: 'Big Buck Bunny (Blender Open Movie — CC-BY)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  },
];

export const FALLBACK_CATALOG: AnimeEntry[] = [
  {
    id: 154587,
    titleEn: "Frieren: Beyond Journey's End",
    titleJp: 'Sousou no Frieren',
    synopsis:
      'After a ten-year quest to defeat the Demon King alongside her party of heroes, the elven mage Frieren embarks on a quiet pilgrimage across the realm to understand humanity and memory.',
    coverImage: makePosterSvg('Frieren', 'FANTASY · 2026', '#102438', '#0a0d16', '#7ccf00'),
    bannerImage: makeBannerSvg('FRIEREN', '#0f273c', '#182436', '#7ccf00'),
    accentColor: '#7ccf00',
    score: 9.1,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 28,
    episodesSub: 28,
    episodesDub: 26,
    rating: 'PG-13',
    genres: ['Adventure', 'Drama', 'Fantasy'],
    studio: 'Madhouse',
    trailerYoutubeId: 'Iwr1aLEDpe4',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'TUE',
    airingTime: '17:30',
    section: 'latest',
    popularityRank: 1,
  },
  {
    id: 151807,
    titleEn: 'Solo Leveling: Arise from the Shadow',
    titleJp: 'Ore dake Level Up na Ken',
    synopsis:
      'Sung Jinwoo, once known as humanity’s weakest hunter, awakens a hidden System interface allowing him to level up without limit inside lethal dungeon gates.',
    coverImage: makePosterSvg('Solo Leveling', 'ACTION · ONA', '#171036', '#06070d', '#38bdf8'),
    bannerImage: makeBannerSvg('SOLO LEVELING', '#18103a', '#0c1328', '#38bdf8'),
    accentColor: '#38bdf8',
    score: 8.7,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 13,
    episodesSub: 13,
    episodesDub: 11,
    rating: 'R-17+',
    genres: ['Action', 'Adventure', 'Fantasy'],
    studio: 'A-1 Pictures',
    trailerYoutubeId: 'bssSj4cYwdI',
    demoStreamUrl: OPEN_LICENSE_STREAMS[1].url,
    airingDay: 'TUE',
    airingTime: '19:00',
    section: 'latest',
    popularityRank: 2,
  },
  {
    id: 145064,
    titleEn: 'Jujutsu Kaisen: Shibuya & Culling Arc',
    titleJp: 'Jujutsu Kaisen',
    synopsis:
      'Yuji Itadori and the sorcerers of Tokyo Jujutsu High confront catastrophic curses across an escalating supernatural conflict reshaping modern Japan.',
    coverImage: makePosterSvg('Jujutsu Kaisen', 'DARK ACTION', '#2e0b16', '#09070c', '#fb7185'),
    bannerImage: makeBannerSvg('JUJUTSU KAISEN', '#330c18', '#140b1c', '#fb7185'),
    accentColor: '#fb7185',
    score: 8.8,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 23,
    episodesSub: 23,
    episodesDub: 23,
    rating: 'R-17+',
    genres: ['Action', 'Drama', 'Supernatural'],
    studio: 'MAPPA',
    trailerYoutubeId: 'PKHQuQF1S8k',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'WED',
    airingTime: '18:00',
    section: 'latest',
    popularityRank: 3,
  },
  {
    id: 171018,
    titleEn: 'Dan Da Dan',
    titleJp: 'Dandadan',
    synopsis:
      'Two high schoolers—one who believes in ghosts and one obsessed with aliens—stumble into chaotic occult battles blending frantic kinetic animation and sci-fi absurdity.',
    coverImage: makePosterSvg('DAN DA DAN', 'SCI-FI · OCCULT', '#241338', '#080a12', '#c084fc'),
    bannerImage: makeBannerSvg('DAN DA DAN', '#281142', '#0e1326', '#c084fc'),
    accentColor: '#c084fc',
    score: 8.6,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 12,
    episodesSub: 12,
    episodesDub: 12,
    rating: 'R-17+',
    genres: ['Action', 'Comedy', 'Sci-Fi', 'Supernatural'],
    studio: 'Science SARU',
    trailerYoutubeId: '0XJxfbN36Uw',
    demoStreamUrl: OPEN_LICENSE_STREAMS[1].url,
    airingDay: 'WED',
    airingTime: '20:30',
    section: 'latest',
    popularityRank: 4,
  },
  {
    id: 21,
    titleEn: 'One Piece: Egghead Arc',
    titleJp: 'One Piece',
    synopsis:
      'Monkey D. Luffy and the Straw Hat crew land on Dr. Vegapunk’s futuristic island of Egghead, uncovering ancient secrets as World Government forces close in.',
    coverImage: makePosterSvg('One Piece', 'ADVENTURE · TV', '#0c2738', '#070a12', '#f59e0b'),
    bannerImage: makeBannerSvg('ONE PIECE', '#102d42', '#171522', '#f59e0b'),
    accentColor: '#f59e0b',
    score: 8.8,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: null,
    episodesSub: 1122,
    episodesDub: 1096,
    rating: 'PG-13',
    genres: ['Action', 'Adventure', 'Fantasy'],
    studio: 'Toei Animation',
    trailerYoutubeId: 'MCb13lbVGE0',
    demoStreamUrl: OPEN_LICENSE_STREAMS[2].url,
    airingDay: 'THU',
    airingTime: '16:00',
    section: 'latest',
    popularityRank: 5,
  },
  {
    id: 339,
    titleEn: 'Serial Experiments Lain',
    titleJp: 'Serial Experiments Lain',
    synopsis:
      'Following a classmate’s mysterious email from beyond death, introverted teenager Lain Iwakura dives deep into the Wired—blurring reality, identity, and networked consciousness.',
    coverImage: makePosterSvg('Lain // Wired', 'CYBERPUNK · CULT', '#122226', '#06070a', '#2dd4bf'),
    bannerImage: makeBannerSvg('SERIAL LAIN', '#112529', '#090d14', '#2dd4bf'),
    accentColor: '#2dd4bf',
    score: 8.5,
    format: 'TV',
    status: 'FINISHED',
    year: 1998,
    duration: 24,
    episodesTotal: 13,
    episodesSub: 13,
    episodesDub: 13,
    rating: 'R-17+',
    genres: ['Drama', 'Mystery', 'Psychological', 'Sci-Fi'],
    studio: 'Triangle Staff',
    trailerYoutubeId: 'p9kYAEyVjEY',
    demoStreamUrl: OPEN_LICENSE_STREAMS[1].url,
    airingDay: 'TUE',
    airingTime: '22:00',
    section: 'new',
    popularityRank: 6,
  },
  {
    id: 127230,
    titleEn: 'Chainsaw Man',
    titleJp: 'Chainsaw Man',
    synopsis:
      'Denji merges with his chainsaw devil Pochita and joins Public Safety Devil Hunters in a gritty, cinematic dark-action world.',
    coverImage: makePosterSvg('Chainsaw Man', 'ACTION · HORROR', '#30110d', '#09070a', '#ef4444'),
    bannerImage: makeBannerSvg('CHAINSAW MAN', '#36130e', '#0d0b14', '#ef4444'),
    accentColor: '#ef4444',
    score: 8.5,
    format: 'TV',
    status: 'FINISHED',
    year: 2025,
    duration: 24,
    episodesTotal: 12,
    episodesSub: 12,
    episodesDub: 12,
    rating: 'R-17+',
    genres: ['Action', 'Horror', 'Supernatural'],
    studio: 'MAPPA',
    trailerYoutubeId: 'v4yLeNt-kCU',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'THU',
    airingTime: '21:00',
    section: 'latest',
    popularityRank: 7,
  },
  {
    id: 142329,
    titleEn: 'Cyberpunk: Edgerunners',
    titleJp: 'Cyberpunk: Edgerunners',
    synopsis:
      'In a neon-drenched Night City obsessed with cyberware, street kid David Martinez becomes an edgerunner mercenary racing against cyberpsychosis.',
    coverImage: makePosterSvg('Edgerunners', 'CYBERPUNK · ONA', '#2c2906', '#08090f', '#eab308'),
    bannerImage: makeBannerSvg('EDGERUNNERS', '#302b08', '#140c1f', '#eab308'),
    accentColor: '#eab308',
    score: 8.7,
    format: 'ONA',
    status: 'FINISHED',
    year: 2025,
    duration: 25,
    episodesTotal: 10,
    episodesSub: 10,
    episodesDub: 10,
    rating: 'R-17+',
    genres: ['Action', 'Psychological', 'Sci-Fi'],
    studio: 'Studio Trigger',
    trailerYoutubeId: 'JtqIas3bYhg',
    demoStreamUrl: OPEN_LICENSE_STREAMS[1].url,
    airingDay: 'WED',
    airingTime: '23:00',
    section: 'new',
    popularityRank: 8,
  },
  {
    id: 163134,
    titleEn: 'Kaiju No. 8',
    titleJp: 'Kaijuu 8-gou',
    synopsis:
      'Kafka Hibino cleans up kaiju remains until a parasitic monster grants him kaiju form—forcing him to fight alongside the Defense Force while hiding his true identity.',
    coverImage: makePosterSvg('Kaiju No. 8', 'MECHA · ACTION', '#0b2626', '#06080f', '#06b6d4'),
    bannerImage: makeBannerSvg('KAIJU NO. 8', '#0d2e2e', '#0a0f1d', '#06b6d4'),
    accentColor: '#06b6d4',
    score: 8.3,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 12,
    episodesSub: 12,
    episodesDub: 10,
    rating: 'PG-13',
    genres: ['Action', 'Sci-Fi'],
    studio: 'Production I.G',
    trailerYoutubeId: 'JwF7bhvnCxI',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'THU',
    airingTime: '18:30',
    section: 'new',
    popularityRank: 9,
  },
  {
    id: 151970,
    titleEn: 'Oshi no Ko',
    titleJp: 'Oshi no Ko',
    synopsis:
      'Behind the dazzling stage lights of Japan’s entertainment industry lies a dark mystery of ambition, identity, and revenge.',
    coverImage: makePosterSvg('Oshi no Ko', 'DRAMA · MYSTERY', '#2a0e36', '#08070f', '#f472b6'),
    bannerImage: makeBannerSvg('OSHI NO KO', '#2e0f3d', '#110b24', '#f472b6'),
    accentColor: '#f472b6',
    score: 8.6,
    format: 'TV',
    status: 'FINISHED',
    year: 2025,
    duration: 24,
    episodesTotal: 13,
    episodesSub: 13,
    episodesDub: 13,
    rating: 'PG-13',
    genres: ['Drama', 'Mystery', 'Psychological'],
    studio: 'Doga Kobo',
    trailerYoutubeId: 'zntY4A4Rj0k',
    demoStreamUrl: OPEN_LICENSE_STREAMS[2].url,
    airingDay: 'TUE',
    airingTime: '20:15',
    section: 'new',
    popularityRank: 10,
  },
  {
    id: 176496,
    titleEn: 'Sakamoto Days',
    titleJp: 'Sakamoto Days',
    synopsis:
      'Once the most feared hitman alive, Taro Sakamoto retired to run a quiet neighborhood convenience store—until his past sends assassins knocking.',
    coverImage: makePosterSvg('Sakamoto Days', 'ACTION · COMEDY', '#132a19', '#070a0d', '#7ccf00'),
    bannerImage: makeBannerSvg('SAKAMOTO DAYS', '#16331e', '#0a1219', '#7ccf00'),
    accentColor: '#7ccf00',
    score: 8.2,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 11,
    episodesSub: 11,
    episodesDub: 9,
    rating: 'PG-13',
    genres: ['Action', 'Comedy'],
    studio: 'TMS Entertainment',
    trailerYoutubeId: 'w_6_h9W4W6o',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'WED',
    airingTime: '17:00',
    section: 'new',
    popularityRank: 11,
  },
  {
    id: 178025,
    titleEn: 'Witch Hat Atelier',
    titleJp: 'Tongari Boushi no Atelier',
    synopsis:
      'Coco discovers magic is not an innate gift but a craft drawn with glyph ink, earning an apprenticeship in a hidden atelier of wonders and forbidden spells.',
    coverImage: makePosterSvg('Witch Hat', 'UPCOMING · 2026', '#161b3a', '#070912', '#818cf8'),
    bannerImage: makeBannerSvg('WITCH HAT', '#181e42', '#0b1024', '#818cf8'),
    accentColor: '#818cf8',
    score: 8.9,
    format: 'TV',
    status: 'NOT_YET_RELEASED',
    year: 2026,
    duration: 24,
    episodesTotal: 12,
    episodesSub: 0,
    episodesDub: 0,
    rating: 'PG-13',
    genres: ['Adventure', 'Fantasy'],
    studio: 'BUG FILMS',
    trailerYoutubeId: '7yD_2X1bF4U',
    demoStreamUrl: OPEN_LICENSE_STREAMS[2].url,
    airingDay: 'THU',
    airingTime: '19:45',
    section: 'upcoming',
    popularityRank: 12,
  },
  {
    id: 181444,
    titleEn: 'Steel Ball Run: Horizon Protocol',
    titleJp: 'Steel Ball Run',
    synopsis:
      'A high-stakes transcontinental race across untamed frontiers hides a supernatural conspiracy pursued by unlikely allies.',
    coverImage: makePosterSvg('Steel Ball Run', 'UPCOMING · ONA', '#2b200e', '#09080c', '#fbbf24'),
    bannerImage: makeBannerSvg('STEEL BALL RUN', '#30230f', '#12101a', '#fbbf24'),
    accentColor: '#fbbf24',
    score: 9.0,
    format: 'ONA',
    status: 'NOT_YET_RELEASED',
    year: 2026,
    duration: 25,
    episodesTotal: 24,
    episodesSub: 0,
    episodesDub: 0,
    rating: 'R-17+',
    genres: ['Action', 'Adventure', 'Mystery'],
    studio: 'David Production',
    demoStreamUrl: OPEN_LICENSE_STREAMS[1].url,
    airingDay: 'FRI',
    airingTime: '21:00',
    section: 'upcoming',
    popularityRank: 13,
  },
  {
    id: 182100,
    titleEn: 'Lazarus: Zero-Day',
    titleJp: 'Lazarus',
    synopsis:
      'In 2052, a miracle painkiller reveals a 30-day lethal countdown—forcing an international special-ops squad to hunt its vanished creator.',
    coverImage: makePosterSvg('Lazarus', 'SCI-FI · UPCOMING', '#0d2630', '#06080e', '#22d3ee'),
    bannerImage: makeBannerSvg('LAZARUS', '#0e2c38', '#0a0f1e', '#22d3ee'),
    accentColor: '#22d3ee',
    score: 8.4,
    format: 'TV',
    status: 'NOT_YET_RELEASED',
    year: 2026,
    duration: 24,
    episodesTotal: 13,
    episodesSub: 0,
    episodesDub: 0,
    rating: 'R-17+',
    genres: ['Action', 'Sci-Fi', 'Thriller'],
    studio: 'MAPPA',
    demoStreamUrl: OPEN_LICENSE_STREAMS[1].url,
    airingDay: 'SAT',
    airingTime: '22:30',
    section: 'upcoming',
    popularityRank: 14,
  },
  {
    id: 183222,
    titleEn: 'Gachiakuta',
    titleJp: 'Gachiakuta',
    synopsis:
      'Cast down into the Abyss—a colossal wasteland of discarded trash and monstrous Junk Beasts—Rudo unlocks the power to awaken souls trapped inside objects.',
    coverImage: makePosterSvg('Gachiakuta', 'SHONEN · UPCOMING', '#291018', '#07080d', '#f97316'),
    bannerImage: makeBannerSvg('GACHIAKUTA', '#2e111b', '#0d0c14', '#f97316'),
    accentColor: '#f97316',
    score: 8.5,
    format: 'TV',
    status: 'NOT_YET_RELEASED',
    year: 2026,
    duration: 24,
    episodesTotal: 24,
    episodesSub: 0,
    episodesDub: 0,
    rating: 'R-17+',
    genres: ['Action', 'Fantasy'],
    studio: 'Bones',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'SUN',
    airingTime: '18:00',
    section: 'upcoming',
    popularityRank: 15,
  },
  {
    id: 184310,
    titleEn: 'Black Clover: Spade Finale',
    titleJp: 'Black Clover',
    synopsis:
      'Asta and the Magic Knights rally across the Clover Kingdom for a decisive magical showdown against ancient devil gates.',
    coverImage: makePosterSvg('Black Clover', 'ACTION · UPCOMING', '#1a1a24', '#06070a', '#7ccf00'),
    bannerImage: makeBannerSvg('BLACK CLOVER', '#1f1f2d', '#090b12', '#7ccf00'),
    accentColor: '#7ccf00',
    score: 8.6,
    format: 'TV',
    status: 'NOT_YET_RELEASED',
    year: 2026,
    duration: 24,
    episodesTotal: 16,
    episodesSub: 0,
    episodesDub: 0,
    rating: 'PG-13',
    genres: ['Action', 'Fantasy'],
    studio: 'Pierrot',
    demoStreamUrl: OPEN_LICENSE_STREAMS[0].url,
    airingDay: 'TUE',
    airingTime: '18:45',
    section: 'upcoming',
    popularityRank: 16,
  },
  {
    id: 185402,
    titleEn: 'Apothecary Diaries: Inner Court',
    titleJp: 'Kusuriya no Hitorigoto',
    synopsis:
      'Sharp-witted herbalist Maomao decodes poisons, court intrigues, and imperial mysteries inside the palace walls.',
    coverImage: makePosterSvg('Apothecary', 'MYSTERY · NEW', '#102920', '#070a0d', '#34d399'),
    bannerImage: makeBannerSvg('APOTHECARY', '#123026', '#0b1218', '#34d399'),
    accentColor: '#34d399',
    score: 8.9,
    format: 'TV',
    status: 'RELEASING',
    year: 2026,
    duration: 24,
    episodesTotal: 24,
    episodesSub: 24,
    episodesDub: 22,
    rating: 'PG-13',
    genres: ['Drama', 'Mystery'],
    studio: 'OLM',
    demoStreamUrl: OPEN_LICENSE_STREAMS[2].url,
    airingDay: 'WED',
    airingTime: '19:15',
    section: 'new',
    popularityRank: 17,
  },
  {
    id: 186511,
    titleEn: 'Bocchi the Rock! Encore',
    titleJp: 'Bocchi the Rock!',
    synopsis:
      'Socially anxious guitarist Hitori Gotoh shreds her way through Shimokitazawa live-house gigs with Kessoku Band.',
    coverImage: makePosterSvg('Bocchi Rock', 'MUSIC · COMEDY', '#2e1026', '#08070d', '#ec4899'),
    bannerImage: makeBannerSvg('BOCCHI ROCK', '#36122c', '#120b1f', '#ec4899'),
    accentColor: '#ec4899',
    score: 8.8,
    format: 'MOVIE',
    status: 'NOT_YET_RELEASED',
    year: 2026,
    duration: 94,
    episodesTotal: 1,
    episodesSub: 0,
    episodesDub: 0,
    rating: 'PG-13',
    genres: ['Comedy', 'Music', 'Slice of Life'],
    studio: 'CloverWorks',
    demoStreamUrl: OPEN_LICENSE_STREAMS[2].url,
    airingDay: 'THU',
    airingTime: '20:00',
    section: 'upcoming',
    popularityRank: 18,
  },
];

export const COMMUNITY_POSTS: CommunityPost[] = [
  {
    id: 'post-1',
    tag: 'DISCUSSION',
    title: 'Which 2026 anime has the cleanest sakuga compositing so far?',
    author: 'n1ko84',
    rankStyle: 'circuit',
    rankLabel: 'ARCH-MOD',
    votes: 184,
    replies: 42,
    timeAgo: '2h ago',
  },
  {
    id: 'post-2',
    tag: 'THEORY',
    title: 'Serial Experiments Lain predicted modern neural nets back in 1998',
    author: 'WiredGhost',
    rankStyle: 'tidal',
    rankLabel: 'NET-OPS',
    votes: 139,
    replies: 31,
    timeAgo: '5h ago',
  },
  {
    id: 'post-3',
    tag: 'REVIEW',
    title: 'AV1 vs H.265 bitrates for self-hosted anime libraries in Proxmox',
    author: 'KuroFrame',
    rankStyle: 'ember',
    rankLabel: 'ENCODER',
    votes: 97,
    replies: 19,
    timeAgo: '8h ago',
  },
  {
    id: 'post-4',
    tag: 'NEWS',
    title: 'Spring simulcast schedule synced directly from AniList GraphQL',
    author: 'SakuraPulse',
    rankStyle: 'sakura',
    rankLabel: 'CURATOR',
    votes: 76,
    replies: 14,
    timeAgo: '1d ago',
  },
];

export const INITIAL_CHAT_MESSAGES: ChatMessage[] = [
  { id: 'c1', user: 'NyanKite', rankStyle: 'sakura', text: 'Frieren ep 28 soundtrack still hits different', time: '00:52' },
  { id: 'c2', user: 'n1ko84', rankStyle: 'circuit', text: 'just tuned the cyber-HUD CSS scanlines on KuroStream', time: '00:55' },
  { id: 'c3', user: 'KuroFrame', rankStyle: 'ember', text: 'try dragging any local .mp4 right into the watch player!', time: '00:58' },
  { id: 'c4', user: 'WiredGhost', rankStyle: 'tidal', text: 'press Cmd/Ctrl+S to open the quick command palette', time: '01:01' },
];

export function getDisplayTitle(item: AnimeEntry, lang: TitleLang): string {
  return lang === 'JP' ? item.titleJp || item.titleEn : item.titleEn || item.titleJp;
}

export function filterCatalog(
  items: AnimeEntry[],
  opts: {
    query?: string;
    subFilter?: SubFilter;
    format?: string;
    genre?: string;
    genres?: string[];
    minScore?: number;
    status?: string;
    year?: number;
    sort?: string;
  },
): AnimeEntry[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const sub = opts.subFilter ?? 'ALL';
  const fmt = (opts.format ?? 'ALL').toUpperCase();
  const singleGenre = opts.genre && opts.genre !== 'ALL' ? [opts.genre] : [];
  const requiredGenres = Array.from(
    new Set([...singleGenre, ...(opts.genres ?? [])].map((g) => g.trim()).filter((g) => g && g !== 'ALL')),
  );
  const minScore = typeof opts.minScore === 'number' && Number.isFinite(opts.minScore) ? opts.minScore : 0;
  const status = (opts.status ?? 'ALL').toUpperCase();
  const year = typeof opts.year === 'number' && Number.isFinite(opts.year) && opts.year > 0 ? opts.year : 0;

  const filtered = items.filter((item) => {
    if (sub === 'SUB' && item.episodesSub <= 0) return false;
    if (sub === 'DUB' && item.episodesDub <= 0) return false;
    if (fmt !== 'ALL' && item.format !== fmt) return false;
    if (status !== 'ALL' && item.status !== status) return false;
    if (year > 0 && item.year !== year) return false;
    if (minScore > 0 && item.score < minScore) return false;
    if (
      requiredGenres.length > 0 &&
      !requiredGenres.every((req) => item.genres.some((g) => g.toLowerCase() === req.toLowerCase()))
    ) {
      return false;
    }
    if (!q) return true;
    return (
      item.titleEn.toLowerCase().includes(q) ||
      item.titleJp.toLowerCase().includes(q) ||
      item.genres.some((g) => g.toLowerCase().includes(q)) ||
      item.studio.toLowerCase().includes(q)
    );
  });

  const sort = (opts.sort ?? '').toUpperCase();
  if (sort === 'SCORE') {
    return [...filtered].sort((a, b) => b.score - a.score || a.popularityRank - b.popularityRank);
  }
  if (sort === 'NEWEST') {
    return [...filtered].sort((a, b) => b.year - a.year || b.score - a.score);
  }
  if (sort === 'TITLE') {
    return [...filtered].sort((a, b) => a.titleEn.localeCompare(b.titleEn));
  }
  return filtered;
}

export function getTrendingByPeriod(items: AnimeEntry[], period: TrendingPeriod): AnimeEntry[] {
  const copy = [...items];
  if (period === 'DAY') {
    return copy.sort((a, b) => a.popularityRank - b.popularityRank).slice(0, 10);
  }
  if (period === 'WEEK') {
    return copy.sort((a, b) => b.score - a.score || a.popularityRank - b.popularityRank).slice(0, 10);
  }
  return copy
    .sort((a, b) => b.episodesSub - a.episodesSub || b.score - a.score)
    .slice(0, 10);
}

export function getScheduleForDay(items: AnimeEntry[], day: ScheduleDay): AnimeEntry[] {
  return items
    .filter((i) => i.airingDay === day)
    .sort((a, b) => a.airingTime.localeCompare(b.airingTime));
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
