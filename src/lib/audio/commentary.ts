import { CRORE, LAKH } from "../format";

/**
 * Context-Aware Dynamic IPL Auction Commentary Engine.
 * Contains 45+ unique phrases across every auction lifecycle event,
 * natural spoken INR formatting, dynamic franchise/player interpolation,
 * frequency filtering, non-repeating history, cooldowns, and event-ID deduplication.
 */

export type CommentaryEventType =
  | "auction_start"
  | "player_intro"
  | "legendary_intro"
  | "opening_bid"
  | "team_bid"
  | "bidding_battle"
  | "large_jump"
  | "high_value"
  | "legendary_interest"
  | "going_once"
  | "going_twice"
  | "final_call"
  | "final_call_bid"
  | "sold"
  | "unsold"
  | "auction_paused"
  | "auction_resumed"
  | "auction_complete";

export type CommentaryFrequency = "all_bids" | "important_only";

export const AUCTION_START_LINES = [
  "Ladies and gentlemen, welcome to Auction Arena! Let the bidding begin!",
  "The gavel is ready and the franchises are locked in. Welcome to the live auction!",
];

export const LEGENDARY_INTRO_LINES = [
  "Ladies and gentlemen, it's time for a special one! All eyes are on {player}!",
  "A legendary name enters the auction! Introducing {player}!",
  "The room goes electric! All eyes are on {player}, starting at {price}!",
];

export const OPENING_LINES = [
  "And the bidding begins! {team} opens at {price}!",
  "{team} gets us underway for {player} at {price}!",
  "First paddle up! {team} starts the action at {price}.",
  "We have an opening bid from {team} — {price} on the board!",
];

export const TEAM_BID_LINES = [
  "{team} comes right back!",
  "{team} is going for it!",
  "{team} won't let go!",
  "{team} is still in the race!",
  "{team} wants this player badly!",
  "{team} joins the bidding!",
  "{team} raises the paddle!",
  "{team} isn't backing down!",
  "{team} enters the bidding war!",
  "{team} makes another move!",
  "A bold move from {team}!",
  "A serious statement from {team}!",
  "{team} steps up to {price}!",
  "Can anyone stop {team}?",
];

export const BATTLE_LINES = [
  "What a bidding battle!",
  "The competition is heating up!",
  "Nobody wants to give up this player!",
  "Another massive bid!",
  "The stakes are getting higher!",
  "This auction is getting intense!",
  "The bidding war continues!",
  "The pressure is building!",
  "Can anyone stop this team?",
  "The battle is far from over!",
];

export const LARGE_JUMP_LINES = [
  "Another massive bid! {team} jumps to {price}!",
  "A massive jump in the bidding by {team}!",
  "{team} sends a message — straight up to {price}!",
];

export const HIGH_VALUE_LINES = [
  "The price is climbing rapidly! {team} leads at {price}!",
  "Huge money on the table — {team} at {price}!",
  "Blockbuster bidding! {team} takes it to {price}!",
];

export const LEGENDARY_LINES = [
  "A superstar is attracting serious interest! {team} bids {price}!",
  "Legendary talent on stage and {team} wants him!",
];

export const GOING_ONCE_LINES = [
  "Going once at {price}!",
  "Final call! Going once to {team} at {price}!",
];

export const GOING_TWICE_LINES = [
  "Going twice!",
  "Last chance to raise the paddle! Going twice at {price}!",
];

export const FINAL_CALL_LINES = [
  "Going once! The final call is on!",
  "Final call! Last chance to raise the paddle!",
  "Tick tock — final call begins right now!",
];

export const FINAL_CALL_BID_LINES = [
  "Not so fast! {team} is back in the battle!",
  "Late drama! {team} jumps in during final call at {price}!",
  "Just in time! {team} keeps this bidding war alive!",
];

export const SOLD_LINES = [
  "And SOLD! What a purchase by {teamName}! {player} joins {teamName} for {price}!",
  "SOLD! {player} joins {teamName} for {price}!",
  "And SOLD! {teamName} get their man for {price}! That's a massive signing!",
  "SOLD! What a signing for {teamName} at {price}!",
];

export const UNSOLD_LINES = [
  "{player} goes unsold! We'll see whether {player} returns in the next round.",
  "No takers for this player! {player} goes unsold.",
  "And {player} remains unsold. We'll see whether he returns in the next round.",
];

export const PAUSE_LINES = [
  "The auction is paused. Bidding is frozen until the auctioneer resumes.",
];

export const RESUME_LINES = [
  "We are back live! The auction resumes right where we left off.",
];

export const COMPLETE_LINES = [
  "That's a wrap! The auction is complete. Check out the final squad rankings!",
];

export const COMEDY_REACTION_LINES = [
  "Wait a second — {team} just spent {price}! Purse hai ya unlimited buffet?",
  "Plot twist alert! {team} raises the paddle again to {price}. Bold strategy, let's see if it pays off!",
  "{price}?! Even the spreadsheet just blinked! {team} isn't playing around!",
  "Oh, classic auction drama! {team} enters like they own the stage at {price}!",
];

export const HIGH_ENERGY_REACTION_LINES = [
  "BOOM! {team} slams the paddle down at {price}! Absolute madness in the hall!",
  "UNBELIEVABLE! {team} turns up the heat straight to {price}!",
  "The roof is about to blow off! {team} takes command at {price}!",
];

export const ALL_COMMENTARY_COUNT =
  AUCTION_START_LINES.length +
  LEGENDARY_INTRO_LINES.length +
  OPENING_LINES.length +
  TEAM_BID_LINES.length +
  BATTLE_LINES.length +
  LARGE_JUMP_LINES.length +
  HIGH_VALUE_LINES.length +
  LEGENDARY_LINES.length +
  GOING_ONCE_LINES.length +
  GOING_TWICE_LINES.length +
  FINAL_CALL_LINES.length +
  FINAL_CALL_BID_LINES.length +
  SOLD_LINES.length +
  UNSOLD_LINES.length +
  PAUSE_LINES.length +
  RESUME_LINES.length +
  COMPLETE_LINES.length +
  COMEDY_REACTION_LINES.length +
  HIGH_ENERGY_REACTION_LINES.length;

/**
 * Formats integer rupees into clear, natural speech for TTS engines.
 * Avoids awkward pronunciations like "R s dot 19 point 75 C r".
 */
export function formatSpokenINR(rupees: number): string {
  const safe = Math.max(0, Math.round(rupees));
  if (safe === 0) return "zero rupees";
  const crores = Math.floor(safe / CRORE);
  const remAfterCr = safe % CRORE;
  const lakhs = Math.round(remAfterCr / LAKH);

  if (crores > 0 && lakhs > 0) {
    return `${crores} crore ${lakhs} lakh`;
  }
  if (crores > 0) {
    return `${crores} crore`;
  }
  if (lakhs > 0) {
    return `${lakhs} lakh`;
  }
  return `${safe} rupees`;
}

function interpolate(
  template: string,
  vars: { team?: string; teamName?: string; player?: string; price?: string }
): string {
  return template
    .replaceAll("{team}", vars.team || "the franchise")
    .replaceAll("{teamName}", vars.teamName || vars.team || "the franchise")
    .replaceAll("{player}", vars.player || "this player")
    .replaceAll("{price}", vars.price || "");
}

export class CommentaryDirector {
  private recent: string[] = [];
  private playedEventIds = new Set<string>();
  private lastSpokenAt = 0;

  private pick(pool: string[]): string {
    const fresh = pool.filter((l) => !this.recent.includes(l));
    const source = fresh.length > 0 ? fresh : pool;
    const chosen = source[Math.floor(Math.random() * source.length)];
    this.recent.push(chosen);
    if (this.recent.length > 10) this.recent.shift();
    return chosen;
  }

  shouldAnnounceBid(
    frequency: CommentaryFrequency,
    info: { isOpening: boolean; isBattle: boolean; isLargeJump: boolean; isHighValue: boolean; wasFinalCall: boolean }
  ): boolean {
    if (frequency === "all_bids") return true;
    return info.isOpening || info.isBattle || info.isLargeJump || info.isHighValue || info.wasFinalCall;
  }

  canPlayEvent(eventId: string, cooldownMs = 1100, bypassCooldown = false): boolean {
    if (this.playedEventIds.has(eventId)) return false;
    const now = Date.now();
    if (!bypassCooldown && now - this.lastSpokenAt < cooldownMs) {
      return false;
    }
    this.playedEventIds.add(eventId);
    if (this.playedEventIds.size > 500) {
      const first = this.playedEventIds.values().next().value;
      if (first) this.playedEventIds.delete(first);
    }
    this.lastSpokenAt = now;
    return true;
  }

  resetHistory() {
    this.playedEventIds.clear();
    this.recent = [];
    this.lastSpokenAt = 0;
  }

  generateStyledReaction(params: {
    team?: string;
    price?: string;
    comedyIntensity: number;
    sarcasmLevel: number;
    stadiumEnergy: number;
  }): string | null {
    const score = params.comedyIntensity * 0.6 + params.sarcasmLevel * 0.4;
    if (score >= 0.6 && Math.random() < Math.min(0.8, score)) {
      return interpolate(this.pick(COMEDY_REACTION_LINES), params);
    }
    if (params.stadiumEnergy >= 0.78 && Math.random() < params.stadiumEnergy * 0.5) {
      return interpolate(this.pick(HIGH_ENERGY_REACTION_LINES), params);
    }
    return null;
  }

  generateLine(
    type: CommentaryEventType,
    vars: { team?: string; teamName?: string; player?: string; price?: string }
  ): string {
    switch (type) {
      case "auction_start":
        return interpolate(this.pick(AUCTION_START_LINES), vars);
      case "player_intro":
        return `Up next: ${vars.player || "Next player"}, base price ${vars.price || "announced"}.`;
      case "legendary_intro":
        return interpolate(this.pick(LEGENDARY_INTRO_LINES), vars);
      case "opening_bid":
        return interpolate(this.pick(OPENING_LINES), vars);
      case "team_bid":
        return interpolate(this.pick(TEAM_BID_LINES), vars);
      case "bidding_battle":
        return interpolate(`${this.pick(TEAM_BID_LINES)} ${this.pick(BATTLE_LINES)}`, vars);
      case "large_jump":
        return interpolate(this.pick(LARGE_JUMP_LINES), vars);
      case "high_value":
        return interpolate(this.pick(HIGH_VALUE_LINES), vars);
      case "legendary_interest":
        return interpolate(this.pick(LEGENDARY_LINES), vars);
      case "going_once":
        return interpolate(this.pick(GOING_ONCE_LINES), vars);
      case "going_twice":
        return interpolate(this.pick(GOING_TWICE_LINES), vars);
      case "final_call":
        return interpolate(this.pick(FINAL_CALL_LINES), vars);
      case "final_call_bid":
        return interpolate(this.pick(FINAL_CALL_BID_LINES), vars);
      case "sold":
        return interpolate(this.pick(SOLD_LINES), vars);
      case "unsold":
        return interpolate(this.pick(UNSOLD_LINES), vars);
      case "auction_paused":
        return PAUSE_LINES[0];
      case "auction_resumed":
        return RESUME_LINES[0];
      case "auction_complete":
        return COMPLETE_LINES[0];
    }
  }
}

export const commentaryDirector = new CommentaryDirector();
