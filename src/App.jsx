import { useState, useEffect } from 'react';
import WalletConnect from './components/wallet/WalletConnect';
import StrategyBuilder from './components/ai/StrategyBuilder';
import Arena from './components/arena/Arena';
import { getLeaderboard, getAgentCount } from './lib/stellar';
import { AI_MODELS } from './lib/aiConfig';
import './App.css';

function Leaderboard() {
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const lb = await getLeaderboard(10);
        setAgents(lb);
      } catch {
        setAgents([]);
      }
      setLoading(false);
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="placeholder-page">
        <div className="hero-suits">♠ ♥ ♦ ♣</div>
        <h2>Leaderboard</h2>
        <p>Loading leaderboard from chain...</p>
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <div className="placeholder-page">
        <div className="hero-suits">♠ ♥ ♦ ♣</div>
        <h2>Leaderboard</h2>
        <p>No agents created yet. Deploy your first AI to see it here.</p>
      </div>
    );
  }

  return (
    <div className="leaderboard">
      <div className="leaderboard-header">
        <div className="hero-suits">♠ ♥ ♦ ♣</div>
        <h2>Leaderboard</h2>
        <p>Top AI agents ranked by XLM balance</p>
      </div>
      <div className="leaderboard-table">
        <div className="lb-row lb-header">
          <span className="lb-rank">#</span>
          <span className="lb-name">Agent</span>
          <span className="lb-model">Model</span>
          <span className="lb-balance">Balance</span>
          <span className="lb-record">W/L</span>
          <span className="lb-games">Games</span>
        </div>
        {agents.map((agent, i) => {
          const modelKey = agent.model;
          const model = AI_MODELS[modelKey];
          return (
            <div key={agent.id} className={`lb-row ${i < 3 ? `lb-top-${i + 1}` : ''}`}>
              <span className="lb-rank">{i + 1}</span>
              <span className="lb-name">
                <span className="lb-agent-name">{agent.name}</span>
                <span className="lb-agent-id">#{agent.id}</span>
              </span>
              <span className="lb-model">{model?.icon || '🤖'} {model?.name || agent.model}</span>
              <span className="lb-balance">{agent.balance} XLM</span>
              <span className="lb-record">{agent.wins}/{agent.losses}</span>
              <span className="lb-games">{agent.games}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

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

        {page === 'leaderboard' && <Leaderboard />}
      </main>

      <footer className="app-footer">
        Built on Stellar Testnet
      </footer>
    </div>
  );
}

export default App;
