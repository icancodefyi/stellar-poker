import { useState, useEffect, useRef } from 'react';
import { getAIDecision } from '../../lib/aiEngine';
import { AI_MODELS } from '../../lib/aiConfig';
import { recordResult, getContractId } from '../../lib/stellar';
import { getMaxPlayers, getInitialBalance, getSmallBlind, getBigBlind, createDeck, cardStr, cardColor, evaluateHand } from '../../lib/pokerUtils';
import './Arena.css';

const MAX_PLAYERS = getMaxPlayers();
const INITIAL = getInitialBalance();
const SB = getSmallBlind();
const BB = getBigBlind();
const BUY_IN = 50;

const SEAT_POS = [
  { top: '5%', left: '50%' },
  { top: '25%', left: '5%' },
  { top: '60%', left: '5%' },
  { top: '80%', left: '50%' },
  { top: '60%', left: '88%' },
  { top: '25%', left: '88%' },
];

const wait = (ms) => new Promise(r => setTimeout(r, ms));

export default function Arena({ agents, wallet }) {
  const [gameRunning, setGameRunning] = useState(false);
  const [deck, setDeck] = useState([]);
  const [hands, setHands] = useState({});
  const [community, setCommunity] = useState([]);
  const [pot, setPot] = useState(0);
  const [chips, setChips] = useState({});
  const [phase, setPhase] = useState('idle');
  const [activePlayers, setActivePlayers] = useState({});
  const [message, setMessage] = useState('');
  const [showHands, setShowHands] = useState(false);
  const [winnerId, setWinnerId] = useState(null);
  const [isThinking, setIsThinking] = useState(false);
  const [settling, setSettling] = useState(false);
  const [logEntries, setLogEntries] = useState([]);
  const [settleResult, setSettleResult] = useState(null);
  const [gameCount, setGameCount] = useState(0);
  const logRef = useRef(null);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logEntries]);

  const addLog = (entry) => {
    setLogEntries(prev => [...prev, { ...entry, ts: Date.now() }]);
  };

  const logAI = (idx, action, detail, timing) => {
    const modelId = agents[idx]?.model || 'gemma';
    addLog({
      type: 'ai',
      icon: AI_MODELS[modelId]?.icon || '🤖',
      label: agents[idx]?.name || `Seat ${idx + 1}`,
      action: action.toUpperCase(),
      detail,
      timing,
    });
  };

  const logSystem = (action, detail) => addLog({
    type: 'system', icon: '🎯', label: 'SYSTEM', action, detail,
  });

  const logSettle = (action, detail) => addLog({
    type: 'system', icon: '⛓️', label: 'BLOCKCHAIN', action, detail,
  });

  const getOnChainAgentId = (idx) => {
    const a = agents[idx];
    return a?.agentId != null ? a.agentId : null;
  };

  const isReal = (idx) => wallet && getOnChainAgentId(idx) != null;

  const startGame = async () => {
    if (agents.length < 2) { setMessage('Need at least 2 AI agents'); return; }

    const newDeck = createDeck();
    const newHands = {};
    const initialActive = {};
    const initialChips = {};
    for (let i = 0; i < agents.length; i++) {
      newHands[i] = [newDeck[i * 2], newDeck[i * 2 + 1]];
      initialActive[i] = true;
      initialChips[i] = INITIAL;
    }

    setDeck(newDeck);
    setHands(newHands);
    setCommunity([]);
    setPot(0);
    setChips(initialChips);
    setActivePlayers(initialActive);
    setPhase('preflop');
    setShowHands(false);
    setWinnerId(null);
    setSettleResult(null);
    setGameRunning(true);

    logSystem('Match started', `${agents.length} players · Buy-in: ${BUY_IN} XLM each`);
    for (let i = 0; i < agents.length; i++) {
      const marker = isReal(i) ? ' (on-chain)' : ' (demo)';
      logAI(i, 'DEALT', `${cardStr(newHands[i][0])} ${cardStr(newHands[i][1])}${marker}`, null);
    }

    addLog({ type: 'phase', icon: '🃏', label: 'PHASE', action: 'PREFLOP' });
    setTimeout(() => runHand(newDeck, newHands, [], 0, initialChips, initialActive, 'preflop'), 1000);
  };

  const runHand = async (currentDeck, currentHands, currentComm, currentPot, currentChips, currentActive, phaseName) => {
    const active = { ...currentActive };
    const chips = { ...currentChips };
    let pot = currentPot;
    let comm = [...currentComm];
    let ph = phaseName;
    let deckIdx = 12;

    // Post blinds
    if (ph === 'preflop') {
      const bbIdx = 0, sbIdx = 1;
      const bbAmt = Math.min(BB, chips[bbIdx] || 0);
      const sbAmt = Math.min(SB, chips[sbIdx] || 0);
      chips[bbIdx] = (chips[bbIdx] || 0) - bbAmt;
      chips[sbIdx] = (chips[sbIdx] || 0) - sbAmt;
      pot += bbAmt + sbAmt;
      logSystem('BLINDS', `BB: ${bbAmt} (${agents[bbIdx]?.name}) · SB: ${sbAmt} (${agents[sbIdx]?.name})`);
    }

    // Betting round
    for (let i = 0; i < agents.length; i++) {
      if (!active[i] || ph === 'over') break;
      const name = agents[i]?.name || `Seat ${i + 1}`;
      setIsThinking(true);
      setMessage(`${name} thinking...`);

      const decision = await getAIDecision(
        agents[i]?.model || 'gemma',
        currentHands[i],
        comm,
        pot,
        chips[0] || 0,
        chips[i] || 0,
        ph,
        null
      );

      if (decision.action === 'fold') {
        active[i] = false;
        logAI(i, decision.action, decision.action === 'raise' ? `+${decision.amount}` : '', decision.latencyMs);
        logSystem('FOLD', `${name} folded`);

        const remaining = Object.values(active).filter(Boolean).length;
        if (remaining <= 1) {
          const last = Object.entries(active).find(([_, v]) => v);
          if (last) {
            const winner = parseInt(last[0]);
            chips[winner] = (chips[winner] || 0) + pot;
            setWinnerId(winner);
            setShowHands(true);
            setChips(chips);
            setPhase('over');
            setIsThinking(false);
            setMessage(`${agents[winner]?.name} wins — all others folded!`);
            await settleHand(winner, []);
            return;
          }
        }
        continue;
      }

      if (decision.action === 'raise' || decision.action === 'call') {
        const betAmt = decision.action === 'raise' ? Math.min(decision.amount, chips[i] || 0) : Math.min(BB, chips[i] || 0);
        chips[i] = (chips[i] || 0) - betAmt;
        pot += betAmt;
        logAI(i, decision.action, `${betAmt} XLM`, decision.latencyMs);
      }
      setChips({ ...chips });
      setPot(pot);
      await wait(200);
    }

    setIsThinking(false);
    setMessage('Dealing...');

    // Advance
    let nextPhase = ph;
    if (ph === 'preflop') { comm = [currentDeck[deckIdx++], currentDeck[deckIdx++], currentDeck[deckIdx++]]; nextPhase = 'flop'; }
    else if (ph === 'flop') { comm.push(currentDeck[deckIdx++]); nextPhase = 'turn'; }
    else if (ph === 'turn') { comm.push(currentDeck[deckIdx++]); nextPhase = 'river'; }
    else if (ph === 'river') { nextPhase = 'showdown'; }

    setCommunity(comm);
    setPhase(nextPhase);
    addLog({ type: 'phase', icon: '🃏', label: 'PHASE', action: nextPhase.toUpperCase() });

    if (nextPhase === 'showdown') {
      setShowHands(true);
      let bestIdx = -1, bestScore = -1;
      const losers = [];
      for (let i = 0; i < agents.length; i++) {
        if (!active[i]) continue;
        const ev = evaluateHand(currentHands[i], comm);
        const total = ev.score + (ev.flush ? 100 : 0) + (ev.quads * 50) + (ev.trips * 30) + (ev.pairs * 10);
        if (total > bestScore) { bestScore = total; bestIdx = i; }
      }

      if (bestIdx >= 0) {
        for (let i = 0; i < agents.length; i++) {
          if (active[i] && i !== bestIdx) losers.push(i);
        }
        chips[bestIdx] = (chips[bestIdx] || 0) + pot;
        setWinnerId(bestIdx);
        setChips({ ...chips });
        setMessage(`${agents[bestIdx]?.name} wins ${pot} XLM!`);

        logSystem('SHOWDOWN', `Winner: ${agents[bestIdx]?.name} takes ${pot} XLM`);
        for (let i = 0; i < agents.length; i++) {
          if (active[i]) {
            logSystem('HAND', `${agents[i]?.name}: ${cardStr(currentHands[i][0])} ${cardStr(currentHands[i][1])}`);
          }
        }

        await settleHand(bestIdx, losers);
      }
      setPhase('over');
    } else {
      setTimeout(() => runHand(currentDeck, currentHands, comm, pot, chips, active, nextPhase), 1000);
    }
  };

  const settleHand = async (winner, losers) => {
    logSettle('Settling hand on-chain...', '');
    for (const idx of [winner, ...losers]) {
      if (!isReal(idx)) continue;
      const won = idx === winner;
      const delta = won ? BUY_IN : -BUY_IN;
      const agentId = getOnChainAgentId(idx);
      try {
        setSettling(true);
        const result = await recordResult(agentId, delta * 10000000, won);
        setSettleResult({ agent: agents[idx]?.name, delta, won, hash: result.hash });
        logSettle(won ? 'WINNER' : 'LOSER', `${agents[idx]?.name}: ${won ? '+' : ''}${delta} XLM · TX: ${result.hash?.slice(0, 16)}...`);
        setGameCount(prev => prev + 1);
      } catch (err) {
        logSettle('FAILED', `Agent ${agentId}: ${err.message?.slice(0, 60)}`);
      } finally {
        setSettling(false);
      }
    }
  };

  const playAgain = () => {
    setGameRunning(false);
  };

  if (!gameRunning) {
    return (
      <div className="arena-lobby">
        <div className="lobby-card">
          <div className="lobby-icon">♠</div>
          <h2>AI Poker Arena</h2>
          <div className="contract-badge">
            <span className="contract-label">On-Chain Contract</span>
            <span className="contract-id">{getContractId().slice(0, 16)}...</span>
          </div>
          <div className="lobby-details">
            <span>Buy-in: {BUY_IN} XLM/hand</span>
            <span>Blinds: {SB}/{BB}</span>
            <span>Players: {agents.length} / {MAX_PLAYERS}</span>
          </div>
          {settleResult && (
            <div className="settle-badge">
              <span className="settle-label">Last Settlement</span>
              <span className="settle-detail">
                {settleResult.agent}: {settleResult.won ? '+' : ''}{settleResult.delta} XLM
              </span>
              <span className="settle-tx">TX: {settleResult.hash?.slice(0, 16)}...</span>
            </div>
          )}
          <button className="arena-btn" onClick={startGame}>
            {gameCount > 0 ? 'Play Another Hand' : 'Start 6-Player Match'}
          </button>
          {message && <div className="game-message">{message}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="arena-game">
      <div className="poker-table-wrap">
        <div className="poker-table-6max">
          {agents.map((agent, idx) => {
            const seat = SEAT_POS[idx] || { top: '50%', left: '50%' };
            const isActive = activePlayers[idx];
            const isWinner = winnerId === idx;
            return (
              <div key={idx}
                className={`player-seat-6 ${!isActive ? 'folded' : ''} ${isWinner ? 'winner' : ''}`}
                style={{ top: seat.top, left: seat.left }}
              >
                <div className="seat-info">
                  <span className="seat-label">
                    {agent.name || `Seat ${idx + 1}`}
                  </span>
                  <span className="seat-chips">{chips[idx] || 0} XLM</span>
                  <span className="agent-id">{isReal(idx) ? '⛓️ on-chain' : '💻 demo'}</span>
                </div>
                <div className="seat-cards">
                  {hands[idx]?.map((card, ci) => (
                    <div key={ci} className={`card ${showHands ? 'revealed' : 'hidden'}`}>
                      <span className={`card-content ${cardColor(card)}`}>
                        {showHands ? cardStr(card) : '?'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="community-6max">
            <div className="pot-display-6">
              <span className="pot-label">POT</span>
              <span className="pot-amount">{pot} XLM</span>
            </div>
            <div className="community-cards-6">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className={`card ${community[i] ? 'revealed' : 'empty'}`}>
                  {community[i] ? (
                    <span className={`card-content ${cardColor(community[i])}`}>{cardStr(community[i])}</span>
                  ) : <span className="card-back">?</span>}
                </div>
              ))}
            </div>
            <div className="game-status">
              {isThinking && <span className="thinking-dot">●</span>}
              {settling && <span className="tx-pending">⛓</span>}
              {' '}{message}
            </div>
          </div>
        </div>
        {phase === 'over' && (
          <div className="arena-actions">
            <button className="action-btn call" onClick={playAgain}>Play Again</button>
          </div>
        )}
      </div>

      <div className="log-panel">
        <div className="log-panel-header">
          <span className="log-panel-title">Game Log</span>
          <span className="log-panel-count">{logEntries.length}</span>
        </div>
        <div className="log-panel-body" ref={logRef}>
          {logEntries.length === 0 && (
            <div className="log-empty">No events yet — start a game to see the log.</div>
          )}
          {logEntries.map((entry, i) => (
            <div key={i} className={`log-entry log-${entry.type}`}>
              <span className="log-time">{new Date(entry.ts).toLocaleTimeString()}</span>
              <span className={`log-badge log-badge-${entry.type}`}>{entry.icon}</span>
              <div className="log-body">
                <div className="log-label">{entry.label}</div>
                <div className="log-action">{entry.action}</div>
                {entry.detail && <div className="log-detail">{entry.detail}</div>}
                {entry.timing != null && <div className="log-timing">{entry.timing}ms</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
