import { useState, useEffect, useRef, useCallback } from 'react';

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8080';

export function useWebSocket(playerName, playerId, isAI = false, agentModel = null, agentName = null, agentIcon = null) {
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState(null);
  const [gameState, setGameState] = useState(null);
  const [error, setError] = useState(null);
  const [players, setPlayers] = useState([]);
  const wsRef = useRef(null);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setError('Connection failed');

    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      switch (msg.type) {
        case 'room_created':
          setRoom({ roomId: msg.roomId, playerId: msg.playerId });
          setPlayers(msg.players || []);
          setError(null);
          break;
        case 'room_joined':
          setRoom({ roomId: msg.roomId, playerId: msg.playerId });
          setPlayers(msg.players || []);
          setError(null);
          break;
        case 'player_joined':
        case 'player_left':
        case 'game_ready':
          setPlayers(msg.players || []);
          break;
        case 'game_state':
          setGameState(msg.state);
          if (msg.state?.players) setPlayers(msg.state.players);
          break;
        case 'game_over':
          setGameState(msg.state);
          break;
        case 'error':
          setError(msg.message);
          break;
      }
    };
  }, []);

  const send = useCallback((data) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  const createRoom = useCallback(() => {
    connect();
    setTimeout(() => send({ type: 'create_room', playerName, playerId, isAI, agentModel, agentName, agentIcon }), 300);
  }, [connect, send, playerName, playerId, isAI, agentModel, agentName, agentIcon]);

  const joinRoom = useCallback((roomId) => {
    connect();
    setTimeout(() => send({ type: 'join_room', roomId, playerName, playerId, isAI, agentModel, agentName, agentIcon }), 300);
  }, [connect, send, playerName, playerId, isAI, agentModel, agentName, agentIcon]);

  const startGame = useCallback(() => {
    send({ type: 'start_game', roomId: room?.roomId });
  }, [send, room]);

  const sendAction = useCallback((action, amount) => {
    send({ type: 'action', roomId: room?.roomId, action, amount });
  }, [send, room]);

  const nextHand = useCallback(() => {
    send({ type: 'next_hand', roomId: room?.roomId });
  }, [send, room]);

  const leaveRoom = useCallback(() => {
    send({ type: 'leave_room', roomId: room?.roomId });
    setRoom(null);
    setGameState(null);
    setPlayers([]);
  }, [send, room]);

  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return { connected, room, gameState, players, error, createRoom, joinRoom, startGame, sendAction, nextHand, leaveRoom };
}
