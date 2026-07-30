import { WebSocketServer } from 'ws';
import { createServer } from 'http';

const PORT = process.env.PORT || 8080;
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const INITIAL_CHIPS = 100;
const SB = 5;
const BB = 10;

function createDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function evalHand(hand, community) {
  const all = [...hand, ...community];
  const score = all.reduce((s, c) => s + RANKS.indexOf(c.rank), 0);
  const suits = {};
  let flush = false;
  for (const c of all) { suits[c.suit] = (suits[c.suit] || 0) + 1; if (suits[c.suit] >= 5) flush = true; }
  const ranks = {};
  let pairs = 0, trips = 0, quads = 0;
  for (const c of all) { ranks[c.rank] = (ranks[c.rank] || 0) + 1; }
  for (const v of Object.values(ranks)) { if (v === 2) pairs++; if (v === 3) trips++; if (v === 4) quads++; }
  return { score, flush, pairs, trips, quads };
}

function compare(hand1, hand2, community) {
  const h1 = evalHand(hand1, community), h2 = evalHand(hand2, community);
  if (h1.flush !== h2.flush) return h1.flush ? 1 : -1;
  if (h1.quads !== h2.quads) return h1.quads - h2.quads;
  if (h1.trips !== h2.trips) return h1.trips - h2.trips;
  if (h1.pairs !== h2.pairs) return h1.pairs - h2.pairs;
  return h1.score - h2.score;
}

function genId() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const rooms = new Map();

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg, exclude = null) {
  const data = JSON.stringify(msg);
  for (const p of room.players) {
    if (p.ws !== exclude && p.ws.readyState === 1) p.ws.send(data);
  }
}

function broadcastAll(room, msg) {
  const data = JSON.stringify(msg);
  for (const p of room.players) {
    if (p.ws.readyState === 1) p.ws.send(data);
  }
}

function broadcastState(room, extra = {}) {
  for (const p of room.players) {
    if (p.ws.readyState === 1) {
      p.ws.send(JSON.stringify({
        type: 'game_state',
        state: sanitize(room, p.id),
        ...extra,
      }));
    }
  }
}

function sanitize(room, playerId) {
  return {
    roomId: room.id,
    phase: room.phase,
    pot: room.pot,
    community: room.community,
    currentBet: room.currentBet,
    dealer: room.dealer,
    turnIndex: room.turnIndex,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      chips: p.chips,
      bet: p.bet,
      folded: p.folded,
      allIn: p.allIn,
      hand: p.id === playerId ? p.hand : null,
      handCount: p.hand ? 2 : 0,
      isAI: p.isAI,
      agentModel: p.agentModel,
      agentName: p.agentName,
      agentIcon: p.agentIcon,
    })),
    winner: room.winner,
    winnerName: room.winnerName,
    handOver: room.handOver,
  };
}

function nextHand(room) {
  room.dealer = (room.dealer + 1) % room.players.length;
  room.community = [];
  room.pot = 0;
  room.currentBet = 0;
  room.turnIndex = -1;
  room.winner = null;
  room.winnerName = null;
  room.handOver = false;
  room.bettingRound = 0;
  room._roundActors = new Set();

  for (const p of room.players) {
    p.hand = null;
    p.bet = 0;
    p.folded = false;
    p.allIn = false;
  }

  const active = room.players.filter(p => p.chips > 0);
  if (active.length < 2) {
    room.phase = 'ended';
    broadcastAll(room, { type: 'game_over', reason: 'not_enough_players', state: sanitize(room, null) });
    return;
  }

  room.phase = 'preflop';
  const deck = createDeck();
  room.deck = deck;
  room.deckIdx = room.players.length * 2;

  for (let i = 0; i < room.players.length; i++) {
    if (room.players[i].chips > 0) {
      room.players[i].hand = [deck[i * 2], deck[i * 2 + 1]];
    }
  }

  const activePlayers = room.players.filter(p => p.chips > 0);
  const sbIdx = room.players.findIndex(p => p.chips > 0 && p.id === activePlayers[0].id);
  const sbP = room.players[sbIdx];
  const sbAmt = Math.min(SB, sbP.chips);
  sbP.chips -= sbAmt;
  sbP.bet = sbAmt;
  room.pot += sbAmt;

  let bbIdx = (sbIdx + 1) % room.players.length;
  while (room.players[bbIdx].chips <= 0) bbIdx = (bbIdx + 1) % room.players.length;
  const bbP = room.players[bbIdx];
  const bbAmt = Math.min(BB, bbP.chips);
  bbP.chips -= bbAmt;
  bbP.bet = bbAmt;
  room.pot += bbAmt;

  room.currentBet = BB;
  room.dealer = sbIdx;
  room.bettingRound++;

  const firstToAct = (sbIdx + 1) % room.players.length;
  room.turnIndex = firstToAct;

  broadcastState(room);
}

function handleAction(room, playerId, action, amount) {
  if (room.phase === 'ended' || room.phase === 'idle') return;
  if (room.handOver) return;

  const player = room.players.find(p => p.id === playerId);
  if (!player || player.folded || player.allIn) return;

  const pIdx = room.players.indexOf(player);
  if (pIdx !== room.turnIndex) return;

  if (action === 'fold') {
    player.folded = true;
    const active = room.players.filter(p => !p.folded && p.chips > 0);
    if (active.length === 1) {
      const winner = active[0];
      winner.chips += room.pot;
      room.winner = winner.id;
      room.winnerName = winner.name;
      room.handOver = true;
      room.phase = 'showdown';
      broadcastState(room, { action: { playerId, action: 'fold' } });
      return;
    }
  } else if (action === 'call') {
    const callAmt = Math.min(room.currentBet - player.bet, player.chips);
    player.chips -= callAmt;
    player.bet += callAmt;
    room.pot += callAmt;
    if (player.chips === 0) player.allIn = true;
  } else if (action === 'raise') {
    const raiseAmount = Math.min(amount, player.chips);
    player.chips -= raiseAmount;
    player.bet += raiseAmount;
    room.pot += raiseAmount;
    room.currentBet = player.bet;
    if (player.chips === 0) player.allIn = true;
  } else if (action === 'check') {
  }

  advanceTurn(room, action);
  if (!room.handOver) {
    broadcastState(room, { action: { playerId, action } });
  }
}

function advanceTurn(room, action) {
  const active = room.players.filter(p => !p.folded);
  const canAct = active.filter(p => !p.allIn && p.chips > 0);

  if (canAct.length <= 1) {
    if (active.length <= 1) {
      const winner = active[0];
      if (winner) {
        winner.chips += room.pot;
        room.winner = winner.id;
        room.winnerName = winner.name;
        room.handOver = true;
        room.phase = 'showdown';
      }
    } else {
      advancePhase(room);
    }
    return;
  }

  if (!room._roundActors) room._roundActors = new Set();
  room._roundActors.add(room.turnIndex);

  if (action === 'raise') {
    room._roundActors = new Set([room.turnIndex]);
  }

  let next = (room.turnIndex + 1) % room.players.length;
  let safety = 0;
  while (safety < room.players.length) {
    const p = room.players[next];
    if (!p.folded && !p.allIn && p.chips > 0) break;
    next = (next + 1) % room.players.length;
    safety++;
  }

  const nonFolded = room.players.filter(p => !p.folded);
  const nonAllIn = nonFolded.filter(p => !p.allIn && p.chips > 0);

  const everyoneActed = nonAllIn.every(p => room._roundActors.has(room.players.indexOf(p)));
  const allBetsMatch = nonFolded.every(p => p.allIn || p.bet === room.currentBet);

  if (everyoneActed && allBetsMatch) {
    room._roundActors = new Set();
    advancePhase(room);
    return;
  }

  room.turnIndex = next;
}

function findFirstToAct(room) {
  const dealerIdx = room.dealer;
  let idx = (dealerIdx + 1) % room.players.length;
  let count = 0;
  while (count < room.players.length) {
    const p = room.players[idx];
    if (!p.folded && p.chips > 0) return idx;
    idx = (idx + 1) % room.players.length;
    count++;
  }
  return dealerIdx;
}

function advancePhase(room) {
  if (room.phase === 'preflop') {
    const cards = [room.deck[room.deckIdx++], room.deck[room.deckIdx++], room.deck[room.deckIdx++]];
    room.community = cards;
    room.phase = 'flop';
    room.currentBet = 0;
    for (const p of room.players) p.bet = 0;
    room.turnIndex = findFirstToAct(room);
    room.bettingRound++;
  } else if (room.phase === 'flop') {
    const card = room.deck[room.deckIdx++];
    room.community.push(card);
    room.phase = 'turn';
    room.currentBet = 0;
    for (const p of room.players) p.bet = 0;
    room.turnIndex = findFirstToAct(room);
    room.bettingRound++;
  } else if (room.phase === 'turn') {
    const card = room.deck[room.deckIdx++];
    room.community.push(card);
    room.phase = 'river';
    room.currentBet = 0;
    for (const p of room.players) p.bet = 0;
    room.turnIndex = findFirstToAct(room);
    room.bettingRound++;
  } else if (room.phase === 'river') {
    showdown(room);
    return;
  }

  const active = room.players.filter(p => !p.folded && p.chips >= 0);
  const nonAllIn = active.filter(p => !p.allIn);
  if (nonAllIn.length <= 1) {
    advancePhase(room);
  }
}

function showdown(room) {
  room.phase = 'showdown';
  const active = room.players.filter(p => !p.folded);
  if (active.length === 0) { nextHand(room); return; }

  let best = active[0];
  let bestCmp = -999;
  for (const p of active) {
    if (!p.hand) continue;
    const cmp = compare(p.hand, best.hand, room.community);
    if (cmp > 0) { best = p; bestCmp = cmp; }
  }

  best.chips += room.pot;
  room.winner = best.id;
  room.winnerName = best.name;
  room.handOver = true;
  broadcastState(room);
}

const httpServer = createServer();
const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  let playerId = null;
  let currentRoomId = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {
      case 'create_room': {
        const roomId = genId().slice(0, 6);
        const id = msg.playerId || genId();
        playerId = id;

        const room = {
          id: roomId,
          players: [{ ws, id, name: msg.playerName || 'Player', chips: INITIAL_CHIPS, bet: 0, hand: null, folded: false, allIn: false, isAI: msg.isAI || false, agentModel: msg.agentModel || null, agentName: msg.agentName || null, agentIcon: msg.agentIcon || null }],
          phase: 'idle',
          deck: null,
          community: [],
          pot: 0,
          currentBet: 0,
          dealer: 0,
          turnIndex: -1,
          winner: null,
          winnerName: null,
          handOver: false,
          bettingRound: 0,
          buyIn: INITIAL_CHIPS,
        };
        rooms.set(roomId, room);
        currentRoomId = roomId;
        send(ws, { type: 'room_created', roomId, playerId: id, players: sanitize(room, id).players });
        break;
      }

      case 'join_room': {
        const room = rooms.get(msg.roomId);
        if (!room) { send(ws, { type: 'error', message: 'Room not found' }); break; }
        if (room.players.length >= 6) { send(ws, { type: 'error', message: 'Room full' }); break; }
        if (room.phase !== 'idle') { send(ws, { type: 'error', message: 'Game already in progress' }); break; }

        const id = msg.playerId || genId();
        playerId = id;
        room.players.push({ ws, id, name: msg.playerName || 'Player', chips: INITIAL_CHIPS, bet: 0, hand: null, folded: false, allIn: false, isAI: msg.isAI || false, agentModel: msg.agentModel || null, agentName: msg.agentName || null, agentIcon: msg.agentIcon || null });
        currentRoomId = msg.roomId;
        send(ws, { type: 'room_joined', roomId: msg.roomId, playerId: id, players: sanitize(room, id).players });

        broadcast(room, { type: 'player_joined', players: sanitize(room, null).players }, ws);

        if (room.players.length >= 2) {
          room.phase = 'idle';
          broadcastAll(room, { type: 'game_ready', players: sanitize(room, null).players });
        }
        break;
      }

      case 'start_game': {
        const room = rooms.get(msg.roomId || currentRoomId);
        if (!room) break;
        const activePlayers = room.players.filter(p => p.chips > 0);
        if (activePlayers.length < 2) { send(ws, { type: 'error', message: 'Need at least 2 players' }); break; }
        nextHand(room);
        break;
      }

      case 'action': {
        const room = rooms.get(msg.roomId || currentRoomId);
        if (!room || !playerId) break;
        handleAction(room, playerId, msg.action, msg.amount);
        break;
      }

      case 'next_hand': {
        const room = rooms.get(msg.roomId || currentRoomId);
        if (!room) break;
        if (room.handOver) nextHand(room);
        break;
      }

      case 'leave_room': {
        const room = rooms.get(msg.roomId || currentRoomId);
        if (!room) break;
        const idx = room.players.findIndex(p => p.id === playerId);
        if (idx >= 0) {
          room.players.splice(idx, 1);
          broadcast(room, { type: 'player_left', players: sanitize(room, null).players }, ws);
          if (room.players.length === 0) rooms.delete(room.id);
        }
        currentRoomId = null;
        break;
      }
    }
  });

  ws.on('close', () => {
    if (currentRoomId) {
      const room = rooms.get(currentRoomId);
      if (room) {
        const idx = room.players.findIndex(p => p.id === playerId);
        if (idx >= 0) {
          room.players.splice(idx, 1);
          broadcast(room, { type: 'player_left', players: sanitize(room, null).players });
          if (room.players.length === 0) rooms.delete(currentRoomId);
        }
      }
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`Poker server running on port ${PORT}`);
});
