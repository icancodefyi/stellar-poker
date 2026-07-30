import { useState, useRef } from 'react';
import { useWebSocket } from '../../lib/websocket';
import MultiplayerGame from './MultiplayerGame';
import './RoomLobby.css';

export default function RoomLobby() {
  const [tab, setTab] = useState('create');
  const [playerName, setPlayerName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const guestId = useRef(`guest_${Date.now()}`);
  const playerId = guestId.current;

  const ws = useWebSocket(playerName || 'Player', playerId);

  if (ws.gameState || ws.room?.roomId) {
    return (
      <MultiplayerGame
        ws={ws}
        playerId={playerId}
        playerName={playerName || 'Player'}
        onLeave={() => ws.leaveRoom()}
      />
    );
  }

  return (
    <div className="room-lobby">
      <div className="room-card">
        <div className="room-icon">♠</div>
        <h2>Multiplayer Poker</h2>
        <p className="room-subtitle">Connect your wallet and join a table</p>

        <div className="name-input-group">
          <label>Your Name</label>
          <input
            className="name-input"
            placeholder="Enter your name..."
            value={playerName}
            onChange={e => setPlayerName(e.target.value)}
            maxLength={16}
          />
        </div>

        <div className="room-tabs">
          <button className={`room-tab ${tab === 'create' ? 'active' : ''}`} onClick={() => setTab('create')}>Create Room</button>
          <button className={`room-tab ${tab === 'join' ? 'active' : ''}`} onClick={() => setTab('join')}>Join Room</button>
        </div>

        {tab === 'create' ? (
          <>
            <p className="room-hint">Create a room and share the code with friends</p>
            <button className="room-btn" disabled={!playerName.trim()} onClick={ws.createRoom}>
              Create Room
            </button>
          </>
        ) : (
          <>
            <div className="room-input-group">
              <label>Room Code</label>
              <input
                className="room-input"
                placeholder="Enter room code..."
                value={roomCode}
                onChange={e => setRoomCode(e.target.value.toUpperCase())}
                maxLength={6}
              />
            </div>
            <button className="room-btn" disabled={!playerName.trim() || roomCode.length < 4} onClick={() => ws.joinRoom(roomCode)}>
              Join Room
            </button>
          </>
        )}

        {ws.error && <div style={{ marginTop: 16, color: '#e74c3c', fontSize: 13 }}>{ws.error}</div>}
      </div>
    </div>
  );
}
