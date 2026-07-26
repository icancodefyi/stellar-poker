import { useState, useCallback, useEffect, useRef } from 'react';
import { getAIDecision } from '../../lib/aiEngine';
import { AI_MODELS } from '../../lib/aiConfig';
import { createGame, joinGame, placeBet, fold as foldContract, advancePhase, distributePot, getContractId } from '../../lib/stellar';
import './Arena.css';

const INITIAL_POT = 100;
const SMALL_BLIND = 5;
const BIG_BLIND = 10;

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck.sort(() => Math.random() - 0.5);
}

function cardStr(c) { return `${c.rank}${c.suit}`; }
function cardColor(c) { return c.suit === '♥' || c.suit === '♦' ? 'red' : 'black'; }
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function LogEntry({ entry }) {
  const ts = new Date(entry.ts).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 });
  return (
    <div className={`log-entry log-${entry.type}`}>
      <span className="log-time">{ts}</span>
      <span className={`log-badge log-badge-${entry.type}`}>{entry.icon}</span>
      <div className="log-body">
        <div className="log-label">{entry.label}</div>
        <div className="log-action">{entry.action}</div>
        {entry.detail && <div className="log-detail">{entry.detail}</div>}
        {entry.timing != null && <div className="log-timing">{entry.timing}ms</div>}
      </div>
    </div>
  );
}

export default function Arena({ ai, wallet }) {
  const [gameStarted, setGameStarted] = useState(false);
  const [deck, setDeck] = useState([]);
  const [playerHand, setPlayerHand] = useState([]);
  const [aiHand, setAiHand] = useState([]);
  const [communityCards, setCommunityCards] = useState([]);
  const [pot, setPot] = useState(0);
  const [playerChips, setPlayerChips] = useState(INITIAL_POT);
  const [aiChips, setAiChips] = useState(INITIAL_POT);
  const [phase, setPhase] = useState('idle');
  const [message, setMessage] = useState('');
  const [showdown, setShowdown] = useState(false);
  const [winner, setWinner] = useState(null);
  const [isAIThinking, setIsAIThinking] = useState(false);
  const [selectedModel, setSelectedModel] = useState('llama');
  const [logEntries, setLogEntries] = useState([]);
  const [mode, setMode] = useState(null);
  const [contractGameId, setContractGameId] = useState(null);
  const [txPending, setTxPending] = useState(false);
  const logRef = useRef(null);
  const gameRef = useRef({});

  const addLog = useCallback((entry) => {
    setLogEntries(prev => [...prev, { ...entry, ts: Date.now() }]);
  }, []);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logEntries]);

  const logPhase = (name) => addLog({ type: 'phase', icon: '🃏', label: 'PHASE', action: name.toUpperCase() });
  const logPlayer = (action, detail) => addLog({ type: 'player', icon: '🎯', label: 'YOU', action: action.toUpperCase(), detail });
  const logAI = (modelId, action, detail, timing, raw) => addLog({
    type: 'ai',
    icon: AI_MODELS[modelId]?.icon || '🤖',
    label: AI_MODELS[modelId]?.name || 'AI',
    action: action.toUpperCase(),
    detail,
    timing,
    raw,
  });
  const logChain = (action, detail) => addLog({
    type: 'system',
    icon: '⛓️',
    label: 'BLOCKCHAIN',
    action,
    detail,
  });

  const evaluateWinner = (pHand, aHand, commCards) => {
    const pScore = [...pHand, ...commCards].reduce((s, c) => s + RANKS.indexOf(c.rank), 0);
    const aScore = [...aHand, ...commCards].reduce((s, c) => s + RANKS.indexOf(c.rank), 0);
    return pScore > aScore ? 'player' : aScore > pScore ? 'ai' : 'tie';
  };

  const startGame = useCallback(async (gameMode) => {
    setMode(gameMode);
    const newDeck = createDeck();
    setDeck(newDeck);
    setPlayerHand([newDeck[0], newDeck[1]]);
    setAiHand([newDeck[2], newDeck[3]]);
    setCommunityCards([]);
    setPot(SMALL_BLIND + BIG_BLIND);
    setPlayerChips(INITIAL_POT - SMALL_BLIND);
    setAiChips(INITIAL_POT - BIG_BLIND);
    setPhase('preflop');
    setShowdown(false);
    setWinner(null);
    setLogEntries([]);
    setGameStarted(true);
    setIsAIThinking(false);

    addLog({ type: 'system', icon: '🎰', label: 'SYSTEM', action: `${gameMode === 'ai-vs-ai' ? 'AI vs AI' : 'Player vs AI'} match started`, detail: `Buy-in: ${INITIAL_POT} XLM · Blinds: ${SMALL_BLIND}/${BIG_BLIND}` });
    addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Cards dealt', detail: `P1: ${cardStr(newDeck[0])}, ${cardStr(newDeck[1])} · P2: ${cardStr(newDeck[2])}, ${cardStr(newDeck[3])}` });
    logPhase('preflop');

    // Create game on-chain
    try {
      setTxPending(true);
      logChain('Creating game...', `Contract: ${getContractId().slice(0, 12)}...`);
      const txResult = await createGame(INITIAL_POT * 10000000);
      logChain('Game created on-chain', `TX: ${txResult.hash?.slice(0, 16)}...`);
      setContractGameId(0);
    } catch (err) {
      logChain('TX failed (demo mode)', err.message?.slice(0, 60));
      setContractGameId(0);
    } finally {
      setTxPending(false);
    }

    if (gameMode === 'ai-vs-ai') {
      runAIVsAI(newDeck, [newDeck[0], newDeck[1]], [newDeck[2], newDeck[3]], [], SMALL_BLIND + BIG_BLIND, INITIAL_POT - SMALL_BLIND, INITIAL_POT - BIG_BLIND, 'preflop');
    } else {
      setMessage('Your move');
    }
  }, [selectedModel, addLog]);

  const runAIVsAI = async (currentDeck, pHand, aHand, currentComm, currentPot, pChips, aChips, currentPhase) => {
    const modelId = selectedModel;
    let comm = [...currentComm];
    let pot = currentPot;
    let pC = pChips;
    let aC = aChips;
    let ph = currentPhase;

    while (ph !== 'showdown') {
      setIsAIThinking(true);
      setMessage(`Player 2 (${AI_MODELS[modelId]?.name}) thinking...`);
      addLog({ type: 'ai', icon: AI_MODELS[modelId]?.icon, label: AI_MODELS[modelId]?.name, action: 'Thinking...', detail: `Phase: ${ph} · Pot: ${pot} XLM` });

      const decision2 = await getAIDecision(modelId, aHand, comm, pot, pC, aC, ph, null);
      const raise2 = decision2.action === 'raise' ? `+${decision2.amount} XLM` : '';
      logAI(modelId, decision2.action, raise2, decision2.latencyMs, decision2.raw);

      // Place bet on-chain
      if (decision2.action !== 'fold') {
        const betAmount = decision2.action === 'raise' ? decision2.amount : BIG_BLIND;
        try {
          setTxPending(true);
          logChain('Placing bet on-chain...', `${betAmount / 10000000} XLM`);
          await placeBet(0, betAmount * 10000000);
          logChain('Bet confirmed on-chain', `TX confirmed`);
        } catch (err) {
          logChain('Bet TX failed (demo mode)', err.message?.slice(0, 60));
        } finally {
          setTxPending(false);
        }
      }

      if (decision2.action === 'fold') {
        setWinner('player');
        setPlayerChips(pC + pot);
        setPot(pot);
        setMessage('Player 1 wins! Player 2 folded.');
        addLog({ type: 'system', icon: '🏆', label: 'SYSTEM', action: 'GAME OVER', detail: `Player 1 wins ${pot} XLM — Player 2 folded` });

        // Distribute pot on-chain
        try {
          setTxPending(true);
          logChain('Distributing pot on-chain...', `Winner gets ${pot} XLM`);
          await distributePot(0, wallet?.address || 'GAAAAAAA');
          logChain('Pot distributed on-chain', `TX confirmed`);
        } catch (err) {
          logChain('Distribution TX failed (demo mode)', err.message?.slice(0, 60));
        } finally {
          setTxPending(false);
        }

        setIsAIThinking(false);
        return;
      }
      if (decision2.action === 'raise') {
        aC -= decision2.amount;
        pot += decision2.amount;
        setAiChips(aC);
        setPot(pot);
      }

      await wait(400);

      setIsAIThinking(true);
      setMessage(`Player 1 (${AI_MODELS[modelId]?.name}) thinking...`);
      addLog({ type: 'ai', icon: AI_MODELS[modelId]?.icon, label: AI_MODELS[modelId]?.name, action: 'Thinking...', detail: `Phase: ${ph} · Pot: ${pot} XLM` });

      const decision1 = await getAIDecision(modelId, pHand, comm, pot, pC, aC, ph, decision2.action.toUpperCase());
      const raise1 = decision1.action === 'raise' ? `+${decision1.amount} XLM` : '';
      logAI(modelId, decision1.action, raise1, decision1.latencyMs, decision1.raw);

      if (decision1.action !== 'fold') {
        const betAmount = decision1.action === 'raise' ? decision1.amount : BIG_BLIND;
        try {
          setTxPending(true);
          logChain('Placing bet on-chain...', `${betAmount / 10000000} XLM`);
          await placeBet(0, betAmount * 10000000);
          logChain('Bet confirmed on-chain', `TX confirmed`);
        } catch (err) {
          logChain('Bet TX failed (demo mode)', err.message?.slice(0, 60));
        } finally {
          setTxPending(false);
        }
      }

      if (decision1.action === 'fold') {
        setWinner('ai');
        setAiChips(aC + pot);
        setPot(pot);
        setMessage('Player 2 wins! Player 1 folded.');
        addLog({ type: 'system', icon: '💀', label: 'SYSTEM', action: 'GAME OVER', detail: `Player 2 wins ${pot} XLM — Player 1 folded` });

        try {
          setTxPending(true);
          logChain('Distributing pot on-chain...', `Winner gets ${pot} XLM`);
          await distributePot(0, wallet?.address || 'GAAAAAAA');
          logChain('Pot distributed on-chain', `TX confirmed`);
        } catch (err) {
          logChain('Distribution TX failed (demo mode)', err.message?.slice(0, 60));
        } finally {
          setTxPending(false);
        }

        setIsAIThinking(false);
        return;
      }
      if (decision1.action === 'raise') {
        pC -= decision1.amount;
        pot += decision1.amount;
        setPlayerChips(pC);
        setPot(pot);
      }

      await wait(400);

      setIsAIThinking(false);
      setMessage('Dealing...');

      // Advance phase on-chain
      try {
        setTxPending(true);
        logChain('Advancing phase on-chain...', `${ph} → next`);
        await advancePhase(0);
        logChain('Phase advanced on-chain', `TX confirmed`);
      } catch (err) {
        logChain('Advance TX failed (demo mode)', err.message?.slice(0, 60));
      } finally {
        setTxPending(false);
      }

      const newComm = [...comm];
      let nextPhase = ph;
      if (ph === 'preflop') {
        newComm.push(currentDeck[4], currentDeck[5], currentDeck[6]);
        nextPhase = 'flop';
        logPhase('flop');
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Community cards', detail: newComm.map(cardStr).join(' ') });
      } else if (ph === 'flop') {
        newComm.push(currentDeck[7]);
        nextPhase = 'turn';
        logPhase('turn');
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Turn card', detail: cardStr(currentDeck[7]) });
      } else if (ph === 'turn') {
        newComm.push(currentDeck[8]);
        nextPhase = 'river';
        logPhase('river');
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'River card', detail: cardStr(currentDeck[8]) });
      } else if (ph === 'river') {
        nextPhase = 'showdown';
      }

      comm = newComm;
      ph = nextPhase;
      setCommunityCards(comm);
      setPhase(ph);

      if (ph === 'showdown') {
        setShowdown(true);
        const result = evaluateWinner(pHand, aHand, comm);
        setWinner(result);
        if (result === 'player') {
          setPlayerChips(pC + pot);
          setMessage('Player 1 wins!');
          addLog({ type: 'system', icon: '🏆', label: 'SYSTEM', action: 'SHOWDOWN', detail: `Player 1 wins ${pot} XLM!` });
        } else if (result === 'ai') {
          setAiChips(aC + pot);
          setMessage('Player 2 wins!');
          addLog({ type: 'system', icon: '💀', label: 'SYSTEM', action: 'SHOWDOWN', detail: `Player 2 wins ${pot} XLM` });
        } else {
          setPlayerChips(pC + pot / 2);
          setAiChips(aC + pot / 2);
          setMessage('Split pot!');
          addLog({ type: 'system', icon: '🤝', label: 'SYSTEM', action: 'SHOWDOWN', detail: `Split pot — ${pot / 2} XLM each` });
        }
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Player 1 hand', detail: pHand.map(cardStr).join(' ') });
        addLog({ type: 'system', icon: '🤖', label: 'SYSTEM', action: 'Player 2 hand', detail: aHand.map(cardStr).join(' ') });

        // Distribute pot on-chain at showdown
        try {
          setTxPending(true);
          logChain('Distributing pot on-chain...', `Winner gets ${pot} XLM`);
          await distributePot(0, wallet?.address || 'GAAAAAAA');
          logChain('Pot distributed on-chain', `TX confirmed`);
        } catch (err) {
          logChain('Distribution TX failed (demo mode)', err.message?.slice(0, 60));
        } finally {
          setTxPending(false);
        }
      }

      await wait(300);
    }

    setIsAIThinking(false);
  };

  const handlePlayerAction = async (action) => {
    if (phase === 'showdown' || winner || isAIThinking) return;

    const raiseAmount = action === 'raise' ? 20 : 0;
    logPlayer(action, action === 'raise' ? `Raising +${raiseAmount} XLM` : action.toUpperCase());

    if (action === 'fold') {
      setWinner('ai');
      setAiChips(prev => prev + pot);
      setMessage(`${ai?.name || 'Opponent'} wins! You folded.`);
      addLog({ type: 'system', icon: '💀', label: 'SYSTEM', action: 'GAME OVER', detail: `${ai?.name || 'Opponent'} wins — you folded` });

      // Fold on-chain
      try {
        setTxPending(true);
        logChain('Recording fold on-chain...', '');
        await foldContract(0);
        logChain('Fold recorded on-chain', `TX confirmed`);
      } catch (err) {
        logChain('Fold TX failed (demo mode)', err.message?.slice(0, 60));
      } finally {
        setTxPending(false);
      }
      return;
    }

    setPlayerChips(prev => prev - raiseAmount);
    setPot(prev => prev + raiseAmount);

    // Place bet on-chain
    try {
      setTxPending(true);
      logChain('Placing bet on-chain...', `${raiseAmount || BIG_BLIND} XLM`);
      await placeBet(0, (raiseAmount || BIG_BLIND) * 10000000);
      logChain('Bet confirmed on-chain', `TX confirmed`);
    } catch (err) {
      logChain('Bet TX failed (demo mode)', err.message?.slice(0, 60));
    } finally {
      setTxPending(false);
    }

    setIsAIThinking(true);
    setMessage(`${ai?.name || 'AI'} is thinking...`);
    addLog({ type: 'ai', icon: AI_MODELS[selectedModel]?.icon, label: AI_MODELS[selectedModel]?.name, action: 'Thinking...', detail: `Facing ${action.toUpperCase()}${raiseAmount ? ` ${raiseAmount}` : ''}` });

    const aiDecision = await getAIDecision(
      selectedModel,
      aiHand,
      communityCards,
      pot + raiseAmount,
      playerChips - raiseAmount,
      aiChips,
      phase,
      action.toUpperCase()
    );

    const raiseInfo = aiDecision.action === 'raise' ? `+${aiDecision.amount} XLM` : '';
    logAI(selectedModel, aiDecision.action, raiseInfo, aiDecision.latencyMs, aiDecision.raw);

    // AI places bet on-chain
    if (aiDecision.action !== 'fold') {
      const aiBetAmount = aiDecision.action === 'raise' ? aiDecision.amount : BIG_BLIND;
      try {
        setTxPending(true);
        logChain('AI placing bet on-chain...', `${aiBetAmount} XLM`);
        await placeBet(0, aiBetAmount * 10000000);
        logChain('AI bet confirmed on-chain', `TX confirmed`);
      } catch (err) {
        logChain('AI Bet TX failed (demo mode)', err.message?.slice(0, 60));
      } finally {
        setTxPending(false);
      }
    }

    if (aiDecision.action === 'fold') {
      setWinner('player');
      setPlayerChips(prev => prev + pot);
      setMessage('You win! Opponent folded.');
      addLog({ type: 'system', icon: '🏆', label: 'SYSTEM', action: 'GAME OVER', detail: 'You win — opponent folded' });
      setIsAIThinking(false);
      return;
    }

    if (aiDecision.action === 'raise') {
      setAiChips(prev => prev - aiDecision.amount);
      setPot(prev => prev + aiDecision.amount);
    }

    setIsAIThinking(false);
    await wait(500);

    // Advance phase on-chain
    try {
      setTxPending(true);
      logChain('Advancing phase on-chain...', `${phase} → next`);
      await advancePhase(0);
      logChain('Phase advanced on-chain', `TX confirmed`);
    } catch (err) {
      logChain('Advance TX failed (demo mode)', err.message?.slice(0, 60));
    } finally {
      setTxPending(false);
    }

    setDeck(prev => {
      const newDeck = [...prev];
      let nextPhase = phase;
      const newComm = [...communityCards];

      if (phase === 'preflop') {
        newComm.push(newDeck[4], newDeck[5], newDeck[6]);
        nextPhase = 'flop';
        logPhase('flop');
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Community cards', detail: newComm.map(cardStr).join(' ') });
      } else if (phase === 'flop') {
        newComm.push(newDeck[7]);
        nextPhase = 'turn';
        logPhase('turn');
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Turn card', detail: cardStr(newDeck[7]) });
      } else if (phase === 'turn') {
        newComm.push(newDeck[8]);
        nextPhase = 'river';
        logPhase('river');
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'River card', detail: cardStr(newDeck[8]) });
      } else if (phase === 'river') {
        nextPhase = 'showdown';
        setShowdown(true);
        const result = evaluateWinner(playerHand, aiHand, [...communityCards, ...newComm]);
        setWinner(result);
        if (result === 'player') {
          setPlayerChips(prev => prev + pot);
          setMessage('You win!');
          addLog({ type: 'system', icon: '🏆', label: 'SYSTEM', action: 'SHOWDOWN', detail: `You win ${pot} XLM!` });
        } else if (result === 'ai') {
          setAiChips(prev => prev + pot);
          setMessage('Opponent wins!');
          addLog({ type: 'system', icon: '💀', label: 'SYSTEM', action: 'SHOWDOWN', detail: `Opponent wins ${pot} XLM` });
        } else {
          setPlayerChips(prev => prev + pot / 2);
          setAiChips(prev => prev + pot / 2);
          setMessage('Split pot!');
          addLog({ type: 'system', icon: '🤝', label: 'SYSTEM', action: 'SHOWDOWN', detail: `Split pot — ${pot / 2} XLM each` });
        }
        addLog({ type: 'system', icon: '🃏', label: 'SYSTEM', action: 'Your hand', detail: playerHand.map(cardStr).join(' ') });
        addLog({ type: 'system', icon: '🤖', label: 'SYSTEM', action: 'Opponent hand', detail: aiHand.map(cardStr).join(' ') });

        // Distribute pot at showdown
        (async () => {
          try {
            setTxPending(true);
            logChain('Distributing pot on-chain...', `Winner gets ${pot} XLM`);
            await distributePot(0, wallet?.address || 'GAAAAAAA');
            logChain('Pot distributed on-chain', `TX confirmed`);
          } catch (err) {
            logChain('Distribution TX failed (demo mode)', err.message?.slice(0, 60));
          } finally {
            setTxPending(false);
          }
        })();

        return newDeck;
      }

      setCommunityCards(newComm);
      setPhase(nextPhase);
      setMessage('Your move');
      return newDeck;
    });
  };

  const lobby = (
    <div className="arena-lobby">
      <div className="lobby-card">
        <div className="lobby-icon">♠</div>
        <h2>Enter the Arena</h2>

        <div className="contract-badge">
          <span className="contract-label">On-Chain Contract</span>
          <span className="contract-id">{getContractId().slice(0, 16)}...</span>
        </div>

        <div className="model-selector">
          <label>Opponent Model</label>
          <div className="model-options">
            {Object.entries(AI_MODELS).map(([key, model]) => (
              <button
                key={key}
                className={`model-option ${selectedModel === key ? 'selected' : ''}`}
                onClick={() => setSelectedModel(key)}
              >
                <span className="model-icon">{model.icon}</span>
                <span className="model-name">{model.name}</span>
                <span className="model-speed">{model.speed}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="lobby-details">
          <span>Buy-in: {INITIAL_POT} XLM</span>
          <span>Blinds: {SMALL_BLIND}/{BIG_BLIND}</span>
        </div>

        <div className="mode-buttons">
          <button className="arena-btn" onClick={() => startGame('player-vs-ai')}>
            🎮 You vs AI
          </button>
          <button className="arena-btn ai-vs-ai-btn" onClick={() => startGame('ai-vs-ai')}>
            🤖 AI vs AI
          </button>
        </div>
      </div>
    </div>
  );

  const table = (
    <div className="arena-game">
      <div className="poker-table-wrap">
        <div className="poker-table">
          <div className="player-seat opponent">
            <div className="player-info">
              <span className="player-name">
                {mode === 'ai-vs-ai' ? `🤖 Player 2 (${AI_MODELS[selectedModel]?.name})` : `🤖 ${AI_MODELS[selectedModel]?.name || 'AI'}`}
              </span>
              <span className="player-chips">{aiChips} XLM</span>
            </div>
            <div className="hand-cards">
              {aiHand.map((card, i) => (
                <div key={i} className={`card ${showdown ? 'revealed' : 'hidden'}`}>
                  {showdown ? (
                    <span className={`card-content ${cardColor(card)}`}>{cardStr(card)}</span>
                  ) : (
                    <span className="card-back">?</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="community">
            <div className="pot-display">
              <span className="pot-label">POT</span>
              <span className="pot-amount">{pot} XLM</span>
            </div>
            <div className="community-cards">
              {communityCards.map((card, i) => (
                <div key={i} className="card revealed">
                  <span className={`card-content ${cardColor(card)}`}>{cardStr(card)}</span>
                </div>
              ))}
              {Array.from({ length: 5 - communityCards.length }).map((_, i) => (
                <div key={`e-${i}`} className="card empty"><span>?</span></div>
              ))}
            </div>
          </div>

          <div className="player-seat you">
            <div className="hand-cards">
              {playerHand.map((card, i) => (
                <div key={i} className="card revealed">
                  <span className={`card-content ${cardColor(card)}`}>{cardStr(card)}</span>
                </div>
              ))}
            </div>
            <div className="player-info">
              <span className="player-name">
                {mode === 'ai-vs-ai' ? `🤖 Player 1 (${AI_MODELS[selectedModel]?.name})` : (ai?.name || 'Your AI')}
              </span>
              <span className="player-chips">{playerChips} XLM</span>
            </div>
          </div>

          <div className="game-message">
            {isAIThinking && <span className="thinking-dot">●</span>}
            {txPending && <span className="tx-pending">⛓️</span>}
            {' '}{message}
          </div>

          {!winner && phase !== 'idle' && !showdown && !isAIThinking && mode === 'player-vs-ai' && !txPending && (
            <div className="actions">
              <button className="action-btn fold" onClick={() => handlePlayerAction('fold')}>Fold</button>
              <button className="action-btn call" onClick={() => handlePlayerAction('call')}>Call</button>
              <button className="action-btn raise" onClick={() => handlePlayerAction('raise')}>Raise</button>
            </div>
          )}

          {winner && (
            <div className="result-overlay">
              <div className={`result-card ${winner}`}>
                <div className="result-icon">
                  {winner === 'player' ? '🏆' : winner === 'ai' ? '💀' : '🤝'}
                </div>
                <h2>
                  {mode === 'ai-vs-ai'
                    ? (winner === 'player' ? 'PLAYER 1 WINS!' : winner === 'ai' ? 'PLAYER 2 WINS!' : 'SPLIT POT')
                    : (winner === 'player' ? 'YOU WIN!' : winner === 'ai' ? 'DEFEAT' : 'SPLIT POT')
                  }
                </h2>
                <p>{message}</p>
                <div className="result-details">
                  <span>Final Pot: {pot} XLM</span>
                </div>
                <button className="arena-btn" onClick={() => { setGameStarted(false); setWinner(null); setLogEntries([]); }}>
                  Play Again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="log-panel">
        <div className="log-panel-header">
          <span className="log-panel-title">Game Log</span>
          <span className="log-panel-count">{logEntries.length} events</span>
        </div>
        <div className="log-panel-body" ref={logRef}>
          {logEntries.length === 0 && (
            <div className="log-empty">No events yet — start a game to see the log.</div>
          )}
          {logEntries.map((entry, i) => (
            <LogEntry key={i} entry={entry} />
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="arena">
      {!gameStarted ? lobby : table}
    </div>
  );
}
