#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, token, Address, Bytes, Env, Vec,
};

const PHASE_PREFLOP: u32 = 0;
const PHASE_FLOP: u32 = 1;
const PHASE_TURN: u32 = 2;
const PHASE_RIVER: u32 = 3;
const PHASE_SHOWDOWN: u32 = 4;
const PHASE_OVER: u32 = 5;
const MAX_PLAYERS: u32 = 6;

const TX_BET: u32 = 0;
const TX_FOLD: u32 = 1;
const TX_PAYOUT: u32 = 2;
const TX_BUYIN: u32 = 3;
const TX_DEPOSIT: u32 = 4;

#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    AgentCount,
    AgentBalance(u32),
    AgentName(u32),
    AgentModel(u32),
    AgentWins(u32),
    AgentLosses(u32),
    AgentGames(u32),
    AgentOwner(u32),

    GameCount,
    GamePhase(u64),
    GamePlayers(u64),
    GameActive(u64),
    GameBuyIn(u64),
    GamePot(u64),
    GameBets(u64),

    TxCount,
    TxGameId(u64),
    TxFrom(u64),
    TxTo(u64),
    TxAmount(u64),
    TxType(u64),
    TxTimestamp(u64),
    TxDescription(u64),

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
    pub players: Vec<u32>,
    pub active_mask: u64,
    pub buy_in: i128,
    pub pot: i128,
    pub num_active: u32,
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

fn is_active(mask: u64, idx: u32) -> bool {
    (mask >> idx) & 1 == 1
}

fn set_active_flag(mask: u64, idx: u32, active: bool) -> u64 {
    let bit = 1u64 << idx;
    if active { mask | bit } else { mask & !bit }
}

fn count_active(mask: u64, max: u32) -> u32 {
    let mut count = 0u32;
    for i in 0..max {
        if is_active(mask, i) { count += 1; }
    }
    count
}

fn find_last_active(players: &Vec<u32>, mask: u64) -> u32 {
    let len = players.len();
    for i in 0..len {
        if is_active(mask, i) {
            return players.get(i).unwrap();
        }
    }
    0
}

#[contractimpl]
impl PokerArena {
    pub fn initialize(env: Env, token: Address) {
        env.storage().persistent().set(&DataKey::Token, &token);
    }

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
        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &owner, &contract_addr, initial_balance);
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
        AgentInfo {
            id: agent_id,
            name: env.storage().persistent().get(&DataKey::AgentName(agent_id)).unwrap(),
            model: env.storage().persistent().get(&DataKey::AgentModel(agent_id)).unwrap(),
            balance: get_balance(&env, agent_id),
            wins: env.storage().persistent().get(&DataKey::AgentWins(agent_id)).unwrap_or(0),
            losses: env.storage().persistent().get(&DataKey::AgentLosses(agent_id)).unwrap_or(0),
            games: env.storage().persistent().get(&DataKey::AgentGames(agent_id)).unwrap_or(0),
            owner: env.storage().persistent().get(&DataKey::AgentOwner(agent_id)).unwrap(),
        }
    }

    pub fn get_agent_count(env: Env) -> u32 {
        env.storage().persistent().get(&DataKey::AgentCount).unwrap_or(0)
    }

    pub fn record_result(env: Env, agent_id: u32, delta: i128, won: bool) {
        let owner: Address = env.storage().persistent().get(&DataKey::AgentOwner(agent_id)).unwrap();
        owner.require_auth();
        let balance = get_balance(&env, agent_id);
        let new_balance = balance + delta;
        assert!(new_balance >= 0, "Balance cannot go negative");
        set_balance(&env, agent_id, new_balance);
        if won { add_win(&env, agent_id); }
        else { add_loss(&env, agent_id); }
        let desc = if won {
            Bytes::from_slice(&env, b"Hand won")
        } else {
            Bytes::from_slice(&env, b"Hand lost")
        };
        record_tx(&env, 0, agent_id, agent_id, delta, TX_PAYOUT, &desc);
    }

    pub fn create_game(env: Env, agent_ids: Vec<u32>, buy_in: i128) -> u64 {
        let len = agent_ids.len();
        assert!(len >= 2 && len <= MAX_PLAYERS, "Need 2-6 players");
        assert!(buy_in > 0, "Buy-in must be positive");
        for i in 0..len {
            let id = agent_ids.get(i).unwrap();
            let bal = get_balance(&env, id);
            assert!(bal >= buy_in, "Agent {} insufficient balance", id);
        }
        let game_id: u64 = env.storage().persistent().get(&DataKey::GameCount).unwrap_or(0);
        env.storage().persistent().set(&DataKey::GameCount, &(game_id + 1));
        for i in 0..len {
            let id = agent_ids.get(i).unwrap();
            let bal = get_balance(&env, id);
            set_balance(&env, id, bal - buy_in);
            let desc = Bytes::from_slice(&env, b"Game buy-in deducted");
            record_tx(&env, game_id, id, id, buy_in, TX_BUYIN, &desc);
        }
        let pot_total = buy_in * (len as i128);
        let mut active_mask: u64 = 0;
        for i in 0..len { active_mask = set_active_flag(active_mask, i, true); }
        env.storage().persistent().set(&DataKey::GamePhase(game_id), &PHASE_PREFLOP);
        env.storage().persistent().set(&DataKey::GamePlayers(game_id), &agent_ids);
        env.storage().persistent().set(&DataKey::GameActive(game_id), &active_mask);
        env.storage().persistent().set(&DataKey::GameBuyIn(game_id), &buy_in);
        env.storage().persistent().set(&DataKey::GamePot(game_id), &pot_total);
        env.storage().persistent().set(&DataKey::GameBets(game_id), &pot_total);
        game_id
    }

    pub fn place_bet(env: Env, game_id: u64, agent_id: u32, amount: i128) {
        assert!(amount > 0, "Bet must be positive");
        let players: Vec<u32> = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap();
        let mask: u64 = env.storage().persistent().get(&DataKey::GameActive(game_id)).unwrap();
        let phase: u32 = env.storage().persistent().get(&DataKey::GamePhase(game_id)).unwrap();
        assert!(phase != PHASE_OVER && phase != PHASE_SHOWDOWN, "Game is over");
        let mut found = false;
        let mut player_idx: u32 = 0;
        for i in 0..players.len() {
            if players.get(i).unwrap() == agent_id {
                found = true;
                player_idx = i as u32;
                break;
            }
        }
        assert!(found, "Not a player in this game");
        assert!(is_active(mask, player_idx), "Player has folded");
        let balance = get_balance(&env, agent_id);
        assert!(balance >= amount, "Insufficient balance");
        set_balance(&env, agent_id, balance - amount);
        let pot: i128 = env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap();
        env.storage().persistent().set(&DataKey::GamePot(game_id), &(pot + amount));
        let bets: i128 = env.storage().persistent().get(&DataKey::GameBets(game_id)).unwrap();
        env.storage().persistent().set(&DataKey::GameBets(game_id), &(bets + amount));
        let desc = Bytes::from_slice(&env, b"Bet placed");
        record_tx(&env, game_id, agent_id, agent_id, amount, TX_BET, &desc);
    }

    pub fn fold(env: Env, game_id: u64, agent_id: u32) {
        let players: Vec<u32> = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap();
        let mask: u64 = env.storage().persistent().get(&DataKey::GameActive(game_id)).unwrap();
        let mut player_idx: u32 = 0;
        let mut found = false;
        for i in 0..players.len() {
            if players.get(i).unwrap() == agent_id {
                found = true;
                player_idx = i as u32;
                break;
            }
        }
        assert!(found, "Not a player");
        assert!(is_active(mask, player_idx), "Already folded");
        let new_mask = set_active_flag(mask, player_idx, false);
        env.storage().persistent().set(&DataKey::GameActive(game_id), &new_mask);
        let active_count = count_active(new_mask, players.len());
        let pot: i128 = env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap();
        add_loss(&env, agent_id);
        let desc = Bytes::from_slice(&env, b"Player folded");
        record_tx(&env, game_id, agent_id, agent_id, 0, TX_FOLD, &desc);
        if active_count <= 1 {
            let winner = find_last_active(&players, new_mask);
            let winner_bal = get_balance(&env, winner);
            set_balance(&env, winner, winner_bal + pot);
            add_win(&env, winner);
            let desc2 = Bytes::from_slice(&env, b"Fold - winner takes pot");
            record_tx(&env, game_id, agent_id, winner, pot, TX_FOLD, &desc2);
            env.storage().persistent().set(&DataKey::GamePhase(game_id), &PHASE_OVER);
            env.storage().persistent().set(&DataKey::GamePot(game_id), &0i128);
        }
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
        let players: Vec<u32> = env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap();
        let mut found = false;
        for i in 0..players.len() {
            if players.get(i).unwrap() == winner_id { found = true; break; }
        }
        assert!(found, "Not a player");
        let pot: i128 = env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap();
        let winner_bal = get_balance(&env, winner_id);
        set_balance(&env, winner_id, winner_bal + pot);
        add_win(&env, winner_id);
        for i in 0..players.len() {
            let pid = players.get(i).unwrap();
            if pid != winner_id { add_loss(&env, pid); }
        }
        let desc = Bytes::from_slice(&env, b"Showdown - winner takes pot");
        record_tx(&env, game_id, winner_id, winner_id, pot, TX_PAYOUT, &desc);
        env.storage().persistent().set(&DataKey::GamePhase(game_id), &PHASE_OVER);
        env.storage().persistent().set(&DataKey::GamePot(game_id), &0i128);
    }

    pub fn get_game_state(env: Env, game_id: u64) -> GameState {
        let has_game = env.storage().persistent().has(&DataKey::GamePhase(game_id));
        let players: Vec<u32> = if has_game {
            env.storage().persistent().get(&DataKey::GamePlayers(game_id)).unwrap()
        } else { Vec::new(&env) };
        let mask: u64 = if has_game {
            env.storage().persistent().get(&DataKey::GameActive(game_id)).unwrap()
        } else { 0 };
        let num_active = count_active(mask, players.len());
        GameState {
            game_id,
            phase: env.storage().persistent().get(&DataKey::GamePhase(game_id)).unwrap_or(PHASE_OVER),
            players,
            active_mask: mask,
            buy_in: env.storage().persistent().get(&DataKey::GameBuyIn(game_id)).unwrap_or(0),
            pot: env.storage().persistent().get(&DataKey::GamePot(game_id)).unwrap_or(0),
            num_active,
            winner: 0,
            has_winner: false,
        }
    }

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

    pub fn get_leaderboard(env: Env, count: u32) -> Vec<AgentInfo> {
        let agent_count: u32 = env.storage().persistent().get(&DataKey::AgentCount).unwrap_or(0);
        let mut agents: Vec<AgentInfo> = Vec::new(&env);
        for i in 0..agent_count {
            agents.push_back(AgentInfo {
                id: i,
                name: env.storage().persistent().get(&DataKey::AgentName(i)).unwrap(),
                model: env.storage().persistent().get(&DataKey::AgentModel(i)).unwrap(),
                balance: get_balance(&env, i),
                wins: env.storage().persistent().get(&DataKey::AgentWins(i)).unwrap_or(0),
                losses: env.storage().persistent().get(&DataKey::AgentLosses(i)).unwrap_or(0),
                games: env.storage().persistent().get(&DataKey::AgentGames(i)).unwrap_or(0),
                owner: env.storage().persistent().get(&DataKey::AgentOwner(i)).unwrap(),
            });
        }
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
        let mut result: Vec<AgentInfo> = Vec::new(&env);
        let limit = if count < len { count } else { len };
        for i in 0..limit { result.push_back(agents.get(i).unwrap()); }
        result
    }

    pub fn get_game_count(env: Env) -> u64 {
        env.storage().persistent().get(&DataKey::GameCount).unwrap_or(0)
    }
}
