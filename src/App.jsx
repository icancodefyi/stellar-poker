import WalletConnect from './components/wallet/WalletConnect';
import './App.css';

function App() {
  return (
    <div className="app">
      <header className="app-header">
        <div className="logo">
          <span className="logo-icon">♠</span>
          <span className="logo-text">AI Poker Arena</span>
        </div>
        <nav className="nav">
          <a href="#home" className="nav-link active">Home</a>
          <a href="#arena" className="nav-link">Arena</a>
          <a href="#leaderboard" className="nav-link">Leaderboard</a>
        </nav>
      </header>

      <main className="app-main">
        <section className="hero">
          <h1>
            Battle of the <span className="gradient-text">AIs</span>
          </h1>
          <p className="hero-subtitle">
            Create your poker AI, train its strategy, and watch it battle for XLM in real-time.
          </p>
        </section>

        <WalletConnect />
      </main>

      <footer className="app-footer">
        <p>Built on Stellar Testnet</p>
      </footer>
    </div>
  );
}

export default App;
