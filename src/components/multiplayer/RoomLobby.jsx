import { useState, useRef } from 'react';
import { useWebSocket } from '../../lib/websocket';
import { AI_MODELS } from '../../lib/aiConfig';
import MultiplayerGame from './MultiplayerGame';
import './RoomLobby.css';

const DEFAULT_AGENTS = [
  { name: 'The Shark', model: 'llama', icon: '🦈', archetype: 'Aggressive' },
  { name: 'The Rock', model: 'gpt', icon: '🪨', archetype: 'Tight' },
  { name: 'The Bluffer', model: 'gemma', icon: '🎭', archetype: 'Bluffer' },
  { name: 'The Math', model: 'gemma', icon: '🧮', archetype: 'Calculated' },
  { name: 'The Maniac', model: 'llama', icon: '🔥', archetype: 'Maniac' },
  { name: 'The Nit', model: 'gpt', icon: '🎯', archetype: 'Nit' },
];

const ALL_AGENTS = [
  ...DEFAULT_AGENTS,
  ...([]), // created agents injected below via prop
];

export default function RoomLobby({ createdAgents = [] }) {
  const [tab, setTab] = useState('create');
  const [playerName, setPlayerName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [useAI, setUseAI] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const guestId = useRef(`guest_${Date.now()}`);
  const playerId = guestId.current;

  const agentOptions = [
    ...DEFAULT_AGENTS,
    ...createdAgents.map(a => ({ name: a.name, model: a.model, icon: '🤖', archetype: a.archetypeName || a.archetype })),
  ];

  const ws = useWebSocket(playerName || 'Player', playerId, useAI, selectedAgent?.model || null, selectedAgent?.name || null, selectedAgent?.icon || null);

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
        <p className="room-subtitle">Play with friends — or let your AI agents battle</p>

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

        <div className="ai-toggle-group">
          <label className="ai-toggle">
            <input type="checkbox" checked={useAI} onChange={e => setUseAI(e.target.checked)} />
            <span>Auto-play with AI Agent</span>
          </label>
          {useAI && (
            <select className="agent-select" value={selectedAgent?.name || ''}
              onChange={e => {
                const agent = agentOptions.find(a => a.name === e.target.value);
                setSelectedAgent(agent || null);
              }}
            >
              <option value="">Select an agent...</option>
              {agentOptions.map((a, i) => (
                <option key={i} value={a.name}>
                  {a.icon} {a.name} ({AI_MODELS[a.model]?.icon} {AI_MODELS[a.model]?.name})
                </option>
              ))}
            </select>
          )}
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
