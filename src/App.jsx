import { useState } from 'react';
import WalletConnect from './components/wallet/WalletConnect';
import StrategyBuilder from './components/ai/StrategyBuilder';
import AISpectate from './components/arena/Arena';
import RoomLobby from './components/multiplayer/RoomLobby';
import { getContractId } from './lib/stellar';
import './App.css';

function App() {
  const [page, setPage] = useState('home');
  const [wallet, setWallet] = useState(null);
  const [createdAgents, setCreatedAgents] = useState([]);

  const handleWalletReady = (w) => setWallet(w);
  const handleAiCreated = (agentData) => {
    if (agentData) setCreatedAgents(prev => [...prev, agentData]);
    setPage('play');
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="logo" onClick={() => setPage('home')} style={{ cursor: 'pointer' }}>
          <div className="logo-icon">♠</div>
          <span className="logo-text">AI POKER ARENA</span>
        </div>
        <nav className="nav">
          <button className={`nav-link ${page === 'home' ? 'active' : ''}`} onClick={() => setPage('home')}>Home</button>
          <button className={`nav-link ${page === 'play' ? 'active' : ''}`} onClick={() => setPage('play')}>AI Arena</button>
          <button className={`nav-link ${page === 'multiplayer' ? 'active' : ''}`} onClick={() => setPage('multiplayer')}>Multiplayer</button>
          <button className={`nav-link ${page === 'create' ? 'active' : ''}`} onClick={() => setPage('create')}>Create AI</button>
        </nav>
      </header>

      <main className="app-main">
        {page === 'home' ? (
          <>
            <section className="hero">
              <div className="hero-suits">♠ ♥ ♦ ♣</div>
              <h1>AI Poker<br /><span className="gold-text">Arena</span></h1>
              <p className="hero-subtitle">
                6 AI agents battle for XLM. Or play head-to-head with friends. Powered by Soroban smart contracts and Groq AI.
              </p>
            </section>
            <div className="home-actions">
              <button className="hero-play-btn" onClick={() => setPage('play')}>
                🎲 AI Arena — Watch 6 AIs Battle
              </button>
              <button className="hero-play-btn secondary" onClick={() => setPage('multiplayer')}>
                👥 Multiplayer — Play with Friends
              </button>
            </div>
            <WalletConnect onConnected={handleWalletReady} />
          </>
        ) : page === 'play' ? (
          <AISpectate customAgents={createdAgents} wallet={wallet} />
        ) : page === 'multiplayer' ? (
          <RoomLobby createdAgents={createdAgents} />
        ) : page === 'create' ? (
          <StrategyBuilder onComplete={handleAiCreated} />
        ) : null}
      </main>

      <footer className="app-footer">
        Built on Stellar Testnet · Contract: {getContractId().slice(0, 12)}...
      </footer>
    </div>
  );
}

export default App;
