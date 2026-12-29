/**
 * Premium AI Auctioneer Voice Studio — Profiles, Accents, Languages & Delivery Styles.
 *
 * ETHICS & LICENSING GUARANTEE:
 *  - Never creates unauthorized voice clones or impersonations of real celebrities/creators.
 *  - Creator/celebrity-inspired profiles are strictly labelled "Inspired Style" original voices.
 *  - Never invents fake provider voice IDs. Azure/Google entries use official documented Neural voices;
 *    ElevenLabs voices are fetched live from https://api.elevenlabs.io/v1/voices via /api/tts/voices.
 */

export type VoiceGender = "male" | "female";

export type VoiceCategory =
  | "creator_celebrity"
  | "cricket_commentary"
  | "sports_announcers"
  | "professional_presenters";

export type VoiceLicenseStatus =
  | "inspired_style_original"
  | "original_profile"
  | "requires_licensed_provider";

export type DeliveryStyle =
  | "professional"
  | "excited"
  | "dramatic"
  | "premium"
  | "aggressive"
  | "conversational";

export type AccentCode =
  | "en-IN"
  | "en-GB"
  | "en-US"
  | "en-AU"
  | "hi-IN"
  | "hinglish"
  | "ta-IN"
  | "te-IN"
  | "bn-IN";

export type AnnouncerMode =
  | "single_male"
  | "single_female"
  | "dual_alternating"
  | "primary_secondary";

export type EventRoutingSlot =
  | "player_intro"
  | "normal_bid"
  | "battle"
  | "final_call"
  | "sold"
  | "unsold"
  | "funny_reaction";

export interface VoiceProfile {
  id: string;
  name: string;
  category: VoiceCategory;
  licenseStatus: VoiceLicenseStatus;
  licenseLabel: string;
  gender: VoiceGender;
  accent: AccentCode;
  accentLabel: string;
  language: string;
  personality: string;
  description: string;
  defaultDelivery: DeliveryStyle;
  defaultSpeed: number; // 0.75..1.35
  defaultPitch: number; // 0.75..1.25
  sampleKind?: "standard" | "comedy" | "intro";
  azureVoice: string;
  googleVoice: string;
  browserHints: string[];
}

export const VOICE_CATEGORY_META: Record<
  VoiceCategory,
  { label: string; description: string }
> = {
  creator_celebrity: {
    label: "Creator & Celebrity Voices",
    description:
      "Original style-inspired comedy & high-energy host experiences (no unauthorized cloning or impersonation).",
  },
  cricket_commentary: {
    label: "Cricket Commentary",
    description: "Dedicated cricket broadcast voices across Indian English, British, Hindi & Hinglish styles.",
  },
  sports_announcers: {
    label: "Sports Announcers",
    description: "High-impact stadium and live auction floor announcers.",
  },
  professional_presenters: {
    label: "Professional Presenters",
    description: "Poised, polished broadcast hosts and anchors.",
  },
};

export const ACCENT_OPTIONS: Array<{ code: AccentCode; label: string; langTag: string }> = [
  { code: "en-IN", label: "Indian English", langTag: "en-IN" },
  { code: "en-GB", label: "British English", langTag: "en-GB" },
  { code: "en-US", label: "American English", langTag: "en-US" },
  { code: "en-AU", label: "Australian English", langTag: "en-AU" },
  { code: "hi-IN", label: "Hindi", langTag: "hi-IN" },
  { code: "hinglish", label: "Hinglish (en-IN)", langTag: "en-IN" },
  { code: "ta-IN", label: "Tamil (India)", langTag: "ta-IN" },
  { code: "te-IN", label: "Telugu (India)", langTag: "te-IN" },
  { code: "bn-IN", label: "Bengali (India)", langTag: "bn-IN" },
];

export const DELIVERY_STYLE_META: Record<
  DeliveryStyle,
  {
    label: string;
    description: string;
    rateMult: number;
    pitchDelta: number;
    stability: number;
    expressiveness: number;
  }
> = {
  professional: {
    label: "Professional",
    description: "Calm, clear, and authoritative broadcasting tone.",
    rateMult: 1.0,
    pitchDelta: -0.02,
    stability: 0.72,
    expressiveness: 0.35,
  },
  excited: {
    label: "Excited",
    description: "Energetic live sports commentary cadence.",
    rateMult: 1.1,
    pitchDelta: 0.05,
    stability: 0.42,
    expressiveness: 0.78,
  },
  dramatic: {
    label: "Dramatic",
    description: "Suspenseful, slower build-up for high stakes.",
    rateMult: 0.92,
    pitchDelta: -0.08,
    stability: 0.36,
    expressiveness: 0.85,
  },
  premium: {
    label: "Premium",
    description: "Polished, grand television presenter presence.",
    rateMult: 0.96,
    pitchDelta: -0.04,
    stability: 0.62,
    expressiveness: 0.56,
  },
  aggressive: {
    label: "Aggressive",
    description: "High-intensity, punchy auction-floor atmosphere.",
    rateMult: 1.14,
    pitchDelta: 0.06,
    stability: 0.32,
    expressiveness: 0.92,
  },
  conversational: {
    label: "Conversational",
    description: "Natural, warm, and friendly room narration.",
    rateMult: 1.03,
    pitchDelta: 0.01,
    stability: 0.58,
    expressiveness: 0.48,
  },
};

export const VOICE_PROFILES: VoiceProfile[] = [
  // === CREATOR & CELEBRITY-INSPIRED VOICES (Original, NOT actual likenesses!) ===
  {
    id: "creator-samay-inspired",
    name: "Samay-Inspired Comedy Host",
    category: "creator_celebrity",
    licenseStatus: "inspired_style_original",
    licenseLabel: "Inspired Style • Original Voice",
    gender: "male",
    accent: "hinglish",
    accentLabel: "Indian English / Hinglish",
    language: "English / Hinglish",
    personality: "Dry Humour & Witty Timing",
    description:
      "Conversational Indian comedy-host style with dry humour, playful sarcasm, and comedic pauses on surprising bids. Not an actual celebrity voice.",
    defaultDelivery: "conversational",
    defaultSpeed: 1.02,
    defaultPitch: 0.98,
    sampleKind: "comedy",
    azureVoice: "en-IN-PrabhatNeural",
    googleVoice: "en-IN-Wavenet-C",
    browserHints: ["Rishi", "Prabhat", "Microsoft Ravi", "Daniel"],
  },
  {
    id: "creator-carry-inspired",
    name: "Carry-Inspired Energetic Entertainer",
    category: "creator_celebrity",
    licenseStatus: "inspired_style_original",
    licenseLabel: "Inspired Style • Original Voice",
    gender: "male",
    accent: "hinglish",
    accentLabel: "Indian English / Hinglish",
    language: "English / Hinglish",
    personality: "High-Energy & Explosive",
    description:
      "Fast-paced, dramatic entertainer style with expressive emphasis, bold punchlines, and wild reactions to bidding wars. Not an actual celebrity voice.",
    defaultDelivery: "aggressive",
    defaultSpeed: 1.16,
    defaultPitch: 1.04,
    sampleKind: "standard",
    azureVoice: "en-IN-PrabhatNeural",
    googleVoice: "en-IN-Wavenet-B",
    browserHints: ["Rishi", "Alex", "Aaron", "Fred", "Daniel"],
  },

  // === CRICKET COMMENTARY COLLECTION (8 profiles) ===
  {
    id: "cricket-pro-indian",
    name: "Professional Indian Cricket Commentator",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "male",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English / Cricket",
    personality: "Classic & Insightful",
    description: "Experienced Indian broadcast voice with crisp cricketer and IPL franchise diction.",
    defaultDelivery: "professional",
    defaultSpeed: 1.02,
    defaultPitch: 0.96,
    sampleKind: "intro",
    azureVoice: "en-IN-PrabhatNeural",
    googleVoice: "en-IN-Wavenet-B",
    browserHints: ["Rishi", "Prabhat", "Microsoft Ravi", "Daniel"],
  },
  {
    id: "cricket-high-energy-stadium",
    name: "High-Energy Stadium Commentator",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "male",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English",
    personality: "Electric & Booming",
    description: "High-octane stadium commentary crafted for heated bidding wars and mega sales.",
    defaultDelivery: "excited",
    defaultSpeed: 1.12,
    defaultPitch: 1.02,
    sampleKind: "standard",
    azureVoice: "en-IN-PrabhatNeural",
    googleVoice: "en-IN-Wavenet-B",
    browserHints: ["Rishi", "Alex", "Aaron", "Microsoft Mark"],
  },
  {
    id: "cricket-classic-english",
    name: "Classic English Cricket Commentator",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "male",
    accent: "en-GB",
    accentLabel: "British English",
    language: "English",
    personality: "Timeless & Refined",
    description: "Traditional Test-match radio poise blended with sharp auction-room rhythm.",
    defaultDelivery: "premium",
    defaultSpeed: 0.95,
    defaultPitch: 0.92,
    sampleKind: "intro",
    azureVoice: "en-GB-RyanNeural",
    googleVoice: "en-GB-Neural2-B",
    browserHints: ["Daniel", "George", "Arthur", "Google UK English Male"],
  },
  {
    id: "cricket-deep-broadcaster",
    name: "Deep, Dramatic Sports Broadcaster",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "male",
    accent: "en-US",
    accentLabel: "American English",
    language: "English",
    personality: "Cinematic & Suspenseful",
    description: "Deep baritone sports broadcaster built for marquee reveals and final-call drama.",
    defaultDelivery: "dramatic",
    defaultSpeed: 0.91,
    defaultPitch: 0.85,
    sampleKind: "standard",
    azureVoice: "en-US-GuyNeural",
    googleVoice: "en-US-Neural2-D",
    browserHints: ["Alex", "Daniel", "Fred", "Microsoft David"],
  },
  {
    id: "cricket-excited-t20",
    name: "Excited T20 Commentator",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "female",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English / Cricket",
    personality: "Vibrant & Fast-Paced",
    description: "Snappy T20 franchise energy keeping rapid bidding sequences sharp and fun.",
    defaultDelivery: "excited",
    defaultSpeed: 1.1,
    defaultPitch: 1.04,
    sampleKind: "standard",
    azureVoice: "en-IN-NeerjaExpressiveNeural",
    googleVoice: "en-IN-Wavenet-A",
    browserHints: ["Veena", "Lekha", "Samantha", "Tessa"],
  },
  {
    id: "cricket-calm-analyst",
    name: "Calm Tactical Cricket Analyst",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "male",
    accent: "en-AU",
    accentLabel: "Australian English",
    language: "English",
    personality: "Analytical & Measured",
    description: "Composed tactical delivery highlighting purse discipline, roles, and unsold rounds.",
    defaultDelivery: "professional",
    defaultSpeed: 0.97,
    defaultPitch: 0.94,
    sampleKind: "intro",
    azureVoice: "en-AU-WilliamMultilingualNeural",
    googleVoice: "en-AU-Neural2-B",
    browserHints: ["Gordon", "Lee", "Daniel", "Microsoft David"],
  },
  {
    id: "cricket-hindi-commentator",
    name: "Hindi Cricket Commentator",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "male",
    accent: "hi-IN",
    accentLabel: "Hindi (India)",
    language: "Hindi",
    personality: "Passionate & Expressive",
    description: "Warm, expressive Hindi commentary profile tuned for Indian cricket enthusiasm.",
    defaultDelivery: "excited",
    defaultSpeed: 1.04,
    defaultPitch: 0.98,
    sampleKind: "standard",
    azureVoice: "hi-IN-MadhurNeural",
    googleVoice: "hi-IN-Neural2-B",
    browserHints: ["Lekha", "Rishi", "Prabhat", "Microsoft Ravi"],
  },
  {
    id: "cricket-hinglish-commentator",
    name: "Hinglish Cricket Commentator",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Broadcast Profile",
    gender: "female",
    accent: "hinglish",
    accentLabel: "Hinglish (en-IN)",
    language: "English / Hindi Mix",
    personality: "Relatable & Fun",
    description: "Lively modern Hinglish delivery blending English auction calls with cricket flair.",
    defaultDelivery: "conversational",
    defaultSpeed: 1.07,
    defaultPitch: 1.03,
    sampleKind: "comedy",
    azureVoice: "en-IN-NeerjaNeural",
    googleVoice: "en-IN-Wavenet-D",
    browserHints: ["Lekha", "Veena", "Samantha", "Karen"],
  },

  // === EXISTING 12 PROFILES PRESERVED ===
  {
    id: "male-grand-host",
    name: "The Grand Host",
    category: "sports_announcers",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "male",
    accent: "en-GB",
    accentLabel: "British English",
    language: "English",
    personality: "Authoritative & Iconic",
    description: "Deep, rich, authoritative voice suited for marquee live sports auctions.",
    defaultDelivery: "premium",
    defaultSpeed: 0.96,
    defaultPitch: 0.88,
    azureVoice: "en-GB-RyanNeural",
    googleVoice: "en-GB-Neural2-B",
    browserHints: ["Daniel", "George", "Arthur", "Google UK English Male", "Oliver"],
  },
  {
    id: "male-cricket-commentator",
    name: "The Cricket Commentator (M)",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "male",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English / Cricket",
    personality: "Energetic & Expressive",
    description: "Lively Indian English broadcaster comfortable with franchise & player names.",
    defaultDelivery: "excited",
    defaultSpeed: 1.08,
    defaultPitch: 1.0,
    azureVoice: "en-IN-PrabhatNeural",
    googleVoice: "en-IN-Wavenet-B",
    browserHints: ["Rishi", "Prabhat", "Microsoft Ravi", "Google UK English Male"],
  },
  {
    id: "male-british-presenter",
    name: "The British Presenter",
    category: "professional_presenters",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "male",
    accent: "en-GB",
    accentLabel: "British English",
    language: "English",
    personality: "Polished & Sophisticated",
    description: "Crisp BBC-style broadcast diction with poised auction pacing.",
    defaultDelivery: "professional",
    defaultSpeed: 1.0,
    defaultPitch: 0.94,
    azureVoice: "en-GB-AlfieNeural",
    googleVoice: "en-GB-Neural2-D",
    browserHints: ["Daniel", "Oliver", "Arthur", "Google UK English Male"],
  },
  {
    id: "male-stadium-announcer",
    name: "The Stadium Announcer (M)",
    category: "sports_announcers",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "male",
    accent: "en-US",
    accentLabel: "American English",
    language: "English",
    personality: "Powerful & High-Impact",
    description: "Big-stage booming announcer built for bidding wars and blockbuster sales.",
    defaultDelivery: "aggressive",
    defaultSpeed: 1.08,
    defaultPitch: 0.9,
    azureVoice: "en-US-GuyNeural",
    googleVoice: "en-US-Neural2-D",
    browserHints: ["Alex", "Aaron", "Microsoft Mark", "Fred", "Daniel"],
  },
  {
    id: "male-calm-professional",
    name: "The Calm Professional",
    category: "professional_presenters",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "male",
    accent: "en-AU",
    accentLabel: "Australian English",
    language: "English",
    personality: "Smooth & Composed",
    description: "Steady, mature delivery ideal for long mega-auction sessions.",
    defaultDelivery: "professional",
    defaultSpeed: 0.98,
    defaultPitch: 0.93,
    azureVoice: "en-AU-WilliamMultilingualNeural",
    googleVoice: "en-AU-Neural2-B",
    browserHints: ["Gordon", "Lee", "Daniel", "Microsoft David"],
  },
  {
    id: "male-young-presenter",
    name: "The Young Presenter",
    category: "professional_presenters",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "male",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English / Hinglish",
    personality: "Modern & Lively",
    description: "Upbeat, conversational host keeping the room energized between bids.",
    defaultDelivery: "conversational",
    defaultSpeed: 1.1,
    defaultPitch: 1.05,
    azureVoice: "en-IN-PrabhatNeural",
    googleVoice: "en-IN-Wavenet-C",
    browserHints: ["Rishi", "Aaron", "Alex", "Google US English"],
  },
  {
    id: "female-grand-presenter",
    name: "The Grand Presenter",
    category: "professional_presenters",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "female",
    accent: "en-GB",
    accentLabel: "British English",
    language: "English",
    personality: "Confident & Elegant",
    description: "Commanding television-grade presence with clear, expressive articulation.",
    defaultDelivery: "premium",
    defaultSpeed: 0.97,
    defaultPitch: 1.0,
    azureVoice: "en-GB-SoniaNeural",
    googleVoice: "en-GB-Neural2-A",
    browserHints: ["Kate", "Serena", "Martha", "Google UK English Female", "Moira"],
  },
  {
    id: "female-cricket-commentator",
    name: "The Cricket Commentator (F)",
    category: "cricket_commentary",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "female",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English / Cricket",
    personality: "Energetic & Sharp",
    description: "Vibrant Indian English commentator who nails cricketer and franchise names.",
    defaultDelivery: "excited",
    defaultSpeed: 1.06,
    defaultPitch: 1.04,
    azureVoice: "en-IN-NeerjaNeural",
    googleVoice: "en-IN-Wavenet-A",
    browserHints: ["Veena", "Lekha", "Neerja", "Microsoft Heera", "Tessa"],
  },
  {
    id: "female-sports-anchor",
    name: "The Sports Anchor",
    category: "sports_announcers",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "female",
    accent: "en-US",
    accentLabel: "American English",
    language: "English",
    personality: "Clear & International",
    description: "Polished global sports-desk anchor ideal for clean rapid updates.",
    defaultDelivery: "professional",
    defaultSpeed: 1.02,
    defaultPitch: 1.02,
    azureVoice: "en-US-AriaNeural",
    googleVoice: "en-US-Neural2-F",
    browserHints: ["Samantha", "Victoria", "Allison", "Google US English"],
  },
  {
    id: "female-stadium-announcer",
    name: "The Stadium Announcer (F)",
    category: "sports_announcers",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "female",
    accent: "en-AU",
    accentLabel: "Australian English",
    language: "English",
    personality: "Bold & Expressive",
    description: "Dynamic, high-energy announcer crafted for thrilling bidding battles.",
    defaultDelivery: "dramatic",
    defaultSpeed: 1.05,
    defaultPitch: 1.03,
    azureVoice: "en-AU-NatashaNeural",
    googleVoice: "en-AU-Neural2-A",
    browserHints: ["Karen", "Tessa", "Samantha", "Google UK English Female"],
  },
  {
    id: "female-elegant-host",
    name: "The Elegant Host",
    category: "professional_presenters",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "female",
    accent: "en-GB",
    accentLabel: "British English",
    language: "English",
    personality: "Warm & Mature",
    description: "Sophisticated, warm voice bringing luxury studio poise to every lot.",
    defaultDelivery: "premium",
    defaultSpeed: 0.95,
    defaultPitch: 0.97,
    azureVoice: "en-GB-LibbyNeural",
    googleVoice: "en-GB-Neural2-C",
    browserHints: ["Serena", "Kate", "Fiona", "Google UK English Female"],
  },
  {
    id: "female-youthful-presenter",
    name: "The Youthful Presenter",
    category: "professional_presenters",
    licenseStatus: "original_profile",
    licenseLabel: "Original Profile",
    gender: "female",
    accent: "en-IN",
    accentLabel: "Indian English",
    language: "English / Hinglish",
    personality: "Friendly & Upbeat",
    description: "Bright, welcoming presenter perfect for casual friends-league auctions.",
    defaultDelivery: "conversational",
    defaultSpeed: 1.08,
    defaultPitch: 1.08,
    azureVoice: "en-IN-NeerjaExpressiveNeural",
    googleVoice: "en-IN-Wavenet-D",
    browserHints: ["Veena", "Samantha", "Tessa", "Karen"],
  },
];

export const VOICE_PREVIEW_SCRIPT =
  "WHAT A BIDDING WAR! Mumbai raises the paddle again! Going once... Going twice... SOLD!";

export const VOICE_COMEDY_SAMPLE =
  "Ten crore? Bhai, purse hai ya unlimited buffet? Wait a second... Mumbai just raised again! What a plot twist!";

export const VOICE_INTRO_SAMPLE =
  "Ladies and gentlemen, stepping onto the auction floor — Virat Kohli. Right-hand top-order batter from India. Base price, two crore rupees.";

export function getVoiceProfileById(id: string): VoiceProfile {
  return VOICE_PROFILES.find((p) => p.id === id) || VOICE_PROFILES[0];
}

export type AuctionDeliveryEvent =
  | "player_intro"
  | "normal_bid"
  | "rapid_bid"
  | "battle"
  | "high_value"
  | "final_call"
  | "going_once"
  | "going_twice"
  | "sold"
  | "unsold"
  | "legendary_intro"
  | "auction_complete";

export function getDeliveryForEvent(event: AuctionDeliveryEvent): DeliveryStyle {
  switch (event) {
    case "player_intro":
    case "unsold":
      return "professional";
    case "normal_bid":
      return "conversational";
    case "rapid_bid":
    case "battle":
    case "going_twice":
      return "excited";
    case "high_value":
      return "aggressive";
    case "final_call":
    case "going_once":
      return "dramatic";
    case "legendary_intro":
      return "premium";
    case "sold":
    case "auction_complete":
      return "excited";
  }
}
