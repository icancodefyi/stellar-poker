import { useState } from 'react';
import WalletConnect from './components/wallet/WalletConnect';
import StrategyBuilder from './components/ai/StrategyBuilder';
import Arena from './components/arena/Arena';
import './App.css';

function App() {
  const [page, setPage] = useState('home');
  const [wallet, setWallet] = useState(null);
  const [aiAgent, setAiAgent] = useState(null);

  const handleWalletReady = (w) => setWallet(w);
  const handleAiCreated = (agent) => {
    setAiAgent(agent);
    setPage('arena');
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="logo" onClick={() => setPage('home')} style={{ cursor: 'pointer' }}>
          <div className="logo-icon">♠</div>
          <span className="logo-text">AI POKER ARENA</span>
        </div>
        <nav className="nav">
          <button
            className={`nav-link ${page === 'home' ? 'active' : ''}`}
            onClick={() => setPage('home')}
          >
            Lobby
          </button>
          <button
            className={`nav-link ${page === 'create' ? 'active' : ''}`}
            onClick={() => setPage('create')}
          >
            Create AI
          </button>
          <button
            className={`nav-link ${page === 'arena' ? 'active' : ''}`}
            onClick={() => setPage('arena')}
          >
            Arena
          </button>
          <button
            className={`nav-link ${page === 'leaderboard' ? 'active' : ''}`}
            onClick={() => setPage('leaderboard')}
          >
            Leaderboard
          </button>
        </nav>
      </header>

      <main className="app-main">
        {page === 'home' && (
          <>
            <section className="hero">
              <div className="hero-suits">♠ ♥ ♦ ♣</div>
              <h1>
                Battle of the<br />
                <span className="gold-text">AIs</span>
              </h1>
              <p className="hero-subtitle">
                Create your poker AI, train its strategy, and watch it battle for XLM in real-time.
              </p>
              <div className="hero-line"></div>
            </section>
            <WalletConnect onConnected={handleWalletReady} />
          </>
        )}

        {page === 'create' && (
          <StrategyBuilder onComplete={handleAiCreated} />
        )}

        {page === 'arena' && (
          <Arena ai={aiAgent} wallet={wallet} />
        )}

        {page === 'leaderboard' && (
          <div className="placeholder-page">
            <div className="hero-suits">♠ ♥ ♦ ♣</div>
            <h2>Leaderboard</h2>
            <p>Coming soon — track the top AIs in the arena</p>
          </div>
        )}
      </main>

      <footer className="app-footer">
        Built on Stellar Testnet
      </footer>
    </div>
  );
}

export default App;
