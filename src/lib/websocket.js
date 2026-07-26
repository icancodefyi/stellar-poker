const WS_URL = import.meta.env.VITE_WS_URL || 'wss://stellar.impiclabs.com:8080';

let ws = null;
let reconnectTimer = null;
let pingTimer = null;
const listeners = new Map();

export function connectWS() {
  if (ws && ws.readyState === WebSocket.OPEN) return ws;

  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    console.log('[WS] Connected');
    emit('connected');
    startPing();
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      emit(msg.type, msg);
    } catch {}
  };

  ws.onclose = () => {
    console.log('[WS] Disconnected');
    stopPing();
    emit('disconnected');
    reconnectTimer = setTimeout(connectWS, 3000);
  };

  ws.onerror = (err) => {
    console.error('[WS] Error:', err);
  };

  return ws;
}

export function disconnectWS() {
  clearTimeout(reconnectTimer);
  stopPing();
  if (ws) {
    ws.close();
    ws = null;
  }
}

function startPing() {
  stopPing();
  pingTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ping' }));
    }
  }, 30000);
}

function stopPing() {
  clearInterval(pingTimer);
}

export function send(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

export function on(type, callback) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(callback);
  return () => listeners.get(type)?.delete(callback);
}

function emit(type, data) {
  listeners.get(type)?.forEach(cb => cb(data));
}

export function isConnected() {
  return ws?.readyState === WebSocket.OPEN;
}
