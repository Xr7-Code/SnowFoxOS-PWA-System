// Stimmungen, handverlesene Mixes und öffentliche Radio-Streams.
// Alle Angaben sind reine Metadaten – die Wiedergabe erfolgt über den
// offiziellen YouTube-Player bzw. den jeweiligen Radio-Stream.

export const MOODS = [
  { id: "fokus",      name: "Fokus",      icon: "focus",    desc: "Lofi & Ambient für tiefe Arbeit", query: "lofi study beats" },
  { id: "chill",      name: "Chill",      icon: "moon",     desc: "Ruhige Gitarren und weiche Beats", query: "chill acoustic playlist" },
  { id: "jazz",       name: "Jazz",       icon: "coffee",   desc: "Café, Lounge und späte Stunden", query: "jazz cafe playlist" },
  { id: "klassik",    name: "Klassik",    icon: "music",    desc: "Klavier und Kammermusik", query: "classical piano" },
  { id: "synthwave",  name: "Synthwave",  icon: "disc",     desc: "Neon, Nacht und Retrowave", query: "synthwave mix" },
  { id: "electronic", name: "Electronic", icon: "zap",      desc: "Deep House und lange Sets", query: "deep house mix" },
  { id: "rock",       name: "Rock",       icon: "flame",    desc: "Klassiker und Gitarrenwände", query: "classic rock playlist" },
  { id: "hiphop",     name: "Hip-Hop",    icon: "headphones", desc: "90s und Old School", query: "90s hip hop mix" },
  { id: "natur",      name: "Natur",      icon: "cloud-rain", desc: "Regen, Gewitter, weiße Geräusche", query: "rain sounds" },
  { id: "film",       name: "Film",       icon: "film",     desc: "Orchestral und Soundtracks", query: "epic orchestral music" },
  { id: "deutschrap", name: "Deutschrap", icon: "mic",      desc: "Mixtapes und Throwbacks", query: "deutschrap mix" },
  { id: "afro",       name: "Afro",       icon: "globe",    desc: "Afrobeat und Afro House", query: "afrobeat mix" }
];

export const MIXES = [
  { videoId: "kAw9xGI8vgk", title: "Tiefer Fokus", subtitle: "3 Stunden Lofi", mood: "Fokus", duration: 11017, artist: "Lumosound" },
  { videoId: "suxP321fM5s", title: "Nachtarbeit", subtitle: "Lofi für ruhige Stunden", mood: "Fokus", duration: 3660, artist: "Lo-fi Beats" },
  { videoId: "4GnVDPD01as", title: "Ambient Fokus", subtitle: "4 Stunden Konzentration", mood: "Fokus", duration: 13440, artist: "Quiet Quest" },
  { videoId: "kO1gvHp52l0", title: "Weite Gitarren", subtitle: "3 Stunden entspannte Gitarre", mood: "Chill", duration: 10740, artist: "Nature Sounds" },
  { videoId: "ZZNY7JyuVcg", title: "Akustik am Abend", subtitle: "Indie Folk, 34 Minuten", mood: "Chill", duration: 2040, artist: "Sing Dance" },
  { videoId: "gYvpcFlKCg8", title: "Café Jazz", subtitle: "2 Stunden Jazz & Kaffee", mood: "Jazz", duration: 7260, artist: "Rainy Jazz Club" },
  { videoId: "9XcBfUr_gCE", title: "Jazz Standards", subtitle: "Solo-Klavier, 70 Minuten", mood: "Jazz", duration: 4200, artist: "Daeyoun Kim" },
  { videoId: "MYPVQccHhAQ", title: "Klavier & Kaffee", subtitle: "3,5 Stunden Jazz", mood: "Jazz", duration: 12900, artist: "Relaxing Jazz Piano" },
  { videoId: "T3oJInoXTOQ", title: "Klavier zum Lesen", subtitle: "2 Stunden ruhiges Klavier", mood: "Klassik", duration: 7200, artist: "Classical Piano" },
  { videoId: "OxvYexFZY6w", title: "Mondschein", subtitle: "Beethoven, 16 Minuten", mood: "Klassik", duration: 960, artist: "Ludwig van Beethoven" },
  { videoId: "vhpR-VkrDH4", title: "Neon Highway", subtitle: "Retrowave, 1 Stunde", mood: "Synthwave", duration: 3600, artist: "SrB stereo FM" },
  { videoId: "LgBnZvB5iO8", title: "Nachtfahrt", subtitle: "Synthwave, 1 Stunde", mood: "Synthwave", duration: 3600, artist: "SrB stereo FM" },
  { videoId: "8VE7UDF2mMU", title: "Deep House", subtitle: "Chillige Vocals, 1 Stunde", mood: "Electronic", duration: 3720, artist: "RogueDarkMind" },
  { videoId: "Y4SW4u_KSo0", title: "Progressive Set", subtitle: "2 Stunden Deep House", mood: "Electronic", duration: 7260, artist: "Johnny M" },
  { videoId: "mQb9W6QIIZE", title: "Classic Rock", subtitle: "80er Gitarren, 2 Stunden", mood: "Rock", duration: 7260, artist: "QuantumBeats" },
  { videoId: "cRC6wMNXxGE", title: "Jukebox", subtitle: "Classic Rock, 88 Minuten", mood: "Rock", duration: 5280, artist: "Digital Jukebox" },
  { videoId: "RaCs4JMQY3M", title: "90s Hip-Hop", subtitle: "Continuous Mix, 57 Minuten", mood: "Hip-Hop", duration: 3420, artist: "Jaguar Skills" },
  { videoId: "IPyWElKZJ0g", title: "Old School R&B", subtitle: "90er Soul, 2 Stunden", mood: "R&B", duration: 7560, artist: "RnB Classics" },
  { videoId: "S0HRM6Bg5R8", title: "Indie Folk", subtitle: "Cozy Playlist, 42 Minuten", mood: "Indie", duration: 2520, artist: "Twinsight Music" },
  { videoId: "13EL6Mgeocc", title: "Regen", subtitle: "3 Stunden Regen", mood: "Natur", duration: 12000, artist: "White Noise Masters" },
  { videoId: "xBakrn-PY7I", title: "Regen am Fenster", subtitle: "2 Stunden", mood: "Natur", duration: 7200, artist: "Pure Relaxing Vibes" },
  { videoId: "DeXoACwOT1o", title: "Epische Filmmusik", subtitle: "2 Stunden Orchestral", mood: "Film", duration: 7020, artist: "Pandora Journey" },
  { videoId: "IqiTJK_uzUY", title: "Hans Zimmer", subtitle: "Soundtrack Compilation", mood: "Film", duration: 3480, artist: "eonavs" },
  { videoId: "L43LoTtkyXI", title: "Deutschrap Mixtape", subtitle: "Best of 2022", mood: "Deutschrap", duration: 9660, artist: "Dj StarSunglasses" },
  { videoId: "bWZocyszivk", title: "Afro House", subtitle: "1 Stunde Sommer", mood: "Afro", duration: 3660, artist: "OSOCITYNATION" }
];

export const RADIO = [
  { id: "groovesalad", name: "Groove Salad", category: "Chill", desc: "Downtempo, Ambient, Groove", url: "https://ice1.somafm.com/groovesalad-128-mp3", homepage: "https://somafm.com/groovesalad/" },
  { id: "dronezone", name: "Drone Zone", category: "Ambient", desc: "Tiefenentspannung und Drone", url: "https://ice1.somafm.com/dronezone-128-mp3", homepage: "https://somafm.com/dronezone/" },
  { id: "lush", name: "Lush", category: "Chill", desc: "Vocal Chill und sanfte Beats", url: "https://ice1.somafm.com/lush-128-mp3", homepage: "https://somafm.com/lush/" },
  { id: "beatblender", name: "Beat Blender", category: "Electronic", desc: "Deep House und Late-Night-Grooves", url: "https://ice1.somafm.com/beatblender-128-mp3", homepage: "https://somafm.com/beatblender/" },
  { id: "secretagent", name: "Secret Agent", category: "Jazz", desc: "Lounge, Spy Jazz, Cinematic", url: "https://ice1.somafm.com/secretagent-128-mp3", homepage: "https://somafm.com/secretagent/" },
  { id: "indiepop", name: "Indie Pop Rocks", category: "Indie", desc: "Indie Pop und Gitarren", url: "https://ice1.somafm.com/indiepop-128-mp3", homepage: "https://somafm.com/indiepop/" },
  { id: "fluid", name: "Fluid", category: "Hip-Hop", desc: "Instrumental Hip-Hop", url: "https://ice1.somafm.com/fluid-128-mp3", homepage: "https://somafm.com/fluid/" },
  { id: "deepspaceone", name: "Deep Space One", category: "Ambient", desc: "Space Ambient", url: "https://ice1.somafm.com/deepspaceone-128-mp3", homepage: "https://somafm.com/deepspaceone/" },
  { id: "sonicuniverse", name: "Sonic Universe", category: "Jazz", desc: "Avantgarde und moderner Jazz", url: "https://ice1.somafm.com/sonicuniverse-128-mp3", homepage: "https://somafm.com/sonicuniverse/" },
  { id: "metal", name: "Metal Detector", category: "Rock", desc: "Metal und harte Gitarren", url: "https://ice1.somafm.com/metal-128-mp3", homepage: "https://somafm.com/metal/" },
  { id: "bootliquor", name: "Boot Liquor", category: "Rock", desc: "Americana, Country, Roots", url: "https://ice1.somafm.com/bootliquor-128-mp3", homepage: "https://somafm.com/bootliquor/" },
  { id: "seventies", name: "Seventies", category: "Rock", desc: "Die 70er, ohne Umwege", url: "https://ice1.somafm.com/seventies-128-mp3", homepage: "https://somafm.com/seventies/" },
  { id: "suburbsofgoa", name: "Suburbs of Goa", category: "World", desc: "World, Desi, Electronica", url: "https://ice1.somafm.com/suburbsofgoa-128-mp3", homepage: "https://somafm.com/suburbsofgoa/" },
  { id: "illstreet", name: "Illinois Street Lounge", category: "Jazz", desc: "Lounge und Easy Listening", url: "https://ice1.somafm.com/illstreet-128-mp3", homepage: "https://somafm.com/illstreet/" },
  { id: "folkfwd", name: "Folk Forward", category: "Indie", desc: "Folk und Singer-Songwriter", url: "https://ice1.somafm.com/folkfwd-128-mp3", homepage: "https://somafm.com/folkfwd/" },
  { id: "fip", name: "FIP", category: "World", desc: "Eclectic von Jazz bis Chanson", url: "https://icecast.radiofrance.fr/fip-midfi.mp3", homepage: "https://www.radiofrance.fr/fip" },
  { id: "fipjazz", name: "FIP Jazz", category: "Jazz", desc: "Jazz ohne Grenzen", url: "https://icecast.radiofrance.fr/fipjazz-midfi.mp3", homepage: "https://www.radiofrance.fr/fip/radio-jazz" },
  { id: "fiprock", name: "FIP Rock", category: "Rock", desc: "Rock und Alternative", url: "https://icecast.radiofrance.fr/fiprock-midfi.mp3", homepage: "https://www.radiofrance.fr/fip/radio-rock" },
  { id: "fipgroove", name: "FIP Groove", category: "Electronic", desc: "Soul, Funk, Groove", url: "https://icecast.radiofrance.fr/fipgroove-midfi.mp3", homepage: "https://www.radiofrance.fr/fip/radio-groove" },
  { id: "fipreggae", name: "FIP Reggae", category: "World", desc: "Reggae und Dub", url: "https://icecast.radiofrance.fr/fipreggae-midfi.mp3", homepage: "https://www.radiofrance.fr/fip/radio-reggae" },
  { id: "rp-main", name: "Radio Paradise", category: "Rock", desc: "Handkuratierter Eclectic Rock", url: "https://stream.radioparadise.com/mp3-192", homepage: "https://radioparadise.com/" },
  { id: "rp-mellow", name: "RP Mellow", category: "Chill", desc: "Ruhige Seite von Radio Paradise", url: "https://stream.radioparadise.com/mellow-192", homepage: "https://radioparadise.com/" },
  { id: "rp-rock", name: "RP Rock", category: "Rock", desc: "Rock ohne Algorithmus", url: "https://stream.radioparadise.com/rock-192", homepage: "https://radioparadise.com/" },
  { id: "rp-global", name: "RP Global", category: "World", desc: "Weltmusik und Global Beats", url: "https://stream.radioparadise.com/global-192", homepage: "https://radioparadise.com/" }
];
