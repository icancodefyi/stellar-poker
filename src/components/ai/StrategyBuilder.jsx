import { useState } from 'react';
import './StrategyBuilder.css';

const ARCHETYPES = [
  {
    id: 'shark',
    name: 'The Shark',
    icon: '🦈',
    description: 'Aggressive and calculating. Bets big when strong, folds fast when weak.',
    stats: { aggression: 80, bluff: 40, risk: 70, reading: 90 },
    color: '#3498db',
  },
  {
    id: 'rock',
    name: 'The Rock',
    icon: '🪨',
    description: 'Plays tight and patient. Waits for premium hands, then strikes.',
    stats: { aggression: 20, bluff: 10, risk: 30, reading: 50 },
    color: '#95a5a6',
  },
  {
    id: 'bluffer',
    name: 'The Bluffer',
    icon: '🎭',
    description: 'Unpredictable and bold. Steals pots with nothing and keeps opponents guessing.',
    stats: { aggression: 60, bluff: 90, risk: 80, reading: 40 },
    color: '#9b59b6',
  },
  {
    id: 'math',
    name: 'The Mathematician',
    icon: '🧮',
    description: 'Calculates pot odds and expected value. Never makes emotional decisions.',
    stats: { aggression: 50, bluff: 30, risk: 50, reading: 95 },
    color: '#1abc9c',
  },
  {
    id: 'maniac',
    name: 'The Maniac',
    icon: '🔥',
    description: 'All-in or nothing. Chaotic energy that either wins huge or busts fast.',
    stats: { aggression: 95, bluff: 70, risk: 95, reading: 20 },
    color: '#e74c3c',
  },
  {
    id: 'nit',
    name: 'The Nit',
    icon: '🎯',
    description: 'Ultra-conservative. Only plays monsters. Folding is their default.',
    stats: { aggression: 15, bluff: 5, risk: 20, reading: 85 },
    color: '#27ae60',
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

  const handleSelect = (archetype) => {
    setSelected(archetype);
    setStats({ ...archetype.stats });
  };

  const handleSlider = (key, value) => {
    setStats(prev => ({ ...prev, [key]: Number(value) }));
  };

  const handleDeploy = () => {
    if (!aiName.trim() || !selected) return;
    onComplete({
      name: aiName.trim(),
      archetype: selected.id,
      archetypeName: selected.name,
      stats,
    });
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
          Choose Strategy →
        </button>
      </div>
    );
  }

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
      </div>

      <button
        className="create-btn deploy-btn"
        disabled={!selected}
        onClick={handleDeploy}
      >
        🚀 Deploy to Arena
      </button>
    </div>
  );
}
