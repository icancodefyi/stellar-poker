import { useState, useEffect, useRef } from 'react';
import { getAIDecision } from '../../lib/aiEngine';
import { createDeck, cardStr, cardColor, evaluateHand, compareHands } from '../../lib/pokerUtils';
import { recordResult, getContractId } from '../../lib/stellar';
import './Arena.css';

const INITIAL_CHIPS = 100;
const SB = 5;
const BB = 10;

const wait = (ms) => new Promise(r => setTimeout(r, ms));

let resolveAction = null;

export default function Arena({ wallet }) {
  const [gameState, setGameState] = useState('idle');
  const [phase, setPhase] = useState(null);
  const [dealer, setDealer] = useState(0);
  const [playerHand, setPlayerHand] = useState(null);
  const [opponentHand, setOpponentHand] = useState(null);
  const [community, setCommunity] = useState([]);
  const [pot, setPot] = useState(0);
  const [playerChips, setPlayerChips] = useState(INITIAL_CHIPS);
  const [opponentChips, setOpponentChips] = useState(INITIAL_CHIPS);
  const [actionOn, setActionOn] = useState(-1);
  const [lastAction, setLastAction] = useState(null);
  const [message, setMessage] = useState('');
  const [showdown, setShowdown] = useState(false);
  const [winner, setWinner] = useState(null);
  const [handNum, setHandNum] = useState(0);
  const [playerWins, setPlayerWins] = useState(0);
  const [opponentWins, setOpponentWins] = useState(0);
  const [raiseAmount, setRaiseAmount] = useState(BB * 2);
  const [callAmount, setCallAmount] = useState(0);
  const [commAnim, setCommAnim] = useState([]);
  const [log, setLog] = useState([]);
  const [settling, setSettling] = useState(false);
  const logRef = useRef(null);
  const gameRef = useRef({ running: false });

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  const addLog = (type, label, action, detail) => {
    setLog(prev => [...prev, { type, label, action, detail, ts: Date.now() }]);
  };

  const startHand = async (dealerIdx) => {
    if (gameRef.current.running) return;
    gameRef.current.running = true;

    const playerIdx = dealerIdx;
    const opponentIdx = 1 - dealerIdx;

    const deck = createDeck();
    const pHand = [deck[0], deck[1]];
    const oHand = [deck[2], deck[3]];
    let comm = [];
    let pChips = playerChips;
    let oChips = opponentChips;
    let curPot = 0;
    let deckIdx = 4;

    setPlayerHand(pHand);
    setOpponentHand(oHand);
    setCommunity([]);
    setShowdown(false);
    setWinner(null);
    setLastAction(null);
    setCommAnim([]);
    setPhase('preflop');
    setGameState('playing');
    setHandNum(h => h + 1);

    addLog('system', '♠', `Hand #${handNum + 1}`, `Dealer: ${dealerIdx === 0 ? 'You' : 'Opponent'}`);

    await wait(400);

    const sbIdx = 1 - dealerIdx;
    const bbIdx = dealerIdx;
    const sbAmt = Math.min(SB, sbIdx === 0 ? pChips : oChips);
    const bbAmt = Math.min(BB, bbIdx === 0 ? pChips : oChips);

    if (sbIdx === 0) pChips -= sbAmt; else oChips -= sbAmt;
    if (bbIdx === 0) pChips -= bbAmt; else oChips -= bbAmt;
    curPot = sbAmt + bbAmt;

    setPlayerChips(pChips);
    setOpponentChips(oChips);
    setPot(curPot);

    setActionOn(sbIdx);
    setMessage(sbIdx === 0 ? 'Your turn — post small blind' : 'Opponent deals...');

    if (sbIdx === 0) {
      setLastAction({ idx: 0, action: 'SB', amount: sbAmt });
    } else {
      setLastAction({ idx: 1, action: 'SB', amount: sbAmt });
    }
    await wait(300);
    if (bbIdx === 0) {
      setLastAction({ idx: 0, action: 'BB', amount: bbAmt });
    } else {
      setLastAction({ idx: 1, action: 'BB', amount: bbAmt });
    }
    await wait(400);
    setLastAction(null);

    await bettingRound(deck, pHand, oHand, comm, curPot, pChips, oChips, 'preflop', dealerIdx, 0, deckIdx);
    gameRef.current.running = false;
  };

  const bettingRound = async (deck, pHand, oHand, comm, curPot, pChips, oChips, phaseName, dealerIdx, betStage, deckIdx) => {
    let pot = curPot;
    let chips = [pChips, oChips];

    if (phaseName !== 'preflop') {
      let toAct = 1 - dealerIdx;
      for (let i = 0; i < 2; i++) {
        const idx = toAct;
        if (chips[idx] <= 0) { toAct = 1 - toAct; continue; }
        const acted = await doAction(deck, pHand, oHand, comm, pot, chips, idx, phaseName);
        pot = acted.pot; chips = acted.chips;
        if (acted.fold) {
          await finishHand(1 - idx, pHand, oHand, comm, pot, chips);
          return;
        }
        toAct = 1 - toAct;
      }
    }

    let actions = 0;
    let lastRaiser = -1;
    let currentBet = phaseName === 'preflop' ? BB : 0;
    let toAct = phaseName === 'preflop' ? (1 - dealerIdx) : (1 - dealerIdx);

    while (true) {
      const idx = toAct;
      if (chips[idx] <= 0) { toAct = 1 - toAct; continue; }
      const bet = chips[idx] > currentBet ? currentBet : chips[idx];

      if (lastRaiser === idx && actions >= 2) break;
      if (actions >= 2 && idx === lastRaiser) break;
      if (actions >= 2 && chips[1 - idx] <= 0) break;

      const acted = await doAction(deck, pHand, oHand, comm, pot, chips, idx, phaseName, currentBet);
      pot = acted.pot; chips = acted.chips;
      if (acted.fold) {
        await finishHand(1 - idx, pHand, oHand, comm, pot, chips);
        return;
      }
      if (acted.raised) { currentBet = acted.amount; lastRaiser = idx; actions = 0; }
      actions++;
      toAct = 1 - toAct;

      if (chips[0] <= 0 || chips[1] <= 0) break;
      if (actions >= 2 && chips[0] === chips[1]) break;
      if (currentBet > 0 && chips[0] === chips[1] && actions >= 2) break;
    }

    await advancePhase(deck, pHand, oHand, comm, pot, chips, phaseName, dealerIdx, deckIdx);
  };

  const doAction = async (deck, pHand, oHand, comm, pot, chips, idx, phaseName, currentBet = 0) => {
    const isOpponent = idx === 1;
    setActionOn(idx);

    if (isOpponent) {
      setMessage('Opponent thinking...');
      await wait(600);
      const decision = await getAIDecision(
        'llama', oHand, comm, pot, chips[0], chips[1], phaseName, currentBet
      );
      await wait(400);

      if (decision.action === 'fold') {
        setLastAction({ idx, action: 'FOLD', amount: 0 });
        addLog('ai', '🤖', 'Opponent folded', '');
        setMessage('Opponent folded!');
        await wait(600);
        setActionOn(-1);
        setLastAction(null);
        return { pot, chips, fold: true };
      }

      const amount = decision.action === 'raise'
        ? Math.min(decision.amount, chips[idx])
        : Math.min(currentBet || BB, chips[idx]);

      chips[idx] -= amount;
      pot += amount;
      setOpponentChips(chips[1]);
      setPot(pot);
      if (amount > 0) {
        setLastAction({ idx, action: decision.action === 'raise' ? 'RAISE' : 'CALL', amount });
        addLog('ai', '🤖', decision.action === 'raise' ? `Raised to ${amount}` : `Called ${amount}`, '');
        setMessage(`Opponent ${decision.action === 'raise' ? 'raised to' : 'called'} ${amount}`);
      } else {
        setLastAction({ idx, action: 'CHECK', amount: 0 });
        addLog('ai', '🤖', 'Checked', '');
        setMessage('Opponent checked');
      }
      await wait(500);
      setActionOn(-1);
      setLastAction(null);
      return { pot, chips, fold: false, raised: decision.action === 'raise', amount };
    }

    setCallAmount(currentBet);
    setMessage('Your turn');
    addLog('player', '👤', 'Your turn', currentBet > 0 ? `To call: ${currentBet}` : 'Check option');

    const playerAction = await new Promise(resolve => {
      resolveAction = resolve;
    });

    setActionOn(-1);
    if (playerAction.action === 'fold') {
      setLastAction({ idx, action: 'FOLD', amount: 0 });
      addLog('player', '👤', 'You folded', '');
      setMessage('You folded');
      await wait(600);
      setLastAction(null);
      return { pot, chips, fold: true };
    }

    const amount = playerAction.action === 'raise'
      ? Math.min(playerAction.amount, chips[idx])
      : Math.min(currentBet || BB, chips[idx]);

    chips[idx] -= amount;
    pot += amount;
    setPlayerChips(chips[0]);
    setPot(pot);
    if (playerAction.action === 'raise') {
      setLastAction({ idx, action: 'RAISE', amount });
      addLog('player', '👤', `You raised to ${amount}`, '');
      setMessage(`You raised to ${amount}`);
    } else if (amount > 0) {
      setLastAction({ idx, action: 'CALL', amount });
      addLog('player', '👤', `You called ${amount}`, '');
      setMessage(`You called ${amount}`);
    } else {
      setLastAction({ idx, action: 'CHECK', amount: 0 });
      addLog('player', '👤', 'You checked', '');
    }
    await wait(500);
    setLastAction(null);
    return { pot, chips, fold: false, raised: playerAction.action === 'raise', amount };
  };

  const advancePhase = async (deck, pHand, oHand, comm, pot, chips, phaseName, dealerIdx, deckIdx) => {
    if (phaseName === 'preflop') {
      const cards = [deck[deckIdx], deck[deckIdx + 1], deck[deckIdx + 2]];
      deckIdx += 3;
      setMessage('Dealing flop...');
      for (let i = 0; i < 3; i++) {
        await wait(350);
        setCommAnim(prev => [...prev, i]);
        setCommunity([...comm, ...cards.slice(0, i + 1)]);
      }
      await wait(400);
      setPhase('flop');
      addLog('system', '🃏', 'Flop', cards.map(cardStr).join(' '));
      await wait(300);
      await bettingRound(deck, pHand, oHand, [...comm, ...cards], pot, chips[0], chips[1], 'flop', dealerIdx, 0, deckIdx);
    } else if (phaseName === 'flop') {
      const card = deck[deckIdx++];
      setMessage('Dealing turn...');
      await wait(350);
      comm.push(card);
      setCommAnim(prev => [...prev, comm.length - 1]);
      setCommunity([...comm]);
      await wait(400);
      setPhase('turn');
      addLog('system', '🃏', 'Turn', cardStr(card));
      await wait(300);
      await bettingRound(deck, pHand, oHand, comm, pot, chips[0], chips[1], 'turn', dealerIdx, 0, deckIdx);
    } else if (phaseName === 'turn') {
      const card = deck[deckIdx++];
      setMessage('Dealing river...');
      await wait(350);
      comm.push(card);
      setCommAnim(prev => [...prev, comm.length - 1]);
      setCommunity([...comm]);
      await wait(400);
      setPhase('river');
      addLog('system', '🃏', 'River', cardStr(card));
      await wait(300);
      await bettingRound(deck, pHand, oHand, comm, pot, chips[0], chips[1], 'river', dealerIdx, 0, deckIdx);
    } else if (phaseName === 'river') {
      await showdownFn(pHand, oHand, comm, pot, chips);
    }
  };

  const showdownFn = async (pHand, oHand, comm, pot, chips) => {
    setShowdown(true);
    setPhase('showdown');
    setMessage('Showdown!');
    await wait(600);

    const pScore = evaluateHand(pHand, comm);
    const oScore = evaluateHand(oHand, comm);
    const cmp = compareHands(pHand, oHand, comm);
    const pName = 'You';
    const oName = 'Opponent';

    addLog('system', '🃏', 'Showdown', `${pName}: ${cardStr(pHand[0])} ${cardStr(pHand[1])} — ${oName}: ${cardStr(oHand[0])} ${cardStr(oHand[1])}`);

    let winIdx;
    if (cmp > 0) {
      winIdx = 0;
      chips[0] += pot;
      setPlayerChips(chips[0]);
      setPlayerWins(w => w + 1);
      setMessage(`You win ${pot}!`);
      addLog('player', '👤', `You win ${pot} chips`, `${handRankName(pHand, comm)} beats ${handRankName(oHand, comm)}`);
    } else if (cmp < 0) {
      winIdx = 1;
      chips[1] += pot;
      setOpponentChips(chips[1]);
      setOpponentWins(w => w + 1);
      setMessage(`Opponent wins ${pot}`);
      addLog('ai', '🤖', `Opponent wins ${pot} chips`, `${handRankName(oHand, comm)} beats ${handRankName(pHand, comm)}`);
    } else {
      winIdx = -1;
      chips[0] += Math.floor(pot / 2);
      chips[1] += Math.ceil(pot / 2);
      setPlayerChips(chips[0]);
      setOpponentChips(chips[1]);
      setMessage(`Split pot — ${pot / 2} each`);
      addLog('system', '💰', 'Split pot', `${pot} chips divided equally`);
    }

    setWinner(winIdx);
    setPot(pot);
    await wait(800);

    if (chips[0] <= 0 || chips[1] <= 0) {
      if (chips[0] <= 0) {
        setMessage('You\'re out of chips! Game over.');
        addLog('system', '💀', 'Game over', 'Opponent wins the match');
      } else {
        setMessage('Opponent is out of chips! You win!');
        addLog('system', '🏆', 'Game over', 'You win the match!');
      }
      setGameState('gameover');

      if (wallet) {
        setSettling(true);
        try {
          const winnerDelta = winIdx === 0 ? 50 : -50;
          if (winIdx >= 0) {
            const r = await recordResult(0, winnerDelta * 10000000, winIdx === 0);
            addLog('system', '⛓️', 'Settled on-chain', `TX: ${r.hash?.slice(0, 16)}...`);
          }
        } catch (e) {
          addLog('system', '⛓️', 'Settlement skipped', e.message?.slice(0, 60));
        }
        setSettling(false);
      }
      return;
    }

    setPhase('over');
  };

  const finishHand = async (winIdx, pHand, oHand, comm, pot, chips) => {
    setShowdown(true);
    setPhase('showdown');
    const isPlayer = winIdx === 0;
    chips[winIdx] += pot;
    if (isPlayer) {
      setPlayerChips(chips[0]);
      setPlayerWins(w => w + 1);
    } else {
      setOpponentChips(chips[1]);
      setOpponentWins(w => w + 1);
    }
    setPot(pot);
    setWinner(winIdx);
    setMessage(isPlayer ? `You win ${pot}!` : `Opponent wins ${pot}`);
    addLog(isPlayer ? 'player' : 'ai', isPlayer ? '👤' : '🤖', isPlayer ? `You win ${pot} chips` : `Opponent wins ${pot} chips`, 'All others folded');
    await wait(1000);

    if (chips[0] <= 0 || chips[1] <= 0) {
      if (chips[0] <= 0) setMessage('You\'re out of chips! Game over.');
      else setMessage('Opponent is out of chips! You win!');
      setGameState('gameover');
      return;
    }
    setPhase('over');
  };

  const playerActionClick = (action) => {
    if (!resolveAction) return;
    if (action === 'raise') {
      resolveAction({ action, amount: raiseAmount });
    } else {
      resolveAction({ action, amount: 0 });
    }
    resolveAction = null;
  };

  const nextHand = () => {
    const nextDealer = 1 - dealer;
    setDealer(nextDealer);
    setPlayerHand(null);
    setOpponentHand(null);
    setCommunity([]);
    setPot(0);
    setPhase(null);
    setShowdown(false);
    setWinner(null);
    setLastAction(null);
    setCommAnim([]);
    setGameState('idle');
    setMessage('');
    setTimeout(() => startHand(nextDealer), 200);
  };

  const resetMatch = () => {
    setPlayerChips(INITIAL_CHIPS);
    setOpponentChips(INITIAL_CHIPS);
    setPlayerWins(0);
    setOpponentWins(0);
    setHandNum(0);
    setDealer(0);
    setLog([]);
    setGameState('idle');
  };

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

  if (gameState === 'idle') {
    return (
      <div className="arena-lobby">
        <div className="lobby-card">
          <div className="lobby-icon">♠</div>
          <h2>Heads-Up Poker</h2>
          <p className="lobby-subtitle">You vs AI — first to bust the other wins</p>
          <div className="lobby-details">
            <span>Buy-in: {INITIAL_CHIPS} chips</span>
            <span>Blinds: {SB}/{BB}</span>
            <span>Contract: {getContractId().slice(0, 12)}...</span>
          </div>
          {wallet && <div className="wallet-badge">✅ Wallet connected — results will be recorded on-chain</div>}
          {!wallet && <div className="wallet-badge warn">⚠️ No wallet — playing off-chain demo mode</div>}
          <button className="arena-btn" onClick={() => startHand(dealer)}>
            Deal the Cards
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="arena-game">
      <div className="poker-table-headsup">
        {/* Opponent (AI) — top */}
        <div className="hseat hseat-opponent">
          <div className={`hseat-info ${winner === 1 ? 'hseat-winner' : ''}`}>
            <span className="hseat-label">🤖 Opponent</span>
            <span className="hseat-chips">{opponentChips} chips</span>
            <span className="hseat-record">Won: {opponentWins}</span>
          </div>
          <div className="hseat-cards">
            <div className={`card ${showdown ? 'revealed' : 'hidden'}`}>
              <span className={`card-content ${opponentHand ? cardColor(opponentHand[0]) : ''}`}>
                {showdown && opponentHand ? cardStr(opponentHand[0]) : '?'}
              </span>
            </div>
            <div className={`card ${showdown ? 'revealed' : 'hidden'}`}>
              <span className={`card-content ${opponentHand ? cardColor(opponentHand[1]) : ''}`}>
                {showdown && opponentHand ? cardStr(opponentHand[1]) : '?'}
              </span>
            </div>
          </div>
          {lastAction?.idx === 1 && (
            <div className={`action-label action-${lastAction.action.toLowerCase()}`}>
              <span className="action-text">{lastAction.action}</span>
              {lastAction.amount > 0 && <span className="action-amount">{lastAction.amount}</span>}
            </div>
          )}
        </div>

        {/* Center: Community + Pot */}
        <div className="htable-center">
          <div className={`pot-display-h ${pot > 0 ? 'pot-active' : ''} ${phase === 'over' || phase === 'showdown' ? 'pot-winner' : ''}`}>
            <span className="pot-label">POT</span>
            <span className="pot-amount">{pot}</span>
          </div>
          <div className="community-strip">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className={`card ${community[i] ? 'revealed' : 'empty'} ${commAnim.includes(i) ? 'card-flip-in' : ''}`}
                style={{ animationDelay: `${i * 120}ms` }}
              >
                {community[i] ? (
                  <span className={`card-content ${cardColor(community[i])}`}>{cardStr(community[i])}</span>
                ) : (
                  <span className="card-back">?</span>
                )}
              </div>
            ))}
          </div>
          <div className="hgame-status">
            {message && (
              message.includes('Your turn') ? (
                <span className="your-turn-badge">YOUR TURN</span>
              ) : (
                <span className="status-message">{message}</span>
              )
            )}
            {settling && <span className="tx-pending">⛓ settling...</span>}
          </div>
        </div>

        {/* Player — bottom */}
        <div className="hseat hseat-player">
          {actionOn === 0 && gameState === 'playing' && (
            <div className="your-turn-arrow">▲ YOUR TURN ▲</div>
          )}
          <div className="hseat-cards">
            <div className={`card revealed ${winner === 0 ? 'card-winner' : ''}`}>
              <span className={`card-content ${playerHand ? cardColor(playerHand[0]) : ''}`}>
                {playerHand ? cardStr(playerHand[0]) : '?'}
              </span>
            </div>
            <div className={`card revealed ${winner === 0 ? 'card-winner' : ''}`}>
              <span className={`card-content ${playerHand ? cardColor(playerHand[1]) : ''}`}>
                {playerHand ? cardStr(playerHand[1]) : '?'}
              </span>
            </div>
          </div>
          <div className={`hseat-info ${winner === 0 ? 'hseat-winner' : ''}`}>
            <span className="hseat-label">👤 You</span>
            <span className="hseat-chips">{playerChips} chips</span>
            <span className="hseat-record">Won: {playerWins}</span>
          </div>
          {lastAction?.idx === 0 && (
            <div className={`action-label action-${lastAction.action.toLowerCase()}`}>
              <span className="action-text">{lastAction.action}</span>
              {lastAction.amount > 0 && <span className="action-amount">{lastAction.amount}</span>}
            </div>
          )}
        </div>
      </div>

      {/* Winner overlay */}
      {(phase === 'over' || phase === 'showdown') && winner >= 0 && (
        <div className="winner-ribbon">
          <span className="winner-crown-icon">👑</span>
          <span className="winner-ribbon-text">{winner === 0 ? 'You Win!' : 'Opponent Wins'}</span>
          <span className="winner-ribbon-amount">+{pot}</span>
        </div>
      )}

      {/* Player action buttons */}
      {actionOn === 0 && gameState === 'playing' && (
        <div className="player-bar">
          <div className="player-actions">
            <button className="action-btn fold" onClick={() => playerActionClick('fold')}>
              Fold
            </button>
            <button className="action-btn call" onClick={() => playerActionClick('call')}>
              Call {callAmount || BB}
            </button>
            <div className="raise-group">
              <button className="action-btn raise" onClick={() => playerActionClick('raise')}>
                Raise
              </button>
              <input
                type="range"
                className="raise-slider"
                min={BB * 2}
                max={Math.min(playerChips, INITIAL_CHIPS)}
                value={raiseAmount}
                onChange={e => setRaiseAmount(Number(e.target.value))}
              />
              <span className="raise-value">{raiseAmount}</span>
            </div>
          </div>
          <div className="hand-info">
            Hand #{handNum} · {dealer === 0 ? 'You' : 'Opponent'} dealer · Phase: {phase}
          </div>
        </div>
      )}

      {/* Next hand / Rematch */}
      {(phase === 'over' || gameState === 'gameover') && (
        <div className="next-hand-bar">
          {gameState === 'gameover' ? (
            <>
              <span className="gameover-text">{playerChips <= 0 ? '💀 You lost the match' : '🏆 You won the match!'}</span>
              <button className="action-btn call" onClick={resetMatch}>Play Again</button>
            </>
          ) : (
            <button className="action-btn call" onClick={nextHand}>Next Hand</button>
          )}
        </div>
      )}

      {/* Game log */}
      <div className="log-panel">
        <div className="log-panel-header">
          <span className="log-panel-title">Hand Log</span>
          <span className="log-panel-count">{log.length}</span>
        </div>
        <div className="log-panel-body" ref={logRef}>
          {log.length === 0 && <div className="log-empty">Game events appear here.</div>}
          {log.map((entry, i) => (
            <div key={i} className={`log-entry log-${entry.type}`}>
              <span className="log-badge">{entry.label}</span>
              <div className="log-body">
                <div className="log-label">{entry.type === 'player' ? 'You' : entry.type === 'ai' ? 'Opponent' : 'Table'}</div>
                <div className={`log-action ${entry.type === 'player' ? 'clr-green' : entry.type === 'ai' ? 'clr-blue' : 'clr-gold'}`}>{entry.action}</div>
                {entry.detail && <div className="log-detail">{entry.detail}</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
