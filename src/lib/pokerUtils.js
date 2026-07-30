const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ suit, rank });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function cardStr(c) { return c ? `${c.rank}${c.suit}` : '?'; }
export function cardColor(c) { return c?.suit === '♥' || c?.suit === '♦' ? 'red' : 'black'; }

export function evaluateHand(playerHand, communityCards) {
  const allCards = [...playerHand, ...communityCards];
  const score = allCards.reduce((s, c) => s + RANKS.indexOf(c.rank), 0);
  const suitCounts = {};
  let flush = false;
  for (const c of allCards) {
    suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
    if (suitCounts[c.suit] >= 5) flush = true;
  }
  const rankCounts = {};
  let pairs = 0, trips = 0, quads = 0;
  for (const c of allCards) {
    rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
  }
  for (const count of Object.values(rankCounts)) {
    if (count === 2) pairs++;
    if (count === 3) trips++;
    if (count === 4) quads++;
  }
  return { score, flush, pairs, trips, quads };
}

export function compareHands(hand1, hand2, community) {
  const h1 = evaluateHand(hand1, community);
  const h2 = evaluateHand(hand2, community);
  if (h1.flush !== h2.flush) return h1.flush ? 1 : -1;
  if (h1.quads !== h2.quads) return h1.quads - h2.quads;
  if (h1.trips !== h2.trips) return h1.trips - h2.trips;
  if (h1.pairs !== h2.pairs) return h1.pairs - h2.pairs;
  return h1.score - h2.score;
}

const INITIAL_BALANCE = 100;
const SMALL_BLIND = 5;
const BIG_BLIND = 10;
const MAX_PLAYERS = 6;

const ARCHETYPE_NAMES = ['The Shark', 'The Rock', 'The Bluffer', 'The Mathematician', 'The Maniac', 'The Nit'];
const ARCHETYPE_MODELS = ['llama', 'gpt', 'gemma', 'gemma', 'llama', 'gpt'];

export function getMaxPlayers() { return MAX_PLAYERS; }
export function getInitialBalance() { return INITIAL_BALANCE; }
export function getSmallBlind() { return SMALL_BLIND; }
export function getBigBlind() { return BIG_BLIND; }

export function generateDemoAgents() {
  const agents = [];
  for (let i = 0; i < MAX_PLAYERS; i++) {
    agents.push({
      name: `Seat ${i + 1} (${ARCHETYPE_NAMES[i]})`,
      model: ARCHETYPE_MODELS[i],
      archetype: ARCHETYPE_NAMES[i],
      deposit: INITIAL_BALANCE,
    });
  }
  return agents;
}
