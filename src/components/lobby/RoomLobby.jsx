import { useState, useEffect } from 'react';
import { connectWS, send, on } from '../../lib/websocket';
import './RoomLobby.css';

export default function RoomLobby({ wallet, onGameStart }) {
  const [connected, setConnected] = useState(false);
  const [mode, setMode] = useState(null); // 'pvp' or 'ai-vs-ai'
  const [roomId, setRoomId] = useState('');
  const [joinId, setJoinId] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [room, setRoom] = useState(null);
  const [playerId, setPlayerId] = useState(null);
  const [buyIn, setBuyIn] = useState(50);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    connectWS();

    const unsubs = [
      on('connected', () => setConnected(true)),
      on('disconnected', () => setConnected(false)),
      on('room_created', (msg) => {
        setRoomId(msg.roomId);
        setPlayerId(msg.playerId);
        setRoom(msg.room);
        setCreating(false);
      }),
      on('room_joined', (msg) => {
        setRoomId(msg.roomId);
        setPlayerId(msg.playerId);
        setRoom(msg.room);
      }),
      on('player_joined', (msg) => setRoom(msg.room)),
      on('player_left', (msg) => setRoom(msg.room)),
      on('player_disconnected', (msg) => setRoom(msg.room)),
      on('player_update', (msg) => setRoom(msg.room)),
      on('ai_added', (msg) => setRoom(msg.room)),
      on('game_start', (msg) => {
        onGameStart({
          roomId,
          playerId,
          room: msg.room,
          state: msg.state,
          players: msg.players,
          wsSend: send,
        });
      }),
      on('error', (msg) => {
        setError(msg.message);
        setCreating(false);
      }),
    ];

    return () => unsubs.forEach(fn => fn?.());
  }, []);

  const handleCreateRoom = () => {
    if (!playerName.trim()) return;
    setCreating(true);
    setError('');
    send({
      type: 'create_room',
      playerName: playerName.trim(),
      wallet: wallet?.address,
      mode: mode,
      buyIn,
    });
  };

  const handleJoinRoom = () => {
    if (!playerName.trim() || !joinId.trim()) return;
    setError('');
    send({
      type: 'join_room',
      roomId: joinId.trim().toUpperCase(),
      playerName: playerName.trim(),
      wallet: wallet?.address,
    });
  };

  const handleReady = () => {
    send({
      type: 'player_ready',
      wallet: wallet?.address,
      onChainBalance: buyIn,
    });
  };

  const handleAddAI = () => {
    send({
      type: 'add_ai_player',
      aiName: `AI ${playerName}`,
      aiModel: 'gemma',
      agentId: 0,
    });
  };

  const handleCopyLink = () => {
    const link = `${window.location.origin}?room=${roomId}`;
    navigator.clipboard.writeText(link);
  };

  // Room waiting screen
  if (room) {
    return (
      <div className="room-lobby">
        <div className="room-card">
          <div className="room-icon">♠</div>
          <h2>Room {roomId}</h2>

          <button className="copy-link-btn" onClick={handleCopyLink}>
            Copy Invite Link
          </button>

          <div className="room-players">
            {room.players.map((p, i) => (
              <div key={p.id} className={`room-player ${p.ready ? 'ready' : ''}`}>
                <span className="player-avatar">{p.isAI ? '🤖' : '👤'}</span>
                <span className="player-label">{p.name}</span>
                <span className={`ready-badge ${p.ready ? 'ready' : ''}`}>
                  {p.ready ? 'READY' : 'WAITING'}
                </span>
              </div>
            ))}
            {room.players.length < 2 && (
              <div className="room-player empty">
                <span className="player-avatar">?</span>
                <span className="player-label">Waiting for opponent...</span>
              </div>
            )}
          </div>

          <div className="room-info">
            <span>Mode: {room.mode === 'ai-vs-ai' ? 'AI vs AI' : 'PvP'}</span>
            <span>Buy-in: {room.buyIn} XLM</span>
          </div>

          {room.players.length < 2 && room.mode === 'pvp' && (
            <div className="room-hint">
              Share the invite link with your opponent
            </div>
          )}

          {room.players.length < 2 && (
            <button className="add-ai-btn" onClick={handleAddAI}>
              Add AI Opponent
            </button>
          )}

          {room.players.length === 2 && !room.players.every(p => p.ready) && (
            <button className="ready-btn" onClick={handleReady}>
              Ready Up
            </button>
          )}

          {error && <div className="room-error">{error}</div>}
        </div>
      </div>
    );
  }

  // Mode selection + create/join
  return (
    <div className="room-lobby">
      <div className="room-card">
        <div className="room-icon">♠</div>
        <h2>Create or Join Room</h2>

        <div className={`connection-status ${connected ? 'online' : 'offline'}`}>
          <span className="status-dot" />
          {connected ? 'Connected' : 'Connecting...'}
        </div>

        <div className="name-input-group">
          <input
            type="text"
            className="name-input"
            placeholder="Your name"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            maxLength={16}
          />
        </div>

        {!mode && (
          <div className="mode-select">
            <button className="mode-card" onClick={() => setMode('pvp')}>
              <span className="mode-icon">👥</span>
              <span className="mode-label">Player vs Player</span>
              <span className="mode-desc">Play against a friend</span>
            </button>
            <button className="mode-card" onClick={() => setMode('ai-vs-ai')}>
              <span className="mode-icon">🤖</span>
              <span className="mode-label">AI vs AI</span>
              <span className="mode-desc">Watch AIs battle</span>
            </button>
          </div>
        )}

        {mode && (
          <>
            <div className="buy-in-selector">
              <label>Buy-in</label>
              <div className="buy-in-options">
                {[25, 50, 100, 200].map(amt => (
                  <button
                    key={amt}
                    className={`buy-in-btn ${buyIn === amt ? 'active' : ''}`}
                    onClick={() => setBuyIn(amt)}
                  >
                    {amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="room-actions">
              <button
                className="create-room-btn"
                onClick={handleCreateRoom}
                disabled={!playerName.trim() || creating}
              >
                {creating ? 'Creating...' : 'Create Room'}
              </button>

              <div className="divider"><span>or join existing</span></div>

              <div className="join-group">
                <input
                  type="text"
                  className="join-input"
                  placeholder="Room code"
                  value={joinId}
                  onChange={(e) => setJoinId(e.target.value.toUpperCase())}
                  maxLength={6}
                />
                <button
                  className="join-btn"
                  onClick={handleJoinRoom}
                  disabled={!playerName.trim() || !joinId.trim()}
                >
                  Join
                </button>
              </div>
            </div>

            <button className="back-mode-btn" onClick={() => setMode(null)}>
              ← Change mode
            </button>
          </>
        )}

        {error && <div className="room-error">{error}</div>}
      </div>
    </div>
  );
}
