import { useFreighter } from '../../hooks/useFreighter';

export default function WalletConnect() {
  const {
    address,
    network,
    balance,
    isFreighterInstalled,
    isConnecting,
    isLoading,
    isConnected,
    error,
    connect,
    disconnect,
  } = useFreighter();

  if (isLoading) {
    return (
      <div className="wallet-container">
        <div className="wallet-card">
          <div className="wallet-icon">🎰</div>
          <h3>Checking the Table...</h3>
          <p>Detecting your wallet</p>
        </div>
      </div>
    );
  }

  if (!isFreighterInstalled) {
    return (
      <div className="wallet-container">
        <div className="wallet-card wallet-error">
          <div className="wallet-icon">🔒</div>
          <h3>Wallet Not Found</h3>
          <p>Install Freighter to take a seat at the table</p>
          <a
            href="https://freighter.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="wallet-btn wallet-btn-primary"
          >
            Get Freighter
          </a>
        </div>
      </div>
    );
  }

  if (isConnected) {
    return (
      <div className="wallet-container">
        <div className="wallet-card wallet-connected">
          <div className="wallet-header">
            <div className="wallet-status">
              <span className="status-dot connected"></span>
              <span className="status-text">At the Table</span>
            </div>
            <span className="network-badge">{network}</span>
          </div>

          <div className="wallet-info">
            <div className="wallet-address">
              <label>Your Seat</label>
              <code>{address}</code>
            </div>

            <div className="wallet-balance">
              <label>Stack</label>
              <div className="balance-value">
                <span className="amount">{balance || '0'}</span>
                <span className="currency">XLM</span>
              </div>
            </div>
          </div>

          <button
            className="wallet-btn wallet-btn-secondary"
            onClick={disconnect}
          >
            Leave Table
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="wallet-container">
      <div className="wallet-card">
        <div className="wallet-icon">🃏</div>
        <h3>Take a Seat</h3>
        <p>Connect your wallet to enter the arena</p>

        {error && <div className="wallet-error-msg">{error}</div>}

        <button
          className="wallet-btn wallet-btn-primary"
          onClick={connect}
          disabled={isConnecting}
        >
          {isConnecting ? 'Connecting...' : 'Buy In'}
        </button>
      </div>
    </div>
  );
}
