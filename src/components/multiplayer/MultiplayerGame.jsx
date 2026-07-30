import { useState, useEffect, useRef } from 'react';
import { cardStr, cardColor } from '../../lib/pokerUtils';
import { getAIDecision } from '../../lib/aiEngine';
import './MultiplayerGame.css';

const SEAT_POS = [
  { top: '6%',  left: '50%' },
  { top: '22%', left: '7%' },
  { top: '58%', left: '7%' },
  { top: '82%', left: '50%' },
  { top: '58%', left: '88%' },
  { top: '22%', left: '88%' },
];

const BB = 10;

export default function MultiplayerGame({ ws, playerId, playerName, onLeave }) {
  const [raiseAmount, setRaiseAmount] = useState(BB * 2);
  const decidedRef = useRef(-1);

  const gs = ws.gameState;
  const players = ws.players || [];
  const myIdx = players.findIndex(p => p.id === playerId);
  const myPlayer = players[myIdx];

  const isMyTurn = gs && gs.turnIndex != null && players[gs.turnIndex]?.id === playerId && !gs.handOver;
  const isAITurn = isMyTurn && myPlayer?.isAI;
  const currentBet = gs?.currentBet || 0;
  const myBet = myPlayer?.bet || 0;
  const callAmount = currentBet - myBet;

  useEffect(() => {
    if (!isAITurn || !gs || !myPlayer?.hand) return;
    if (decidedRef.current === gs.turnIndex) return;
    decidedRef.current = gs.turnIndex;

    let cancelled = false;
    const doAI = async () => {
      const decision = await getAIDecision(
        myPlayer.agentModel || 'llama',
        myPlayer.hand,
        gs.community || [],
        gs.pot || 0,
        0,
        myPlayer.chips || 0,
        gs.phase,
        gs.currentBet || 0
      );
      if (!cancelled) ws.sendAction(decision.action, decision.amount || 0);
    };
    doAI();
    return () => { cancelled = true; };
  }, [isAITurn, gs?.turnIndex, gs?.phase]);

  if (!gs || gs.phase === 'idle' || gs.phase === 'waiting') {
    const roomCode = ws.room?.roomId || '------';
    return (
      <div className="mp-game">
        <div className="mp-waiting">
          <h3>Waiting for players</h3>
          <div className="room-code-display">{roomCode}</div>
          <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>Share this code for others to join</p>

          <div className="mp-player-list">
            {players.map((p, i) => (
              <div key={p.id} className="mp-player-row">
                <span className="name">{p.name} {p.id === playerId ? '(you)' : ''} {p.isAI ? '🤖' : ''}</span>
                <span className="status">Ready</span>
              </div>
            ))}
          </div>

          {players.length >= 2 && (
            <button className="action-btn call" onClick={ws.startGame}>Start Game</button>
          )}
          <button className="mp-leave-btn" onClick={onLeave}>Leave Room</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mp-game">
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', width: '100%', maxWidth: 700 }}>
        <span className="mp-room-badge">Room: {ws.room?.roomId}</span>
        <span className="mp-info-text">· {gs.phase} ·</span>
        <button className="mp-leave-btn" onClick={onLeave}>Leave</button>
      </div>

      <div className="mp-table">
        {players.map((p, idx) => {
          const seat = SEAT_POS[idx] || SEAT_POS[players.length - 1];
          const isMe = p.id === playerId;
          const folded = p.folded;
          const isTurn = gs.turnIndex != null && players[gs.turnIndex]?.id === p.id;
          const isWinner = gs.winner === p.id;

          return (
            <div key={p.id} className={`mp-seat ${folded ? 'folded' : ''} ${isWinner ? 'winner' : ''} ${isTurn ? 'current-turn' : ''}`}
              style={{ top: seat.top, left: seat.left }}
            >
              <div className="mp-info">
                <span className="mp-label">{p.name} {isMe ? '(You)' : ''} {p.isAI ? (p.agentIcon || '🤖') + ' ' + (p.agentName || '') : ''}</span>
                <span className="mp-chips">{p.chips} chips</span>
              </div>
              <div className="mp-cards">
                {isMe && p.hand ? (
                  p.hand.map((card, ci) => (
                    <div key={ci} className="card revealed">
                      <span className={`card-content ${cardColor(card)}`}>{cardStr(card)}</span>
                    </div>
                  ))
                ) : (
                  <>
                    <div className="card mp-card-back"><span className="card-back">?</span></div>
                    <div className="card mp-card-back"><span className="card-back">?</span></div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        <div className="mp-community">
          <div className="mp-pot">
            <span className="mp-pot-label">POT</span>
            <span className="mp-pot-amount">{gs.pot || 0}</span>
          </div>
          <div className="mp-comm-cards">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className={`card ${gs.community?.[i] ? 'revealed' : 'empty'}`}>
                {gs.community?.[i] ? (
                  <span className={`card-content ${cardColor(gs.community[i])}`}>{cardStr(gs.community[i])}</span>
                ) : <span className="card-back">?</span>}
              </div>
            ))}
          </div>
          <div className="mp-status">
            {isMyTurn ? (
              isAITurn ? <span style={{ color: 'var(--gold)', fontWeight: 700 }}>🤖 AI thinking...</span> : <span style={{ color: 'var(--gold)', fontWeight: 700 }}>YOUR TURN</span>
            ) : gs.handOver ? `${gs.winnerName} wins!` : `${players[gs.turnIndex]?.name || ''}${players[gs.turnIndex]?.isAI ? ' 🤖' : ''} thinking...`}
          </div>
        </div>

        {gs.handOver && gs.winner && (
          <div className="mp-winner-overlay">
            <div className="mp-winner-crown">👑</div>
            <div className="mp-winner-name">{gs.winnerName}</div>
          </div>
        )}
      </div>

      {isMyTurn && !isAITurn && (
        <div className="mp-bar">
          <div className="mp-actions">
            <button className="action-btn fold" onClick={() => ws.sendAction('fold')}>Fold</button>
            <button className="action-btn call" onClick={() => ws.sendAction(callAmount <= 0 ? 'check' : 'call')}>
              {callAmount <= 0 ? 'Check' : `Call ${callAmount}`}
            </button>
            <div className="raise-group">
              <button className="action-btn raise" onClick={() => ws.sendAction('raise', raiseAmount)}>Raise</button>
              <input type="range" className="raise-slider" min={BB * 2} max={myPlayer?.chips || 100}
                value={raiseAmount} onChange={e => setRaiseAmount(Number(e.target.value))} />
              <span className="raise-value">{raiseAmount}</span>
            </div>
          </div>
        </div>
      )}

      {gs.handOver && (
        <div className="next-hand-bar">
          <button className="action-btn call" onClick={ws.nextHand}>Next Hand</button>
        </div>
      )}
    </div>
  );
}
