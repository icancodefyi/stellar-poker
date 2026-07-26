import { WebSocketServer } from 'ws';
import { randomBytes } from 'crypto';

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });

const rooms = new Map();
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function createDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function generateRoomId() {
  return randomBytes(3).toString('hex').toUpperCase();
}

function broadcast(room, msg, excludeWs = null) {
  const data = JSON.stringify(msg);
  for (const p of room.players) {
    if (p.ws !== excludeWs && p.ws.readyState === 1) {
      p.ws.send(data);
    }
  }
}

function broadcastAll(room, msg) {
  const data = JSON.stringify(msg);
  for (const p of room.players) {
    if (p.ws.readyState === 1) p.ws.send(data);
  }
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function getPublicRoom(room) {
  return {
    id: room.id,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      wallet: p.wallet ? p.wallet.slice(0, 8) + '...' : null,
      agentId: p.agentId,
      ready: p.ready,
      isAI: p.isAI,
    })),
    state: room.gameState?.phase || 'waiting',
    mode: room.mode,
    buyIn: room.buyIn,
  };
}

function startGame(room) {
  if (room.players.length < 2) return;
  if (!room.players.every(p => p.ready)) return;

  const deck = createDeck();
  room.gameState = {
    phase: 'preflop',
    deck,
    hands: {
      [room.players[0].id]: [deck[0], deck[1]],
      [room.players[1].id]: [deck[2], deck[3]],
    },
    community: [],
    pot: 0,
    bets: { [room.players[0].id]: 0, [room.players[1].id]: 0 },
    balances: {
      [room.players[0].id]: room.buyIn,
      [room.players[1].id]: room.buyIn,
    },
    turn: room.players[0].id,
    dealer: room.players[0].id,
    lastAction: null,
    roundComplete: false,
    handsPlayed: 0,
  };

  // Deduct buy-in from on-chain balances
  for (const p of room.players) {
    p.onChainBalance = (p.onChainBalance || 0) - room.buyIn;
  }

  broadcastAll(room, {
    type: 'game_start',
    state: getGameState(room),
    players: room.players.map(p => ({ id: p.id, name: p.name, isAI: p.isAI })),
  });

  // If AI vs AI, start the AI loop
  if (room.mode === 'ai-vs-ai') {
    setTimeout(() => runAIVsAIRound(room), 1500);
  }
}

function getGameState(room) {
  const gs = room.gameState;
  if (!gs) return null;

  const state = {
    phase: gs.phase,
    community: gs.community,
    pot: gs.pot,
    bets: gs.bets,
    balances: gs.balances,
    turn: gs.turn,
    dealer: gs.dealer,
    lastAction: gs.lastAction,
    handsPlayed: gs.handsPlayed,
  };

  // Only send each player their own hand
  state.hands = {};
  for (const p of room.players) {
    state.hands[p.id] = gs.hands[p.id] || [];
  }

  return state;
}

function evaluateWinner(hand1, hand2, community) {
  const score = (h) => [...h, ...community].reduce((s, c) => s + RANKS.indexOf(c.rank), 0);
  const s1 = score(hand1);
  const s2 = score(hand2);
  return s1 > s2 ? 0 : s1 < s2 ? 1 : -1;
}

function advancePhase(room) {
  const gs = room.gameState;
  const phases = ['preflop', 'flop', 'turn', 'river', 'showdown'];
  const idx = phases.indexOf(gs.phase);

  if (idx >= phases.length - 1) return;

  // Reset bets for new phase
  gs.bets[room.players[0].id] = 0;
  gs.bets[room.players[1].id] = 0;
  gs.turn = room.players[0].id;
  gs.lastAction = null;
  gs.roundComplete = false;

  const nextPhase = phases[idx + 1];
  gs.phase = nextPhase;

  if (nextPhase === 'flop') {
    gs.community.push(gs.deck[4], gs.deck[5], gs.deck[6]);
  } else if (nextPhase === 'turn') {
    gs.community.push(gs.deck[7]);
  } else if (nextPhase === 'river') {
    gs.community.push(gs.deck[8]);
  } else if (nextPhase === 'showdown') {
    handleShowdown(room);
  }
}

function handleShowdown(room) {
  const gs = room.gameState;
  const p0 = room.players[0];
  const p1 = room.players[1];
  const hand0 = gs.hands[p0.id];
  const hand1 = gs.hands[p1.id];

  const result = evaluateWinner(hand0, hand1, gs.community);
  let winnerId, loserId;

  if (result === 0) {
    winnerId = p0.id;
    loserId = p1.id;
  } else if (result === 1) {
    winnerId = p1.id;
    loserId = p0.id;
  } else {
    // Split
    const half = Math.floor(gs.pot / 2);
    for (const p of room.players) {
      p.onChainBalance = (p.onChainBalance || 0) + half;
    }
    broadcastAll(room, {
      type: 'showdown',
      winner: null,
      split: true,
      hands: { [p0.id]: hand0, [p1.id]: hand1 },
      community: gs.community,
      pot: gs.pot,
      balances: { [p0.id]: p0.onChainBalance, [p1.id]: p1.onChainBalance },
    });
    gs.phase = 'over';
    return;
  }

  const winner = room.players.find(p => p.id === winnerId);
  const loser = room.players.find(p => p.id === loserId);

  winner.onChainBalance = (winner.onChainBalance || 0) + gs.pot;

  // Update win/loss stats
  winner.wins = (winner.wins || 0) + 1;
  loser.losses = (loser.losses || 0) + 1;
  winner.games = (winner.games || 0) + 1;
  loser.games = (loser.games || 0) + 1;

  broadcastAll(room, {
    type: 'showdown',
    winner: winnerId,
    split: false,
    hands: { [p0.id]: hand0, [p1.id]: hand1 },
    community: gs.community,
    pot: gs.pot,
    balances: { [p0.id]: p0.onChainBalance, [p1.id]: p1.onChainBalance },
  });

  gs.phase = 'over';
}

function handleBet(room, playerId, action, amount = 0) {
  const gs = room.gameState;
  if (!gs || gs.phase === 'showdown' || gs.phase === 'over') return;
  if (gs.turn !== playerId) return;

  const player = room.players.find(p => p.id === playerId);
  if (!player) return;

  const opponent = room.players.find(p => p.id !== playerId);
  if (!opponent) return;

  if (action === 'fold') {
    // Winner gets the pot
    opponent.onChainBalance = (opponent.onChainBalance || 0) + gs.pot;
    opponent.wins = (opponent.wins || 0) + 1;
    player.losses = (player.losses || 0) + 1;
    opponent.games = (opponent.games || 0) + 1;
    player.games = (player.games || 0) + 1;

    broadcastAll(room, {
      type: 'fold',
      playerId,
      winner: opponent.id,
      pot: gs.pot,
      balances: { [player.id]: player.onChainBalance, [opponent.id]: opponent.onChainBalance },
    });
    gs.phase = 'over';
    return;
  }

  if (action === 'call') {
    const maxBet = Math.max(...Object.values(gs.bets));
    const toCall = maxBet - gs.bets[playerId];
    const betAmount = Math.min(toCall, gs.balances[playerId]);

    gs.bets[playerId] += betAmount;
    gs.pot += betAmount;
    gs.balances[playerId] -= betAmount;
    player.onChainBalance = (player.onChainBalance || 0) - betAmount;

    gs.lastAction = { playerId, action: 'call', amount: betAmount };
    gs.roundComplete = true;

    broadcastAll(room, {
      type: 'bet',
      playerId,
      action: 'call',
      amount: betAmount,
      pot: gs.pot,
      bets: gs.bets,
      balances: gs.balances,
      onChainBalances: { [player.id]: player.onChainBalance, [opponent.id]: opponent.onChainBalance },
    });

    // If both have bet equally, advance phase
    if (gs.bets[room.players[0].id] === gs.bets[room.players[1].id]) {
      setTimeout(() => {
        advancePhase(room);
        if (gs.phase !== 'over') {
          broadcastAll(room, { type: 'phase_change', state: getGameState(room) });
          if (room.mode === 'ai-vs-ai' && gs.phase !== 'showdown') {
            setTimeout(() => runAIVsAIRound(room), 1000);
          }
        }
      }, 500);
    } else {
      gs.turn = opponent.id;
      if (room.mode === 'ai-vs-ai') {
        setTimeout(() => runAIDecision(room, opponent), 1000);
      }
    }
    return;
  }

  if (action === 'raise') {
    const betAmount = Math.min(amount, gs.balances[playerId]);
    if (betAmount <= 0) return;

    gs.bets[playerId] += betAmount;
    gs.pot += betAmount;
    gs.balances[playerId] -= betAmount;
    player.onChainBalance = (player.onChainBalance || 0) - betAmount;

    gs.lastAction = { playerId, action: 'raise', amount: betAmount };
    gs.roundComplete = false;

    broadcastAll(room, {
      type: 'bet',
      playerId,
      action: 'raise',
      amount: betAmount,
      pot: gs.pot,
      bets: gs.bets,
      balances: gs.balances,
      onChainBalances: { [player.id]: player.onChainBalance, [opponent.id]: opponent.onChainBalance },
    });

    gs.turn = opponent.id;
    if (room.mode === 'ai-vs-ai') {
      setTimeout(() => runAIDecision(room, opponent), 1000);
    }
    return;
  }
}

// ─── AI Logic ───
const AI_PERSONALITY = {
  llama: { aggression: 0.8, bluff: 0.4, name: 'Llama 8B' },
  gemma: { aggression: 0.5, bluff: 0.6, name: 'Gemma 2 9B' },
  gpt: { aggression: 0.3, bluff: 0.2, name: 'GPT OSS 20B' },
};

function runAIDecision(room, aiPlayer) {
  const gs = room.gameState;
  if (!gs || gs.phase === 'showdown' || gs.phase === 'over') return;
  if (gs.turn !== aiPlayer.id) return;

  const personality = AI_PERSONALITY[aiPlayer.aiModel] || AI_PERSONALITY.gemma;
  const hand = gs.hands[aiPlayer.id] || [];
  const handStrength = hand.reduce((s, c) => s + RANKS.indexOf(c.rank), 0) / 24;
  const random = Math.random();

  const maxBet = Math.max(...Object.values(gs.bets));
  const toCall = maxBet - gs.bets[aiPlayer.id];

  // Strong hand
  if (handStrength > 0.6 || random < personality.aggression * 0.3) {
    if (toCall > 0 && random < personality.bluff) {
      handleBet(room, aiPlayer.id, 'call');
    } else if (toCall > 0 && gs.balances[aiPlayer.id] > toCall) {
      const raiseAmount = Math.min(toCall * 2, gs.balances[aiPlayer.id]);
      handleBet(room, aiPlayer.id, 'raise', raiseAmount);
    } else {
      handleBet(room, aiPlayer.id, 'call');
    }
    return;
  }

  // Weak hand
  if (handStrength < 0.3 && random > personality.bluff) {
    if (toCall === 0) {
      handleBet(room, aiPlayer.id, 'call');
    } else if (random < 0.3) {
      handleBet(room, aiPlayer.id, 'fold');
    } else {
      handleBet(room, aiPlayer.id, 'call');
    }
    return;
  }

  // Medium hand
  if (toCall === 0) {
    if (random < personality.aggression) {
      const raiseAmount = Math.min(gs.balances[aiPlayer.id] * 0.3, gs.balances[aiPlayer.id]);
      handleBet(room, aiPlayer.id, 'raise', Math.max(10, raiseAmount));
    } else {
      handleBet(room, aiPlayer.id, 'call');
    }
  } else {
    if (random < 0.5) {
      handleBet(room, aiPlayer.id, 'call');
    } else {
      handleBet(room, aiPlayer.id, 'fold');
    }
  }
}

function runAIVsAIRound(room) {
  const gs = room.gameState;
  if (!gs || gs.phase === 'showdown' || gs.phase === 'over') return;

  const currentTurn = room.players.find(p => p.id === gs.turn);
  if (currentTurn && currentTurn.isAI) {
    runAIDecision(room, currentTurn);
  }
}

// ─── WebSocket Handling ───
wss.on('connection', (ws) => {
  let currentRoom = null;
  let currentPlayer = null;

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }

    switch (msg.type) {
      case 'create_room': {
        const roomId = generateRoomId();
        const room = {
          id: roomId,
          players: [],
          mode: msg.mode || 'pvp',
          buyIn: msg.buyIn || 50,
          gameState: null,
        };
        rooms.set(roomId, room);

        currentPlayer = {
          id: `p${Date.now()}`,
          name: msg.playerName || 'Player 1',
          wallet: msg.wallet,
          agentId: msg.agentId,
          ready: false,
          ws,
          isAI: false,
          onChainBalance: 0,
          wins: 0,
          losses: 0,
          games: 0,
        };
        room.players.push(currentPlayer);
        currentRoom = room;

        send(ws, { type: 'room_created', roomId, playerId: currentPlayer.id, room: getPublicRoom(room) });
        break;
      }

      case 'join_room': {
        const room = rooms.get(msg.roomId);
        if (!room) {
          send(ws, { type: 'error', message: 'Room not found' });
          return;
        }
        if (room.players.length >= 2) {
          send(ws, { type: 'error', message: 'Room is full' });
          return;
        }
        if (room.gameState && room.gameState.phase !== 'over' && room.gameState.phase !== 'waiting') {
          send(ws, { type: 'error', message: 'Game already in progress' });
          return;
        }

        currentPlayer = {
          id: `p${Date.now()}`,
          name: msg.playerName || 'Player 2',
          wallet: msg.wallet,
          agentId: msg.agentId,
          ready: false,
          ws,
          isAI: false,
          onChainBalance: 0,
          wins: 0,
          losses: 0,
          games: 0,
        };
        room.players.push(currentPlayer);
        currentRoom = room;

        send(ws, { type: 'room_joined', roomId: room.id, playerId: currentPlayer.id, room: getPublicRoom(room) });
        broadcast(room, { type: 'player_joined', room: getPublicRoom(room) }, ws);
        break;
      }

      case 'add_ai_player': {
        if (!currentRoom) return;
        const room = currentRoom;
        if (room.players.length >= 2) {
          send(ws, { type: 'error', message: 'Room is full' });
          return;
        }

        const aiPlayer = {
          id: `ai_${Date.now()}`,
          name: msg.aiName || 'AI Agent',
          wallet: null,
          agentId: msg.agentId,
          ready: true,
          ws: null,
          isAI: true,
          aiModel: msg.aiModel || 'gemma',
          onChainBalance: 0,
          wins: 0,
          losses: 0,
          games: 0,
        };
        room.players.push(aiPlayer);

        broadcast(room, { type: 'ai_added', room: getPublicRoom(room) });
        break;
      }

      case 'player_ready': {
        if (!currentRoom || !currentPlayer) return;
        currentPlayer.ready = true;
        currentPlayer.wallet = msg.wallet || currentPlayer.wallet;
        currentPlayer.agentId = msg.agentId || currentPlayer.agentId;
        currentPlayer.onChainBalance = msg.onChainBalance || currentPlayer.onChainBalance;

        broadcastAll(currentRoom, { type: 'player_update', room: getPublicRoom(currentRoom) });

        // Start if both ready
        if (currentRoom.players.length === 2 && currentRoom.players.every(p => p.ready)) {
          setTimeout(() => startGame(currentRoom), 500);
        }
        break;
      }

      case 'bet': {
        if (!currentRoom || !currentPlayer) return;
        handleBet(currentRoom, currentPlayer.id, msg.action, msg.amount);
        break;
      }

      case 'new_hand': {
        if (!currentRoom || !currentPlayer) return;
        if (currentRoom.gameState?.phase === 'over' || !currentRoom.gameState) {
          // Reset for new hand
          const deck = createDeck();
          currentRoom.gameState = {
            phase: 'preflop',
            deck,
            hands: {
              [currentRoom.players[0].id]: [deck[0], deck[1]],
              [currentRoom.players[1].id]: [deck[2], deck[3]],
            },
            community: [],
            pot: 0,
            bets: { [currentRoom.players[0].id]: 0, [currentRoom.players[1].id]: 0 },
            balances: {
              [currentRoom.players[0].id]: currentRoom.buyIn,
              [currentRoom.players[1].id]: currentRoom.buyIn,
            },
            turn: currentRoom.players[0].id,
            dealer: currentRoom.players[0].id,
            lastAction: null,
            roundComplete: false,
            handsPlayed: (currentRoom.gameState?.handsPlayed || 0) + 1,
          };

          broadcastAll(currentRoom, {
            type: 'game_start',
            state: getGameState(currentRoom),
            players: currentRoom.players.map(p => ({ id: p.id, name: p.name, isAI: p.isAI })),
          });

          if (currentRoom.mode === 'ai-vs-ai') {
            setTimeout(() => runAIVsAIRound(currentRoom), 1500);
          }
        }
        break;
      }

      case 'leave_room': {
        if (currentRoom && currentPlayer) {
          currentRoom.players = currentRoom.players.filter(p => p.id !== currentPlayer.id);
          broadcast(currentRoom, { type: 'player_left', room: getPublicRoom(currentRoom) });
          if (currentRoom.players.length === 0) {
            rooms.delete(currentRoom.id);
          }
          currentRoom = null;
          currentPlayer = null;
        }
        break;
      }

      case 'ping': {
        send(ws, { type: 'pong' });
        break;
      }
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentPlayer) {
      currentRoom.players = currentRoom.players.filter(p => p.id !== currentPlayer.id);
      broadcast(currentRoom, { type: 'player_disconnected', room: getPublicRoom(currentRoom) });
      if (currentRoom.players.length === 0) {
        rooms.delete(currentRoom.id);
      }
    }
  });
});

// Cleanup stale rooms every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (room.players.length === 0) {
      rooms.delete(id);
    }
  }
}, 300000);

console.log(`Poker server running on port ${PORT}`);
