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
          <div className="wallet-icon">⏳</div>
          <h3>Checking Wallet...</h3>
          <p>Detecting Freighter extension</p>
        </div>
      </div>
    );
  }

  if (!isFreighterInstalled) {
    return (
      <div className="wallet-container">
        <div className="wallet-card wallet-error">
          <div className="wallet-icon">🦊</div>
          <h3>Freighter Not Found</h3>
          <p>Install the Freighter browser extension to connect your wallet.</p>
          <a
            href="https://freighter.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="wallet-btn wallet-btn-primary"
          >
            Install Freighter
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
              <span className="status-text">Connected</span>
            </div>
            <span className="network-badge">{network}</span>
          </div>

          <div className="wallet-info">
            <div className="wallet-address">
              <label>Address</label>
              <code>{address}</code>
            </div>

            <div className="wallet-balance">
              <label>Balance</label>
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
            Disconnect
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="wallet-container">
      <div className="wallet-card">
        <div className="wallet-icon">💳</div>
        <h3>Connect Your Wallet</h3>
        <p>Connect your Freighter wallet to start playing</p>

        {error && <div className="wallet-error-msg">{error}</div>}

        <button
          className="wallet-btn wallet-btn-primary"
          onClick={connect}
          disabled={isConnecting}
        >
          {isConnecting ? 'Connecting...' : 'Connect Freighter'}
        </button>
      </div>
    </div>
  );
}
