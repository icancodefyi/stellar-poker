import { useState, useEffect, useRef, useCallback } from 'react';
import { getAIDecision } from '../../lib/aiEngine';
import { createDeck, cardStr, cardColor, evaluateHand, compareHands } from '../../lib/pokerUtils';
import { AI_MODELS } from '../../lib/aiConfig';
import { recordResult } from '../../lib/stellar';
import './Arena.css';

const INITIAL_CHIPS = 100;
const SB = 5;
const BB = 10;

const DEFAULT_AGENTS = [
  { name: 'The Shark',  model: 'llama', icon: '🦈', archetype: 'Aggressive' },
  { name: 'The Rock',   model: 'gpt',   icon: '🪨', archetype: 'Tight' },
  { name: 'The Bluffer', model: 'gemma', icon: '🎭', archetype: 'Bluffer' },
  { name: 'The Math',   model: 'gemma', icon: '🧮', archetype: 'Calculated' },
  { name: 'The Maniac', model: 'llama', icon: '🔥', archetype: 'Maniac' },
  { name: 'The Nit',    model: 'gpt',   icon: '🎯', archetype: 'Nit' },
];

const SEAT_POS = [
  { top: '6%',  left: '50%' },
  { top: '22%', left: '7%' },
  { top: '58%', left: '7%' },
  { top: '82%', left: '50%' },
  { top: '58%', left: '88%' },
  { top: '22%', left: '88%' },
];

const wait = (ms) => new Promise(r => setTimeout(r, ms));

export default function AISpectate({ customAgents = [], wallet = null }) {
  const AGENTS = customAgents.length > 0
    ? DEFAULT_AGENTS.slice(0, DEFAULT_AGENTS.length - customAgents.length).concat(
        customAgents.map(a => ({ name: a.name, model: a.model, icon: '🤖', archetype: a.archetypeName || a.archetype, agentId: a.agentId }))
      )
    : DEFAULT_AGENTS;
  const [gameState, setGameState] = useState('idle');
  const [phase, setPhase] = useState(null);
  const [hands, setHands] = useState({});
  const [community, setCommunity] = useState([]);
  const [pot, setPot] = useState(0);
  const [chips, setChips] = useState({});
  const [active, setActive] = useState({});
  const [message, setMessage] = useState('');
  const [showCards, setShowCards] = useState(false);
  const [winner, setWinner] = useState(null);
  const [handNum, setHandNum] = useState(0);
  const [lastAction, setLastAction] = useState(null);
  const [commAnim, setCommAnim] = useState([]);
  const [dealAnim, setDealAnim] = useState(null);
  const [log, setLog] = useState([]);
  const [scores, setScores] = useState(AGENTS.map(() => 0));
  const logRef = useRef(null);
  const running = useRef(false);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  const addLog = (type, icon, label, action, detail) => {
    setLog(prev => [...prev, { type, icon, label, action, detail, ts: Date.now() }]);
  };

  const startGame = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setHandNum(h => h + 1);
    setShowCards(false);
    setWinner(null);
    setLastAction(null);
    setCommAnim([]);
    setCommunity([]);
    setPhase('preflop');
    setGameState('playing');

    const deck = createDeck();
    const newHands = {};
    const initialActive = {};
    const initialChips = {};
    let startingChips = INITIAL_CHIPS;

    if (Object.keys(chips).length > 0) {
      for (let i = 0; i < AGENTS.length; i++) {
        initialChips[i] = chips[i] || 0;
      }
    } else {
      for (let i = 0; i < AGENTS.length; i++) {
        initialChips[i] = INITIAL_CHIPS;
      }
    }

    for (let i = 0; i < AGENTS.length; i++) {
      newHands[i] = [deck[i * 2], deck[i * 2 + 1]];
      initialActive[i] = initialChips[i] > 0;
    }

    setHands(newHands);
    setChips(initialChips);
    setActive(initialActive);

    addLog('system', '♠', 'TABLE', `Hand #${handNum + 1}`, `${AGENTS.length} players`);

    setDealAnim('dealing');
    for (let i = 0; i < AGENTS.length; i++) {
      await wait(200);
    }
    setDealAnim(null);

    await playHand(deck, newHands, initialChips, initialActive);
    running.current = false;
  }, [handNum, chips]);

  const playHand = async (deck, handData, chipData, activeData) => {
    let curChips = { ...chipData };
    let curActive = { ...activeData };
    let curPot = 0;
    let curCommunity = [];
    let deckIdx = 12;
    let ph = 'preflop';

    const activePlayers = Object.keys(curActive).filter(i => curActive[i]);
    if (activePlayers.length < 2) return;

    const bbIdx = parseInt(activePlayers[0]);
    const sbIdx = parseInt(activePlayers[1] || activePlayers[0]);
    const bbAmt = Math.min(BB, curChips[bbIdx] || 0);
    const sbAmt = Math.min(SB, curChips[sbIdx] || 0);

    curChips[bbIdx] = (curChips[bbIdx] || 0) - bbAmt;
    curChips[sbIdx] = (curChips[sbIdx] || 0) - sbAmt;
    curPot += bbAmt + sbAmt;
    setChips({ ...curChips });
    setPot(curPot);
    flashAction(bbIdx, 'BB', bbAmt);
    await wait(300);
    flashAction(sbIdx, 'SB', sbAmt);
    await wait(400);
    setLastAction(null);
    addLog('system', '💰', 'BLINDS', `BB ${bbAmt} (${AGENTS[bbIdx].name})`, `SB ${sbAmt} (${AGENTS[sbIdx].name})`);

    let allIn = {};
    let bets = {};
    for (const i of activePlayers) bets[i] = 0;
    bets[bbIdx] = bbAmt;
    bets[sbIdx] = sbAmt;
    let currentBet = BB;

    for (let round = 0; round < 4; round++) {
      if (ph === 'over') break;
      const phasePlayers = Object.keys(curActive).filter(i => curActive[i] && !allIn[i]);

      if (phasePlayers.length <= 1) {
        const last = phasePlayers[0];
        if (last) {
          curChips[last] = (curChips[last] || 0) + curPot;
          const wIdx = parseInt(last);
          setChips({ ...curChips });
          setWinner(wIdx);
          setMessage(`${AGENTS[wIdx].name} wins — all others folded`);
          addLog('system', '🏆', 'WINNER', AGENTS[wIdx].name, `${curPot} chips`);
          await wait(1500);
          setShowCards(true);
          setPhase('over');
          await wait(1000);
          endHand(wIdx, null, curChips);
          return;
        }
      }

      for (let i = 0; i < phasePlayers.length; i++) {
        const idx = parseInt(phasePlayers[i]);
        if (!curActive[idx] || allIn[idx]) continue;

        const decision = await getAIDecision(
          AGENTS[idx].model,
          handData[idx],
          curCommunity,
          curPot,
          curChips[0] || 0,
          curChips[idx] || 0,
          ph,
          currentBet
        );

        if (decision.action === 'fold') {
          curActive[idx] = false;
          setActive({ ...curActive });
          flashAction(idx, 'FOLD', 0);
          addLog('ai', AGENTS[idx].icon, AGENTS[idx].name, 'FOLD', '');
          await wait(400);

          const remaining = Object.values(curActive).filter(Boolean).length;
          if (remaining <= 1) {
            const last = Object.entries(curActive).find(([_, v]) => v);
            if (last) {
              const wIdx = parseInt(last[0]);
              curChips[wIdx] = (curChips[wIdx] || 0) + curPot;
              setChips({ ...curChips });
              setWinner(wIdx);
              setMessage(`${AGENTS[wIdx].name} wins — all others folded`);
              await wait(1500);
              setShowCards(true);
              setPhase('over');
              await wait(1000);
              endHand(wIdx, null, curChips);
              return;
            }
          }
          continue;
        }

        const betAmt = decision.action === 'raise'
          ? Math.min(decision.amount, curChips[idx] || 0)
          : Math.min(currentBet - (bets[idx] || 0), curChips[idx] || 0);

        if (betAmt > 0) {
          curChips[idx] = (curChips[idx] || 0) - betAmt;
          bets[idx] = (bets[idx] || 0) + betAmt;
          curPot += betAmt;
          setChips({ ...curChips });
          setPot(curPot);
          flashAction(idx, decision.action === 'raise' ? 'RAISE' : 'CALL', betAmt);
          addLog('ai', AGENTS[idx].icon, AGENTS[idx].name, decision.action === 'raise' ? `RAISE ${betAmt}` : `CALL ${betAmt}`, '');
          await wait(500);
          if (curChips[idx] <= 0) allIn[idx] = true;
        } else {
          flashAction(idx, 'CHECK', 0);
          addLog('ai', AGENTS[idx].icon, AGENTS[idx].name, 'CHECK', '');
          await wait(300);
        }
      }

      if (ph === 'preflop') {
        const cards = [deck[deckIdx++], deck[deckIdx++], deck[deckIdx++]];
        curCommunity = cards;
        ph = 'flop';
        for (let ci = 0; ci < cards.length; ci++) {
          await wait(350);
          setCommAnim(prev => [...prev, ci]);
          setCommunity([...curCommunity.slice(0, ci + 1)]);
        }
        await wait(300);
        setPhase('flop');
        addLog('system', '🃏', 'TABLE', 'FLOP', cards.map(cardStr).join(' '));
      } else if (ph === 'flop') {
        const card = deck[deckIdx++];
        curCommunity.push(card);
        ph = 'turn';
        await wait(350);
        setCommAnim(prev => [...prev, curCommunity.length - 1]);
        setCommunity([...curCommunity]);
        await wait(300);
        setPhase('turn');
        addLog('system', '🃏', 'TABLE', 'TURN', cardStr(card));
      } else if (ph === 'turn') {
        const card = deck[deckIdx++];
        curCommunity.push(card);
        ph = 'river';
        await wait(350);
        setCommAnim(prev => [...prev, curCommunity.length - 1]);
        setCommunity([...curCommunity]);
        await wait(300);
        setPhase('river');
        addLog('system', '🃏', 'TABLE', 'RIVER', cardStr(card));
      } else if (ph === 'river') {
        ph = 'showdown';
        break;
      }

      currentBet = 0;
      for (const i of activePlayers) bets[i] = 0;
      await wait(500);
    }

    await doShowdown(handData, curCommunity, curPot, curChips, curActive);
  };

  const doShowdown = async (handData, community, pot, chipData, activeData) => {
    setShowCards(true);
    setPhase('showdown');
    setMessage('Showdown!');
    await wait(800);

    let bestIdx = -1, bestScore = -1;
    const active = Object.keys(activeData).filter(i => activeData[i]);
    const handsLog = [];

    for (const i of active) {
      const idx = parseInt(i);
      if (!handData[idx]) continue;
      const ev = evaluateHand(handData[idx], community);
      const total = ev.score + (ev.flush ? 100 : 0) + (ev.quads ? 200 : 0) + (ev.trips ? 50 : 0) + (ev.pairs * 10);
      if (total > bestScore) { bestScore = total; bestIdx = idx; }
      handsLog.push(`${AGENTS[idx].name}: ${cardStr(handData[idx][0])} ${cardStr(handData[idx][1])}`);
    }

    addLog('system', '🃏', 'TABLE', 'SHOWDOWN', handsLog.join(' · '));

    if (bestIdx >= 0) {
      chipData[bestIdx] = (chipData[bestIdx] || 0) + pot;
      setChips({ ...chipData });
      setWinner(bestIdx);
      setMessage(`${AGENTS[bestIdx].name} wins ${pot} chips!`);
      addLog('system', '🏆', 'WINNER', AGENTS[bestIdx].name, `${pot} chips — ${AGENTS[bestIdx].archetype} style`);
      await wait(2000);
    }

    setPhase('over');
    endHand(bestIdx, community, chipData);
  };

  const endHand = (winnerIdx, community, chipData) => {
    if (winnerIdx != null) {
      setScores(prev => {
        const next = [...prev];
        next[winnerIdx]++;
        return next;
      });
      const winner = AGENTS[winnerIdx];
      if (wallet && winner?.agentId) {
        recordResult(winner.agentId, pot - INITIAL_CHIPS, true).catch(() => {});
      }
    }

    const busted = Object.keys(chipData).filter(i => chipData[i] <= 0);
    if (busted.length > 0) {
      for (const i of busted) {
        addLog('system', '💀', 'BUST', AGENTS[parseInt(i)].name, 'Eliminated!');
      }
    }

    const remaining = Object.keys(chipData).filter(i => chipData[i] > 0);
    if (remaining.length <= 1) {
      setGameState('gameover');
      if (remaining.length === 1) {
        addLog('system', '🏆', 'CHAMPION', AGENTS[parseInt(remaining[0])].name, 'Wins the tournament!');
      }
    }
  };

  const flashAction = (idx, action, amount) => {
    setLastAction({ idx, action, amount });
    setTimeout(() => setLastAction(null), 1200);
  };

  const nextHand = () => {
    setShowCards(false);
    setWinner(null);
    setCommunity([]);
    setPot(0);
    setLastAction(null);
    setCommAnim([]);
    setPhase(null);
    setGameState('idle');
    setTimeout(() => startGame(), 300);
  };

  const resetAll = () => {
    setChips({});
    setScores(AGENTS.map(() => 0));
    setLog([]);
    setHandNum(0);
    setGameState('idle');
  };

  if (gameState === 'idle') {
    const hasChips = Object.values(chips).some(v => v > 0);
    const eliminated = Object.keys(chips).filter(i => chips[i] <= 0).length;

    return (
      <div className="arena-lobby">
        <div className="lobby-card">
          <div className="lobby-icon">♠</div>
          <h2>AI Arena</h2>
          <p className="lobby-subtitle">6 AI agents battle — sit back and watch</p>
          <div className="ai-roster">
            {AGENTS.map((a, i) => (
              <div key={i} className="roster-item">
                <span className="roster-icon">{a.icon}</span>
                <span className="roster-name">{a.name}</span>
                <span className="roster-model">{AI_MODELS[a.model]?.icon}</span>
              </div>
            ))}
          </div>
          <div className="lobby-details">
            <span>Buy-in: {INITIAL_CHIPS} chips</span>
            <span>Blinds: {SB}/{BB}</span>
            <span>Players: {AGENTS.length}</span>
          </div>
          <button className="arena-btn" onClick={startGame}>
            {hasChips ? 'Next Hand' : 'Start Tournament'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="arena-game">
      <div className="poker-table-6max">
        {AGENTS.map((agent, idx) => {
          const isActive = active[idx];
          const isWinner = winner === idx;
          const hasAction = lastAction?.idx === idx;
          return (
            <div key={idx} className={`player-seat-6 ${!isActive ? 'folded' : ''} ${isWinner ? 'winner' : ''}`}
              style={{ top: SEAT_POS[idx].top, left: SEAT_POS[idx].left }}
            >
              <div className={`seat-info ${hasAction ? 'seat-acting' : ''}`}>
                <span className="seat-label">{agent.icon} {agent.name}</span>
                <span className="seat-chips">{chips[idx] || 0}</span>
                <span className="seat-record">Won: {scores[idx]}</span>
              </div>
              {hasAction && (
                <div className={`action-label action-${lastAction.action.toLowerCase()}`}>
                  <span className="action-text">{lastAction.action}</span>
                  {lastAction.amount > 0 && <span className="action-amount">{lastAction.amount}</span>}
                </div>
              )}
              <div className="seat-cards">
                {hands[idx]?.map((card, ci) => (
                  <div key={ci} className={`card ${dealAnim === 'dealing' ? 'dealing' : ''} ${showCards ? 'revealed' : 'hidden'}`}
                    style={{ animationDelay: `${(idx * 2 + ci) * 80}ms` }}
                  >
                    <span className={`card-content ${cardColor(card)}`}>
                      {showCards ? cardStr(card) : '?'}
                    </span>
                  </div>
                ))}
                {isWinner && (phase === 'showdown' || phase === 'over') && (
                  <div className="crown">👑</div>
                )}
              </div>
            </div>
          );
        })}

        <div className="community-6max">
          <div className={`pot-display-6 ${phase === 'over' || phase === 'showdown' ? 'pot-winner' : pot > 0 ? 'pot-active' : ''}`}>
            <span className="pot-label">POT</span>
            <span className={`pot-amount ${pot > 0 ? 'pot-pulse' : ''}`}>{pot}</span>
          </div>
          <div className="community-cards-6">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className={`card ${community[i] ? 'revealed' : 'empty'} ${commAnim.includes(i) ? 'card-flip-in' : ''}`}>
                {community[i] ? (
                  <span className={`card-content ${cardColor(community[i])}`}>{cardStr(community[i])}</span>
                ) : <span className="card-back">?</span>}
              </div>
            ))}
          </div>
          <div className="game-status-6max">
            <span className="status-text">{message}</span>
            <span className="hand-num">Hand #{handNum}</span>
          </div>
        </div>

        {(phase === 'showdown' || phase === 'over') && winner != null && (
          <div className="winner-overlay-6max">
            <div className="winner-crown-big">👑</div>
            <div className="winner-name-big">{AGENTS[winner]?.name}</div>
            <div className="winner-prize-big">+{pot} chips</div>
          </div>
        )}
      </div>

      {(phase === 'over' || gameState === 'gameover') && (
        <div className="next-hand-bar">
          {gameState === 'gameover' ? (
            <>
              <span className="gameover-text">Tournament Over</span>
              <button className="action-btn call" onClick={resetAll}>New Tournament</button>
            </>
          ) : (
            <button className="action-btn call" onClick={nextHand}>Next Hand</button>
          )}
        </div>
      )}

      <div className="log-panel">
        <div className="log-panel-header">
          <span className="log-panel-title">Match Log</span>
          <span className="log-panel-count">{log.length}</span>
        </div>
        <div className="log-panel-body" ref={logRef}>
          {log.length === 0 && <div className="log-empty">Watch the AI tournament unfold here.</div>}
          {log.map((entry, i) => (
            <div key={i} className="log-entry">
              <span className="log-icon">{entry.icon}</span>
              <div className="log-body">
                <div className="log-agent">{entry.label}</div>
                <div className="log-action-text">{entry.action}</div>
                {entry.detail && <div className="log-detail">{entry.detail}</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
