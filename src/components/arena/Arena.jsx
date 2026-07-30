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
  const [lastAction, setLastAction] = useState(null);
  const [dealPhase, setDealPhase] = useState(null);
  const [commAnim, setCommAnim] = useState([]);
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

  const flashAction = (idx, action, amount) => {
    setLastAction({ idx, action, amount });
    setTimeout(() => setLastAction(null), 1400);
  };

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
    setCommAnim([]);

    logSystem('Match started', `${agents.length} players · Buy-in: ${BUY_IN} XLM each`);

    setDealPhase('dealing');
    for (let i = 0; i < agents.length; i++) {
      const marker = isReal(i) ? ' (on-chain)' : ' (demo)';
      logAI(i, 'DEALT', `${cardStr(newHands[i][0])} ${cardStr(newHands[i][1])}${marker}`, null);
      await wait(300);
    }
    setDealPhase(null);

    addLog({ type: 'phase', icon: '🃏', label: 'PHASE', action: 'PREFLOP' });
    await wait(600);
    runHand(newDeck, newHands, [], 0, initialChips, initialActive, 'preflop');
  };

  const runHand = async (currentDeck, currentHands, currentComm, currentPot, currentChips, currentActive, phaseName) => {
    const active = { ...currentActive };
    const chips = { ...currentChips };
    let pot = currentPot;
    let comm = [...currentComm];
    let ph = phaseName;
    let deckIdx = 12;

    if (ph === 'preflop') {
      const bbIdx = 0, sbIdx = 1;
      const bbAmt = Math.min(BB, chips[bbIdx] || 0);
      const sbAmt = Math.min(SB, chips[sbIdx] || 0);
      chips[bbIdx] = (chips[bbIdx] || 0) - bbAmt;
      chips[sbIdx] = (chips[sbIdx] || 0) - sbAmt;
      pot += bbAmt + sbAmt;
      setChips({ ...chips });
      setPot(pot);
      flashAction(bbIdx, 'BB', bbAmt);
      await wait(400);
      flashAction(sbIdx, 'SB', sbAmt);
      await wait(400);
      logSystem('BLINDS', `BB: ${bbAmt} (${agents[bbIdx]?.name}) · SB: ${sbAmt} (${agents[sbIdx]?.name})`);
    }

    await wait(600);

    for (let i = 0; i < agents.length; i++) {
      if (!active[i] || ph === 'over') break;
      setIsThinking(true);
      const name = agents[i]?.name || `Seat ${i + 1}`;
      setMessage(`${name} thinking...`);
      await wait(400);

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

      setIsThinking(false);

      if (decision.action === 'fold') {
        active[i] = false;
        setActivePlayers({ ...active });
        flashAction(i, 'FOLD', 0);
        logAI(i, decision.action, '', decision.latencyMs);
        logSystem('FOLD', `${name} folded`);
        await wait(600);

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
            setMessage(`${agents[winner]?.name} wins — all others folded!`);
            logSystem('WIN', `${agents[winner]?.name} takes pot (${pot} XLM)`);
            await wait(1200);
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
        setChips({ ...chips });
        setPot(pot);
        flashAction(i, decision.action === 'raise' ? 'RAISE' : 'CALL', betAmt);
        logAI(i, decision.action, `${betAmt} XLM`, decision.latencyMs);
        await wait(800);
      }
      setChips({ ...chips });
      setPot(pot);
    }

    setIsThinking(false);
    setMessage('Dealing community cards...');
    await wait(500);

    let nextPhase = ph;
    if (ph === 'preflop') {
      const cards = [currentDeck[deckIdx++], currentDeck[deckIdx++], currentDeck[deckIdx++]];
      comm = cards;
      nextPhase = 'flop';
      for (let ci = 0; ci < cards.length; ci++) {
        await wait(400);
        setCommAnim(prev => [...prev, ci]);
        setCommunity([...comm.slice(0, ci + 1)]);
      }
    } else if (ph === 'flop') {
      const card = currentDeck[deckIdx++];
      comm.push(card);
      nextPhase = 'turn';
      await wait(400);
      setCommAnim(prev => [...prev, comm.length - 1]);
      setCommunity([...comm]);
    } else if (ph === 'turn') {
      const card = currentDeck[deckIdx++];
      comm.push(card);
      nextPhase = 'river';
      await wait(400);
      setCommAnim(prev => [...prev, comm.length - 1]);
      setCommunity([...comm]);
    } else if (ph === 'river') {
      nextPhase = 'showdown';
    }

    setPhase(nextPhase);
    addLog({ type: 'phase', icon: '🃏', label: 'PHASE', action: nextPhase.toUpperCase() });

    if (nextPhase === 'showdown') {
      await wait(800);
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

        await wait(1500);
        await settleHand(bestIdx, losers);
      }
      setPhase('over');
    } else {
      await wait(600);
      setTimeout(() => runHand(currentDeck, currentHands, comm, pot, chips, active, nextPhase), 200);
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
    setLastAction(null);
    setDealPhase(null);
    setCommAnim([]);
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

  const handRankName = (cards, comm) => {
    const ev = evaluateHand(cards, comm);
    if (ev.quads) return 'Four of a Kind';
    if (ev.trips && ev.pairs >= 2) return 'Full House';
    if (ev.flush) return 'Flush';
    if (ev.trips) return 'Three of a Kind';
    if (ev.pairs >= 2) return 'Two Pair';
    if (ev.pairs === 1) return 'One Pair';
    return 'High Card';
  };

  return (
    <div className="arena-game">
      <div className="poker-table-wrap">
        <div className="poker-table-6max">
          {agents.map((agent, idx) => {
            const seat = SEAT_POS[idx];
            const isActive = activePlayers[idx];
            const isWinner = winnerId === idx;
            const hasAction = lastAction?.idx === idx;
            return (
              <div key={idx}
                className={`player-seat-6 ${!isActive ? 'folded' : ''} ${isWinner ? 'winner' : ''}`}
                style={{ top: seat.top, left: seat.left }}
              >
                <div className={`seat-info ${hasAction ? 'seat-acting' : ''}`}>
                  <span className="seat-label">
                    {agent.name || `Seat ${idx + 1}`}
                  </span>
                  <span className="seat-chips">{chips[idx] || 0} XLM</span>
                  <span className="agent-id">{isReal(idx) ? '⛓️ on-chain' : '💻 demo'}</span>
                </div>
                {hasAction && (
                  <div className={`action-label action-${lastAction.action?.toLowerCase()}`}>
                    <span className="action-text">{lastAction.action}</span>
                    {lastAction.amount > 0 && <span className="action-amount">{lastAction.amount} XLM</span>}
                  </div>
                )}
                <div className="seat-cards">
                  {hands[idx]?.map((card, ci) => (
                    <div key={ci}
                      className={`card ${dealPhase === 'dealing' ? 'dealing' : ''} ${showHands || (isWinner && phase === 'over') ? 'revealed' : 'hidden'}`}
                      style={{ animationDelay: `${(idx * 2 + ci) * 100}ms` }}
                    >
                      <span className={`card-content ${cardColor(card)}`}>
                        {showHands || (isWinner && phase === 'over') ? cardStr(card) : '?'}
                      </span>
                    </div>
                  ))}
                  {isWinner && phase === 'over' && (
                    <div className="crown">👑</div>
                  )}
                </div>
              </div>
            );
          })}

          <div className="community-6max">
            <div className={`pot-display-6 ${phase === 'over' ? 'pot-winner' : pot > 0 ? 'pot-active' : ''}`}>
              <span className="pot-label">POT</span>
              <span className={`pot-amount ${pot > 0 ? 'pot-pulse' : ''}`}>{pot} XLM</span>
            </div>
            <div className="community-cards-6">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i}
                  className={`card ${community[i] ? 'revealed' : 'empty'} ${commAnim.includes(i) ? 'card-flip-in' : ''}`}
                  style={{ animationDelay: `${i * 150}ms` }}
                >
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

          {phase === 'over' && (
            <div className="winner-overlay">
              <div className="winner-crown">👑</div>
              <div className="winner-text">
                <span className="winner-name">{agents[winnerId]?.name}</span>
                <span className="winner-prize">+{pot} XLM</span>
              </div>
            </div>
          )}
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
