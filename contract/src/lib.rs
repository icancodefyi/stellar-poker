#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, token, Address, Bytes, Env, Vec,
};

const PHASE_CREATED: u32 = 0;
const PHASE_PREFLOP: u32 = 2;
const PHASE_FLOP: u32 = 3;
const PHASE_TURN: u32 = 4;
const PHASE_RIVER: u32 = 5;
const PHASE_SHOWDOWN: u32 = 6;
const PHASE_OVER: u32 = 7;

const TX_BET: u32 = 0;
const TX_FOLD: u32 = 1;
const TX_PAYOUT: u32 = 2;
const TX_BUYIN: u32 = 3;
const TX_DEPOSIT: u32 = 4;

#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    // Agent storage
    AgentCount,
    AgentBalance(u32),
    AgentName(u32),
    AgentModel(u32),
    AgentWins(u32),
    AgentLosses(u32),
    AgentGames(u32),
    AgentOwner(u32),

    // Game storage
    GamePhase(u64),
    GamePlayers(u64),
    GameBuyIn(u64),
    GamePot(u64),
    GameP1Bet(u64),
    GameP2Bet(u64),
    GameP1Commit(u64),
    GameP2Commit(u64),
    GameTurn(u64),
    GameWinner(u64),
    GameCount,

    // Transaction log
    TxCount,
    TxGameId(u64),
    TxFrom(u64),
    TxTo(u64),
    TxAmount(u64),
    TxType(u64),
    TxTimestamp(u64),
    TxDescription(u64),

    // Token
    Token,
}

#[derive(Clone)]
#[contracttype]
pub struct AgentInfo {
    pub id: u32,
    pub name: Bytes,
    pub model: Bytes,
    pub balance: i128,
    pub wins: u32,
    pub losses: u32,
    pub games: u32,
    pub owner: Address,
}

#[derive(Clone)]
#[contracttype]
pub struct TxRecord {
    pub tx_id: u64,
    pub game_id: u64,
    pub from_agent: u32,
    pub to_agent: u32,
    pub amount: i128,
    pub tx_type: u32,
    pub timestamp: u64,
    pub description: Bytes,
}

#[derive(Clone)]
#[contracttype]
pub struct GameState {
    pub game_id: u64,
    pub phase: u32,
    pub player1: u32,
    pub player2: u32,
    pub buy_in: i128,
    pub pot: i128,
    pub p1_bet: i128,
    pub p2_bet: i128,
    pub turn: u32,
    pub winner: u32,
    pub has_winner: bool,
}

#[contract]
pub struct PokerArena;

fn transfer_token(env: &Env, token: &Address, from: &Address, to: &Address, amount: i128) {
    let client = token::Client::new(env, token);
    client.transfer(from, to, &amount);
}

fn record_tx(env: &Env, game_id: u64, from_agent: u32, to_agent: u32, amount: i128, tx_type: u32, description: &Bytes) {
    let tx_id: u64 = env.storage().persistent().get(&DataKey::TxCount).unwrap_or(0);
    env.storage().persistent().set(&DataKey::TxCount, &(tx_id + 1));

    let timestamp: u64 = env.ledger().timestamp();
    env.storage().persistent().set(&DataKey::TxGameId(tx_id), &game_id);
    env.storage().persistent().set(&DataKey::TxFrom(tx_id), &from_agent);
    env.storage().persistent().set(&DataKey::TxTo(tx_id), &to_agent);
    env.storage().persistent().set(&DataKey::TxAmount(tx_id), &amount);
    env.storage().persistent().set(&DataKey::TxType(tx_id), &tx_type);
    env.storage().persistent().set(&DataKey::TxTimestamp(tx_id), &timestamp);
    env.storage().persistent().set(&DataKey::TxDescription(tx_id), &description.clone());
}

fn get_balance(env: &Env, agent_id: u32) -> i128 {
    env.storage().persistent().get(&DataKey::AgentBalance(agent_id)).unwrap_or(0)
}

fn set_balance(env: &Env, agent_id: u32, balance: i128) {
    env.storage().persistent().set(&DataKey::AgentBalance(agent_id), &balance);
}

fn add_win(env: &Env, agent_id: u32) {
    let wins: u32 = env.storage().persistent().get(&DataKey::AgentWins(agent_id)).unwrap_or(0);
    env.storage().persistent().set(&DataKey::AgentWins(agent_id), &(wins + 1));
    let games: u32 = env.storage().persistent().get(&DataKey::AgentGames(agent_id)).unwrap_or(0);
    env.storage().persistent().set(&DataKey::AgentGames(agent_id), &(games + 1));
}

fn add_loss(env: &Env, agent_id: u32) {
    let losses: u32 = env.storage().persistent().get(&DataKey::AgentLosses(agent_id)).unwrap_or(0);
    env.storage().persistent().set(&DataKey::AgentLosses(agent_id), &(losses + 1));
    let games: u32 = env.storage().persistent().get(&DataKey::AgentGames(agent_id)).unwrap_or(0);
    env.storage().persistent().set(&DataKey::AgentGames(agent_id), &(games + 1));
}

#[contractimpl]
impl PokerArena {
    pub fn initialize(env: Env, token: Address) {
        env.storage().persistent().set(&DataKey::Token, &token);
    }

    // ─── Agent Management ───

    pub fn create_agent(env: Env, owner: Address, name: Bytes, model: Bytes, initial_balance: i128) -> u32 {
        owner.require_auth();
        assert!(initial_balance > 0, "Initial balance must be positive");

        let agent_id: u32 = env.storage().persistent().get(&DataKey::AgentCount).unwrap_or(0);
        env.storage().persistent().set(&DataKey::AgentCount, &(agent_id + 1));

        env.storage().persistent().set(&DataKey::AgentName(agent_id), &name);
        env.storage().persistent().set(&DataKey::AgentModel(agent_id), &model);
        env.storage().persistent().set(&DataKey::AgentBalance(agent_id), &initial_balance);
        env.storage().persistent().set(&DataKey::AgentWins(agent_id), &0u32);
        env.storage().persistent().set(&DataKey::AgentLosses(agent_id), &0u32);
        env.storage().persistent().set(&DataKey::AgentGames(agent_id), &0u32);
        env.storage().persistent().set(&DataKey::AgentOwner(agent_id), &owner);

        // Transfer XLM from owner to contract for agent's balance
        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &owner, &contract_addr, initial_balance);

        // Record the deposit
        let desc = Bytes::from_slice(&env, b"Agent created with initial balance");
        record_tx(&env, 0, agent_id, agent_id, initial_balance, TX_DEPOSIT, &desc);

        agent_id
    }

    pub fn deposit(env: Env, agent_id: u32, owner: Address, amount: i128) {
        owner.require_auth();
        assert!(amount > 0, "Deposit must be positive");

        let stored_owner: Address = env.storage().persistent().get(&DataKey::AgentOwner(agent_id)).unwrap();
        assert!(owner == stored_owner, "Not the agent owner");

        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &owner, &contract_addr, amount);

        let balance = get_balance(&env, agent_id);
        set_balance(&env, agent_id, balance + amount);

        let desc = Bytes::from_slice(&env, b"Deposit to agent balance");
        record_tx(&env, 0, agent_id, agent_id, amount, TX_DEPOSIT, &desc);
    }

    pub fn get_agent(env: Env, agent_id: u32) -> AgentInfo {
        let name: Bytes = env.storage().persistent().get(&DataKey::AgentName(agent_id)).unwrap();
        let model: Bytes = env.storage().persistent().get(&DataKey::AgentModel(agent_id)).unwrap();
        let owner: Address = env.storage().persistent().get(&DataKey::AgentOwner(agent_id)).unwrap();

        AgentInfo {
            id: agent_id,
            name,
            model,
            balance: get_balance(&env, agent_id),
            wins: env.storage().persistent().get(&DataKey::AgentWins(agent_id)).unwrap_or(0),
            losses: env.storage().persistent().get(&DataKey::AgentLosses(agent_id)).unwrap_or(0),
            games: env.storage().persistent().get(&DataKey::AgentGames(agent_id)).unwrap_or(0),
            owner,
        }
    }

    pub fn get_agent_count(env: Env) -> u32 {
        env.storage().persistent().get(&DataKey::AgentCount).unwrap_or(0)
    }

    // ─── Game Management ───

    pub fn create_game(env: Env, agent1_id: u32, agent2_id: u32, buy_in: i128) -> u64 {
        assert!(agent1_id != agent2_id, "Cannot play against yourself");
        assert!(buy_in > 0, "Buy-in must be positive");

        let bal1 = get_balance(&env, agent1_id);
        let bal2 = get_balance(&env, agent2_id);
        assert!(bal1 >= buy_in, "Agent 1 insufficient balance");
        assert!(bal2 >= buy_in, "Agent 2 insufficient balance");

        let game_id: u64 = env.storage().persistent().get(&DataKey::GameCount).unwrap_or(0);
        env.storage().persistent().set(&DataKey::GameCount, &(game_id + 1));

        // Deduct buy-in from both agents
        set_balance(&env, agent1_id, bal1 - buy_in);
        set_balance(&env, agent2_id, bal2 - buy_in);

        let desc1 = Bytes::from_slice(&env, b"Game buy-in deducted");
        record_tx(&env, game_id, agent1_id, agent1_id, buy_in, TX_BUYIN, &desc1);
        let desc2 = Bytes::from_slice(&env, b"Game buy-in deducted");
        record_tx(&env, game_id, agent2_id, agent2_id, buy_in, TX_BUYIN, &desc2);

        env.storage().persistent().set(&DataKey::GamePhase(game_id), &PHASE_PREFLOP);
        env.storage().persistent().set(&DataKey::GamePlayers(game_id), &(agent1_id, agent2_id));
        env.storage().persistent().set(&DataKey::GameBuyIn(game_id), &buy_in);
        env.storage().persistent().set(&DataKey::GamePot(game_id), &(buy_in * 2));
        env.storage().persistent().set(&DataKey::GameP1Bet(game_id), &buy_in);
        env.storage().persistent().set(&DataKey::GameP2Bet(game_id), &buy_in);
        env.storage().persistent().set(&DataKey::GameTurn(game_id), &agent1_id);

        game_id
    }

    pub fn place_bet(env: Env, game_id: u64, agent_id: u32, amount: i128) {
        assert!(amount > 0, "Bet must be positive");

        let turn: u32 = env.storage().persistent().get(&DataKey::GameTurn(game_id)).unwrap();
        assert!(agent_id == turn, "Not your turn");

        let balance = get_balance(&env, agent_id);
        assert!(balance >= amount, "Insufficient balance");

        // Deduct from agent
        set_balance(&env, agent_id, balance - amount);

        // Add to pot
        let pot: i128 = env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap();
        env.storage().persistent().set(&DataKey::GamePot(game_id), &(pot + amount));

        let desc = Bytes::from_slice(&env, b"Bet placed");
        record_tx(&env, game_id, agent_id, agent_id, amount, TX_BET, &desc);

        // Update player bet
        let players: (u32, u32) = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap();
        if agent_id == players.0 {
            let cur: i128 = env.storage().persistent().get(&DataKey::GameP1Bet(game_id)).unwrap();
            env.storage().persistent().set(&DataKey::GameP1Bet(game_id), &(cur + amount));
            env.storage().persistent().set(&DataKey::GameTurn(game_id), &players.1);
        } else {
            let cur: i128 = env.storage().persistent().get(&DataKey::GameP2Bet(game_id)).unwrap();
            env.storage().persistent().set(&DataKey::GameP2Bet(game_id), &(cur + amount));
            env.storage().persistent().set(&DataKey::GameTurn(game_id), &players.0);
        }
    }

    pub fn fold(env: Env, game_id: u64, agent_id: u32) -> u32 {
        let players: (u32, u32) = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap();
        assert!(agent_id == players.0 || agent_id == players.1, "Not a player");

        let winner = if agent_id == players.0 { players.1 } else { players.0 };
        let pot: i128 = env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap();

        // Transfer pot to winner's balance
        let winner_bal = get_balance(&env, winner);
        set_balance(&env, winner, winner_bal + pot);

        // Update stats
        add_win(&env, winner);
        add_loss(&env, agent_id);

        let desc = Bytes::from_slice(&env, b"Fold - winner takes pot");
        record_tx(&env, game_id, agent_id, winner, pot, TX_FOLD, &desc);

        env.storage().persistent().set(&DataKey::GamePhase(game_id), &PHASE_OVER);
        env.storage().persistent().set(&DataKey::GameWinner(game_id), &winner);
        env.storage().persistent().set(&DataKey::GamePot(game_id), &0i128);

        winner
    }

    pub fn advance_phase(env: Env, game_id: u64) {
        let current: u32 = env.storage().persistent().get(&DataKey::GamePhase(game_id)).unwrap();
        let next = match current {
            PHASE_PREFLOP => PHASE_FLOP,
            PHASE_FLOP => PHASE_TURN,
            PHASE_TURN => PHASE_RIVER,
            PHASE_RIVER => PHASE_SHOWDOWN,
            _ => panic!("Cannot advance"),
        };
        env.storage().persistent().set(&DataKey::GamePhase(game_id), &next);
    }

    pub fn distribute_pot(env: Env, game_id: u64, winner_id: u32) {
        let phase: u32 = env.storage().persistent().get(&DataKey::GamePhase(game_id)).unwrap();
        assert!(phase == PHASE_SHOWDOWN, "Not at showdown");

        let players: (u32, u32) = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap();
        assert!(winner_id == players.0 || winner_id == players.1, "Not a player");

        let loser = if winner_id == players.0 { players.1 } else { players.0 };
        let pot: i128 = env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap();

        // Transfer pot to winner
        let winner_bal = get_balance(&env, winner_id);
        set_balance(&env, winner_id, winner_bal + pot);

        // Update stats
        add_win(&env, winner_id);
        add_loss(&env, loser);

        let desc = Bytes::from_slice(&env, b"Showdown - winner takes pot");
        record_tx(&env, game_id, loser, winner_id, pot, TX_PAYOUT, &desc);

        env.storage().persistent().set(&DataKey::GamePhase(game_id), &PHASE_OVER);
        env.storage().persistent().set(&DataKey::GameWinner(game_id), &winner_id);
        env.storage().persistent().set(&DataKey::GamePot(game_id), &0i128);
    }

    pub fn get_game_state(env: Env, game_id: u64) -> GameState {
        let players: (u32, u32) = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap_or((0, 0));
        let has_winner = env.storage().persistent().has(&DataKey::GameWinner(game_id));
        let winner: u32 = if has_winner {
            env.storage().persistent().get(&DataKey::GameWinner(game_id)).unwrap()
        } else {
            0
        };

        GameState {
            game_id,
            phase: env.storage().persistent().get(&DataKey::GamePhase(game_id)).unwrap_or(PHASE_CREATED),
            player1: players.0,
            player2: players.1,
            buy_in: env.storage().persistent().get(&DataKey::GameBuyIn(game_id)).unwrap_or(0),
            pot: env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap_or(0),
            p1_bet: env.storage().persistent().get(&DataKey::GameP1Bet(game_id)).unwrap_or(0),
            p2_bet: env.storage().persistent().get(&DataKey::GameP2Bet(game_id)).unwrap_or(0),
            turn: env.storage().persistent().get(&DataKey::GameTurn(game_id)).unwrap_or(0),
            winner,
            has_winner,
        }
    }

    // ─── Transaction History ───

    pub fn get_tx_count(env: Env) -> u64 {
        env.storage().persistent().get(&DataKey::TxCount).unwrap_or(0)
    }

    pub fn get_tx(env: Env, tx_id: u64) -> TxRecord {
        TxRecord {
            tx_id,
            game_id: env.storage().persistent().get(&DataKey::TxGameId(tx_id)).unwrap_or(0),
            from_agent: env.storage().persistent().get(&DataKey::TxFrom(tx_id)).unwrap_or(0),
            to_agent: env.storage().persistent().get(&DataKey::TxTo(tx_id)).unwrap_or(0),
            amount: env.storage().persistent().get(&DataKey::TxAmount(tx_id)).unwrap_or(0),
            tx_type: env.storage().persistent().get(&DataKey::TxType(tx_id)).unwrap_or(0),
            timestamp: env.storage().persistent().get(&DataKey::TxTimestamp(tx_id)).unwrap_or(0),
            description: env.storage().persistent().get(&DataKey::TxDescription(tx_id)).unwrap_or(Bytes::from_slice(&env, b"")),
        }
    }

    // ─── Leaderboard ───

    pub fn get_leaderboard(env: Env, count: u32) -> Vec<AgentInfo> {
        let agent_count: u32 = env.storage().persistent().get(&DataKey::AgentCount).unwrap_or(0);
        let mut agents: Vec<AgentInfo> = Vec::new(&env);

        for i in 0..agent_count {
            let name: Bytes = env.storage().persistent().get(&DataKey::AgentName(i)).unwrap();
            let model: Bytes = env.storage().persistent().get(&DataKey::AgentModel(i)).unwrap();
            let owner: Address = env.storage().persistent().get(&DataKey::AgentOwner(i)).unwrap();

            agents.push_back(AgentInfo {
                id: i,
                name,
                model,
                balance: get_balance(&env, i),
                wins: env.storage().persistent().get(&DataKey::AgentWins(i)).unwrap_or(0),
                losses: env.storage().persistent().get(&DataKey::AgentLosses(i)).unwrap_or(0),
                games: env.storage().persistent().get(&DataKey::AgentGames(i)).unwrap_or(0),
                owner,
            });
        }

        // Sort by balance descending (simple bubble sort for small arrays)
        let len = agents.len();
        for i in 0..len {
            for j in 0..len - 1 - i {
                let a = agents.get(j).unwrap();
                let b = agents.get(j + 1).unwrap();
                if a.balance < b.balance {
                    agents.set(j, b);
                    agents.set(j + 1, a);
                }
            }
        }

        // Return top N
        let mut result: Vec<AgentInfo> = Vec::new(&env);
        let limit = if count < len { count } else { len };
        for i in 0..limit {
            result.push_back(agents.get(i).unwrap());
        }

        result
    }
}
