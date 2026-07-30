import { useState } from 'react';
import WalletConnect from './components/wallet/WalletConnect';
import StrategyBuilder from './components/ai/StrategyBuilder';
import Arena from './components/arena/Arena';
import { getContractId } from './lib/stellar';
import './App.css';

function App() {
  const [page, setPage] = useState('home');
  const [wallet, setWallet] = useState(null);

  const handleWalletReady = (w) => setWallet(w);
  const handleAiCreated = () => setPage('play');

  return (
    <div className="app">
      <header className="app-header">
        <div className="logo" onClick={() => setPage('home')} style={{ cursor: 'pointer' }}>
          <div className="logo-icon">♠</div>
          <span className="logo-text">AI POKER ARENA</span>
        </div>
        <nav className="nav">
          <button className={`nav-link ${page === 'home' ? 'active' : ''}`} onClick={() => setPage('home')}>Home</button>
          <button className={`nav-link ${page === 'create' ? 'active' : ''}`} onClick={() => setPage('create')}>Create AI</button>
          <button className={`nav-link ${page === 'play' ? 'active' : ''}`} onClick={() => setPage('play')}>Play</button>
        </nav>
      </header>

      <main className="app-main">
        {page === 'home' ? (
          <>
            <section className="hero">
              <div className="hero-suits">♠ ♥ ♦ ♣</div>
              <h1>Heads-Up<br /><span className="gold-text">AI Poker</span></h1>
              <p className="hero-subtitle">
                You vs AI. First to bust the other wins. Powered by Soroban smart contracts and Groq AI.
              </p>
              <div className="hero-line"></div>
            </section>
            <button className="hero-play-btn" onClick={() => setPage('play')}>
              Play Now — No Wallet Needed
            </button>
            <WalletConnect onConnected={handleWalletReady} />
          </>
        ) : page === 'create' ? (
          <StrategyBuilder onComplete={handleAiCreated} />
        ) : page === 'play' ? (
          <Arena wallet={wallet} />
        ) : null}
      </main>

      <footer className="app-footer">
        Built on Stellar Testnet · Contract: {getContractId().slice(0, 12)}...
      </footer>
    </div>
  );
}

export default App;
