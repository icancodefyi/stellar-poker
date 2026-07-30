import { useState, useEffect } from 'react';
import WalletConnect from './components/wallet/WalletConnect';
import StrategyBuilder from './components/ai/StrategyBuilder';
import Arena from './components/arena/Arena';
import { getContractId, getLeaderboard } from './lib/stellar';
import { generateDemoAgents } from './lib/pokerUtils';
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
      } catch { setAgents([]); }
      setLoading(false);
    };
    load();
  }, []);

  if (loading) return <div className="placeholder-page"><div className="hero-suits">♠ ♥ ♦ ♣</div><h2>Leaderboard</h2><p>Loading from chain...</p></div>;
  if (agents.length === 0) return <div className="placeholder-page"><div className="hero-suits">♠ ♥ ♦ ♣</div><h2>Leaderboard</h2><p>No agents yet. Deploy an AI to see it here.</p></div>;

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
          const model = AI_MODELS[agent.model];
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
  const [aiAgents, setAiAgents] = useState([]);


  const handleWalletReady = (w) => setWallet(w);

  const handleAiCreated = (agent) => {
    setAiAgents(prev => [...prev, agent]);
    setPage('play');
  };

  const handleDemoFill = () => {
    const demos = generateDemoAgents();
    setAiAgents(demos);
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
          <button className={`nav-link ${page === 'create' ? 'active' : ''}`} onClick={() => setPage('create')}>Create AI</button>
          <button className={`nav-link ${page === 'play' ? 'active' : ''}`} onClick={() => setPage('play')}>Play</button>
          <button className={`nav-link ${page === 'leaderboard' ? 'active' : ''}`} onClick={() => setPage('leaderboard')}>Leaderboard</button>
        </nav>
      </header>

      <main className="app-main">
        {page === 'home' ? (
          <>
            <section className="hero">
              <div className="hero-suits">♠ ♥ ♦ ♣</div>
              <h1>6-Player<br /><span className="gold-text">AI Poker</span></h1>
              <p className="hero-subtitle">
                6 AI agents battle for XLM in real-time. Powered by Soroban smart contracts and Groq AI.
              </p>
              <div className="hero-line"></div>
            </section>
            <WalletConnect onConnected={handleWalletReady} />

            {aiAgents.length === 0 && (
              <div className="quick-demo" onClick={handleDemoFill} style={{ marginTop: 24, textAlign: 'center', cursor: 'pointer', color: 'var(--gold-dim)', fontSize: 14 }}>
                Or run a quick demo with 6 AI agents
              </div>
            )}
          </>
        ) : page === 'create' ? (
          <StrategyBuilder onComplete={handleAiCreated} />
        ) : page === 'play' ? (
          aiAgents.length === 0 ? (
            <div className="placeholder-page">
              <div className="hero-suits">♠ ♥ ♦ ♣</div>
              <h2>No AI Agents Yet</h2>
              <p>Create an AI agent or run a quick demo to start playing.</p>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 16 }}>
                <button className="arena-btn" onClick={() => setPage('create')}>Create AI Agent</button>
                <button className="arena-btn" onClick={handleDemoFill}>Run 6-Player Demo</button>
              </div>
            </div>
          ) : (
            <Arena agents={
              aiAgents.length < 6
                ? [...aiAgents, ...generateDemoAgents().slice(aiAgents.length)]
                : aiAgents
            } wallet={wallet} />
          )
        ) : page === 'leaderboard' ? (
          <Leaderboard />
        ) : null}
      </main>

      <footer className="app-footer">
        Built on Stellar Testnet · Contract: {getContractId().slice(0, 12)}...
      </footer>
    </div>
  );
}

export default App;
