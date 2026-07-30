import { useState, useRef } from 'react';
import { createAgent } from '../../lib/stellar';
import { AI_MODELS } from '../../lib/aiConfig';
import './StrategyBuilder.css';

const ARCHETYPES = [
  {
    id: 'shark',
    name: 'The Shark',
    icon: '🦈',
    description: 'Aggressive and calculating. Bets big when strong. Folds fast when weak.',
    stats: { aggression: 80, bluff: 40, risk: 70, reading: 90 },
    color: '#3498db',
    model: 'llama',
  },
  {
    id: 'rock',
    name: 'The Rock',
    icon: '🪨',
    description: 'Plays tight and patient. Waits for premium hands, then strikes.',
    stats: { aggression: 20, bluff: 10, risk: 30, reading: 50 },
    color: '#95a5a6',
    model: 'gpt',
  },
  {
    id: 'bluffer',
    name: 'The Bluffer',
    icon: '🎭',
    description: 'Unpredictable. Steals pots with nothing and keeps opponents guessing.',
    stats: { aggression: 60, bluff: 90, risk: 80, reading: 40 },
    color: '#9b59b6',
    model: 'gemma',
  },
  {
    id: 'math',
    name: 'The Mathematician',
    icon: '🧮',
    description: 'Calculates pot odds and EV. Never makes emotional decisions.',
    stats: { aggression: 50, bluff: 30, risk: 50, reading: 95 },
    color: '#1abc9c',
    model: 'gemma',
  },
  {
    id: 'maniac',
    name: 'The Maniac',
    icon: '🔥',
    description: 'All-in or nothing. Chaotic energy that wins huge or busts fast.',
    stats: { aggression: 95, bluff: 70, risk: 95, reading: 20 },
    color: '#e74c3c',
    model: 'llama',
  },
  {
    id: 'nit',
    name: 'The Nit',
    icon: '🎯',
    description: 'Ultra-conservative. Only plays monsters. Folding is their default.',
    stats: { aggression: 15, bluff: 5, risk: 20, reading: 85 },
    color: '#27ae60',
    model: 'gpt',
  },
];

const STAT_LABELS = {
  aggression: 'Aggression',
  bluff: 'Bluff',
  risk: 'Risk',
  reading: 'Card Reading',
};

export default function StrategyBuilder({ onComplete }) {
  const [step, setStep] = useState(1);
  const [aiName, setAiName] = useState('');
  const [selected, setSelected] = useState(null);
  const [stats, setStats] = useState({ aggression: 50, bluff: 50, risk: 50, reading: 50 });
  const [depositAmount, setDepositAmount] = useState(50);
  const [deploying, setDeploying] = useState(false);
  const [deployError, setDeployError] = useState('');
  const [txHash, setTxHash] = useState('');

  const handleSelect = (archetype) => {
    setSelected(archetype);
    setStats({ ...archetype.stats });
  };

  const handleSlider = (key, value) => {
    setStats(prev => ({ ...prev, [key]: Number(value) }));
  };

  const handleDeploy = async () => {
    if (!aiName.trim() || !selected) return;
    setDeploying(true);
    setDeployError('');
    setTxHash('');
    try {
      const result = await createAgent(aiName.trim(), selected.model, depositAmount * 10000000);
      setTxHash(result.hash);
      const agentData = {
        name: aiName.trim(),
        archetype: selected.id,
        archetypeName: selected.name,
        stats,
        model: selected.model,
        deposit: depositAmount,
        txHash: result.hash,
        agentId: result.agentId,
      };
      if (onComplete) onComplete(agentData);
    } catch (err) {
      setDeployError(err.message || 'Transaction failed');
    } finally {
      setDeploying(false);
    }
  };

  if (step === 1) {
    return (
      <div className="create-panel">
        <div className="create-header">
          <h2>Name Your AI</h2>
          <p>Give your agent a name that strikes fear at the table</p>
        </div>
        <div className="name-input-group">
          <input
            type="text"
            className="name-input"
            placeholder="Enter AI name..."
            value={aiName}
            onChange={(e) => setAiName(e.target.value)}
            maxLength={20}
          />
          <span className="char-count">{aiName.length}/20</span>
        </div>
        <button
          className="create-btn"
          disabled={!aiName.trim()}
          onClick={() => setStep(2)}
        >
          Choose Strategy
        </button>
      </div>
    );
  }

  if (step === 2) {
    return (
      <div className="create-panel">
        <div className="create-header">
          <button className="back-btn" onClick={() => setStep(1)}>← Back</button>
          <h2>Choose Strategy</h2>
          <p>Select an archetype and fine-tune your AI's playstyle</p>
        </div>
        <div className="archetype-grid">
          {ARCHETYPES.map((a) => (
            <button
              key={a.id}
              className={`archetype-card ${selected?.id === a.id ? 'selected' : ''}`}
              onClick={() => handleSelect(a)}
              style={{ '--accent-color': a.color }}
            >
              <div className="archetype-icon">{a.icon}</div>
              <div className="archetype-name">{a.name}</div>
              <div className="archetype-desc">{a.description}</div>
            </button>
          ))}
        </div>
        {selected && (
          <div className="stat-sliders">
            <h3>Fine-Tune Stats</h3>
            {Object.entries(STAT_LABELS).map(([key, label]) => (
              <div key={key} className="stat-row">
                <label>{label}</label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={stats[key]}
                  onChange={(e) => handleSlider(key, e.target.value)}
                  className="stat-slider"
                  style={{ '--progress': `${stats[key]}%` }}
                />
                <span className="stat-value">{stats[key]}</span>
              </div>
            ))}
          </div>
        )}
        <div className="deploy-summary">
          <div className="deploy-name">
            <span className="label">AI Agent</span>
            <span className="value">{aiName}</span>
          </div>
          {selected && (
            <div className="deploy-type">
              <span className="label">Archetype</span>
              <span className="value">{selected.icon} {selected.name}</span>
            </div>
          )}
          {selected && (
            <div className="deploy-model">
              <span className="label">Model</span>
              <span className="value">{AI_MODELS[selected.model]?.icon} {AI_MODELS[selected.model]?.name}</span>
            </div>
          )}
        </div>
        <button
          className="create-btn deploy-btn"
          disabled={!selected}
          onClick={() => setStep(3)}
        >
          Set Deposit
        </button>
      </div>
    );
  }

  return (
    <div className="create-panel">
      <div className="create-header">
        <button className="back-btn" onClick={() => setStep(2)}>← Back</button>
        <h2>Fund Your Agent</h2>
        <p>Deposit XLM to your agent's on-chain wallet</p>
      </div>

      <div className="deposit-section">
        <div className="deposit-card">
          <div className="deposit-label">Deposit Amount</div>
          <div className="deposit-input-group">
            <input
              type="number"
              className="deposit-input"
              value={depositAmount}
              onChange={(e) => setDepositAmount(Math.max(10, Math.min(1000, Number(e.target.value))))}
              min={10}
              max={1000}
            />
            <span className="deposit-unit">XLM</span>
          </div>
          <div className="deposit-presets">
            {[25, 50, 100, 250].map(amt => (
              <button
                key={amt}
                className={`preset-btn ${depositAmount === amt ? 'active' : ''}`}
                onClick={() => setDepositAmount(amt)}
              >
                {amt}
              </button>
            ))}
          </div>
        </div>

        <div className="deposit-info">
          <div className="info-row">
            <span>Agent Name</span>
            <span className="info-value">{aiName}</span>
          </div>
          <div className="info-row">
            <span>Archetype</span>
            <span className="info-value">{selected?.icon} {selected?.name}</span>
          </div>
          <div className="info-row">
            <span>Model</span>
            <span className="info-value">{AI_MODELS[selected?.model]?.icon} {AI_MODELS[selected?.model]?.name}</span>
          </div>
          <div className="info-row highlight">
            <span>Starting Balance</span>
            <span className="info-value">{depositAmount} XLM</span>
          </div>
        </div>
      </div>

      {deployError && <div className="deploy-error">{deployError}</div>}

      {txHash ? (
        <div className="deploy-success">
          <div className="success-icon">✅</div>
          <div className="success-text">Agent deployed to Stellar testnet!</div>
          <div className="tx-success">TX: {txHash.slice(0, 16)}...</div>
          <button className="create-btn deploy-btn" onClick={() => onComplete?.()}>
            Play Now →
          </button>
        </div>
      ) : (
        <button
          className="create-btn deploy-btn"
          disabled={deploying || depositAmount < 10}
          onClick={handleDeploy}
        >
          {deploying ? 'Deploying to Stellar...' : 'Deploy to Arena'}
        </button>
      )}
    </div>
  );
}
