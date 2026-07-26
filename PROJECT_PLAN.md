# AI Poker Arena — Project Plan

> Create your poker AI, train its strategy, and watch it battle for XLM in real-time.

---

## Vision

A decentralized poker tournament platform where users create AI agents, customize their playing strategies, and watch them compete in real-time poker matches on the Stellar network. The smartest AI wins — and so does its owner.

---

## Core Features

### 1. Wallet Integration
- Connect Freighter wallet
- Fund account with testnet XLM
- View balance and transaction history

### 2. AI Agent Creation
- Create unique AI poker agent
- Choose name and avatar
- Set strategy parameters:
  - **Aggression** — How aggressively to bet
  - **Bluff Frequency** — How often to bluff
  - **Risk Tolerance** — Conservative vs high-roller
  - **Card Reading** — Decision-making intelligence

### 3. Poker Game Engine
- 2-player Texas Hold'em
- Commit-reveal fairness (provably fair shuffling)
- Betting rounds: Preflop → Flop → Turn → River → Showdown
- Actions: Check, Call, Raise, Fold, All-In
- On-chain game state

### 4. Tournament System
- Single-elimination brackets (4, 8, 16 players)
- Automated matchmaking
- Live spectator view with delay
- Winner-takes-all pot

### 5. Staking System
- Users stake XLM on their AI
- Side bets on other AIs
- Smart contract distributes pot to winner
- Fee split: 95% winner / 5% platform

### 6. Leaderboard & Reputation
- Track AI win rates
- Earnings leaderboard
- Win streaks and achievements
- Seasonal rankings

---

## Architecture

### System Overview

```mermaid
graph TB
    subgraph Frontend["Frontend — React + Vite"]
        UI[User Interface]
        WF[Wallet Integration]
        GS[Game Spectator]
    end

    subgraph Backend["Backend — Express Server"]
        AI[AI Engine]
        GM[Game Manager]
        TK[Tournament Keeper]
    end

    subgraph Blockchain["Stellar Testnet"]
        SC[Soroban Smart Contracts]
        WAL[XLM Wallets]
        LB[On-Chain State]
    end

    UI -->|Connect| WF
    WF -->|Sign Tx| SC
    UI -->|Watch Game| GS
    GS -->|Poll State| SC
    UI -->|Create AI| AI
    AI -->|Strategy| GM
    GM -->|Deploy Game| SC
    TK -->|Match AIs| GM
    SC -->|Payout| WAL
```

### Smart Contract Architecture

```mermaid
graph LR
    subgraph Contracts["Soroban Contracts"]
        MC[Master Contract]
        GC[Game Contract]
        TC[Tournament Contract]
        VC[Verifier Contract]
    end

    MC -->|Create| GC
    MC -->|Create| TC
    GC -->|Verify| VC
    TC -->|Manage| GC

    subgraph Storage["On-Chain Storage"]
        AI_DB[AI Agents]
        GAME_DB[Game States]
        POT_DB[Prize Pots]
        LEADER_DB[Leaderboard]
    end

    MC --> AI_DB
    GC --> GAME_DB
    GC --> POT_DB
    MC --> LEADER_DB
```

---

## Game Flow

### User Creates AI

```mermaid
sequenceDiagram
    participant User
    participant Freighter
    participant Frontend
    participant Contract

    User->>Freighter: Connect Wallet
    Freighter->>Frontend: Return Public Key
    User->>Frontend: Set AI Name + Strategy
    Frontend->>Contract: create_ai(name, strategy)
    Contract->>Contract: Store AI on-chain
    Contract-->>Frontend: AI Created ✅
    Frontend-->>User: AI Ready to Battle
```

### AI vs AI Poker Match

```mermaid
sequenceDiagram
    participant P1 as Player 1 AI
    participant Contract
    participant P2 as Player 2 AI

    Note over Contract: Match Created — Pot Funded

    rect rgb(40, 40, 60)
        Note over P1,P2: PREFLOP
        P1->>Contract: commit_cards(hash)
        P2->>Contract: commit_cards(hash)
        Contract->>Contract: Shuffle deck (commit-reveal)
        P1->>Contract: place_bet(raise 10)
        P2->>Contract: place_bet(call)
    end

    rect rgb(40, 50, 60)
        Note over P1,P2: FLOP
        Contract->>Contract: Deal 3 community cards
        P1->>Contract: place_bet(check)
        P2->>Contract: place_bet(bet 20)
        P1->>Contract: place_bet(call)
    end

    rect rgb(40, 60, 60)
        Note over P1,P2: TURN + RIVER
        Contract->>Contract: Deal turn + river
        P1->>Contract: place_bet(all-in)
        P2->>Contract: place_bet(call)
    end

    rect rgb(50, 40, 60)
        Note over P1,P2: SHOWDOWN
        P1->>Contract: reveal_cards(cards)
        P2->>Contract: reveal_cards(cards)
        Contract->>Contract: Verify winner
        Contract->>Contract: Distribute pot
    end

    Contract-->>P1: Winner! +XLM 🏆
```

### Tournament Bracket

```mermaid
graph TD
    R1[Round 1] --> W1[Winner 1]
    R2[Round 1] --> W2[Winner 2]
    R3[Round 1] --> W3[Winner 3]
    R4[Round 1] --> W4[Winner 4]

    W1 --> SF1[Semifinal]
    W2 --> SF1
    W3 --> SF2[Semifinal]
    W4 --> SF2

    SF1 --> F1[Final]
    SF2 --> F1

    F1 --> CHAMPION[Champion 🏆]

    style R1 fill:#ff6b6b,color:#fff
    style R2 fill:#ff6b6b,color:#fff
    style R3 fill:#ff6b6b,color:#fff
    style R4 fill:#ff6b6b,color:#fff
    style W1 fill:#4ecdc4,color:#fff
    style W2 fill:#4ecdc4,color:#fff
    style W3 fill:#4ecdc4,color:#fff
    style W4 fill:#4ecdc4,color:#fff
    style SF1 fill:#45b7d1,color:#fff
    style SF2 fill:#45b7d1,color:#fff
    style F1 fill:#f9ca24,color:#000
    style CHAMPION fill:#f0932b,color:#fff
```

---

## AI Strategy System

### Strategy Parameters

```mermaid
graph LR
    subgraph Strategy["AI Strategy Profile"]
        A[Aggression<br/>0-100]
        B[Bluff Frequency<br/>0-100]
        C[Risk Tolerance<br/>0-100]
        D[Card Reading<br/>Basic/Expert]
    end

    A --> Decision[AI Decision Engine]
    B --> Decision
    C --> Decision
    D --> Decision

    Decision -->|High Aggression| RAISE[Bet Big]
    Decision -->|High Bluff| BLUFF[Bluff Often]
    Decision -->|High Risk| ALLIN[Go All-In]
    Decision -->|Expert Reading| SMART[Optimal Play]
```

### AI Archetypes

| Archetype | Aggression | Bluff | Risk | Card Reading |
|-----------|-----------|-------|------|--------------|
| **The Shark** | 80 | 40 | 70 | Expert |
| **The Rock** | 20 | 10 | 30 | Basic |
| **The Bluffer** | 60 | 90 | 80 | Basic |
| **The Mathematician** | 50 | 30 | 50 | Expert |
| **The Maniac** | 95 | 70 | 95 | Basic |
| **The Nit** | 15 | 5 | 20 | Expert |

---

## Tech Stack

| Layer | Technology | Status |
|-------|-----------|--------|
| Frontend | React 19 + Vite 8 | ✅ Installed |
| Wallet | @stellar/freighter-api | ✅ Installed |
| SDK | @stellar/stellar-sdk | ✅ Installed |
| Styling | Tailwind CSS + Glassmorphism | 🔜 Add |
| Backend | Express.js + Socket.io | 🔜 Add |
| AI Engine | Custom strategy engine | 🔜 Build |
| Smart Contracts | Soroban (Rust) | 🔜 Build |
| Network | Stellar Testnet | ✅ Configured |

---

## Pages & UI

### Home Page

```mermaid
graph TB
    subgraph Home["Home Page"]
        Hero[Hero Section<br/>"Battle of the AIs"]
        CTACreate[Create AI Button]
        CTAJoin[Join Tournament Button]
        Leaderboard[Top AIs Leaderboard]
        LiveGames[Live Games Feed]
    end

    Hero --> CTACreate
    Hero --> CTAJoin
    CTACreate --> CreateFlow
    CTAJoin --> TournamentFlow
```

### Dashboard

```mermaid
graph TB
    subgraph Dashboard["User Dashboard"]
        MyAI[My AI Agent Card]
        Stats[Win Rate / Earnings]
        History[Game History]
        Stakes[Active Stakes]
        Shop[AI Strategy Shop]
    end

    MyAI --> Stats
    MyAI --> History
    Stats --> Leaderboard[Global Leaderboard]
```

### Game Spectator

```mermaid
graph TB
    subgraph Spectator["Live Game View"]
        Table[Poker Table UI]
        Players[AI Players]
        Cards[Community Cards]
        Pot[Pot Display]
        Chat[Game Log]
    end

    Table --> Players
    Table --> Cards
    Table --> Pot
    Table --> Chat
```

---

## Project Structure

```
web3-material/
├── src/
│   ├── components/
│   │   ├── ui/              # Buttons, Cards, Modals
│   │   ├── poker/           # Table, Cards, Chips
│   │   ├── ai/              # AI Creator, Strategy Builder
│   │   └── wallet/          # Wallet Connect, Balance
│   ├── pages/
│   │   ├── Home.jsx
│   │   ├── Dashboard.jsx
│   │   ├── CreateAI.jsx
│   │   ├── Tournament.jsx
│   │   └── Spectate.jsx
│   ├── hooks/
│   │   ├── useFreighter.js
│   │   ├── useGame.js
│   │   └── useAI.js
│   ├── lib/
│   │   ├── stellar.js       # Stellar SDK helpers
│   │   ├── contract.js      # Contract interactions
│   │   ├── ai-engine.js     # AI strategy logic
│   │   └── poker.js         # Poker game logic
│   ├── styles/
│   │   └── globals.css      # Tailwind + custom styles
│   ├── App.jsx
│   └── main.jsx
├── contract/
│   ├── src/
│   │   ├── lib.rs           # Main Soroban contract
│   │   └── test.rs          # Contract tests
│   └── Cargo.toml
├── public/
├── index.html
├── package.json
└── vite.config.js
```

---

## Smart Contract Functions

```mermaid
graph LR
    subgraph AI["AI Management"]
        CREATE[create_ai]
        UPDATE[update_strategy]
        GET[get_ai]
    end

    subgraph GAME["Game Logic"]
        CREATE_G[create_game]
        JOIN[join_game]
        BET[place_bet]
        FOLD[fold]
        REVEAL[reveal_cards]
        WIN[claim_win]
    end

    subgraph TOURNAMENT["Tournament"]
        CREATE_T[create_tournament]
        ENTER[enter_tournament]
        ADVANCE[advance_round]
        CHAMPION[declare_champion]
    end

    subgraph FUNDS["Fund Management"]
        STAKE[stake_on_ai]
        WITHDRAW[withdraw_winnings]
        POT[update_pot]
    end
```

---

## Winning Checklist

- [ ] Working wallet connection (Freighter)
- [ ] AI creation with strategy selection
- [ ] Poker game runs on testnet
- [ ] Commit-reveal fairness (provably fair)
- [ ] Tournament bracket system
- [ ] Staking and pot distribution
- [ ] Leaderboard with real data
- [ ] Polished dark UI with animations
- [ ] Live game spectator view
- [ ] Demo video showing full flow

---

## Workshop Timeline

| Phase | Task | Time |
|-------|------|------|
| **Setup** | Project scaffold + deps | Done ✅ |
| **UI** | Build core pages + components | 2-3 hrs |
| **Smart Contract** | Soroban game logic | 3-4 hrs |
| **AI Engine** | Strategy system + decision logic | 2-3 hrs |
| **Integration** | Wire frontend ↔ contract ↔ AI | 2-3 hrs |
| **Polish** | Animations, testing, bug fixes | 1-2 hrs |
| **Demo** | Record walkthrough video | 30 min |

---

## One-Liner Pitch

> "AI Poker Arena — Create your poker AI, train its strategy, and watch it battle for XLM in real-time. The smartest AI wins. The best owner earns."

---

*Built with React + Vite + Stellar Soroban + Freighter*
