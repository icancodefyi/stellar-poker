#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, token, Address, Bytes, Env,
};

const PHASE_CREATED: u32 = 0;
const PHASE_PREFLOP: u32 = 2;
const PHASE_FLOP: u32 = 3;
const PHASE_TURN: u32 = 4;
const PHASE_RIVER: u32 = 5;
const PHASE_SHOWDOWN: u32 = 6;
const PHASE_OVER: u32 = 7;

#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    GamePhase(u64),
    GameP1(u64),
    GameP2(u64),
    GameBuyIn(u64),
    GamePot(u64),
    GameP1Bet(u64),
    GameP2Bet(u64),
    GameP1Commit(u64),
    GameP2Commit(u64),
    GameTurn(u64),
    GameWinner(u64),
    GameCount,
    Token,
}

#[derive(Clone)]
#[contracttype]
pub struct GameState {
    pub game_id: u64,
    pub phase: u32,
    pub player1: Address,
    pub player2: Address,
    pub buy_in: i128,
    pub pot: i128,
    pub p1_bet: i128,
    pub p2_bet: i128,
    pub turn: Address,
    pub winner: Address,
    pub has_p2: bool,
    pub has_winner: bool,
}

#[contract]
pub struct PokerArena;

fn transfer_token(env: &Env, token: &Address, from: &Address, to: &Address, amount: i128) {
    let client = token::Client::new(env, token);
    client.transfer(from, to, &amount);
}

#[contractimpl]
impl PokerArena {
    pub fn initialize(env: Env, token: Address) {
        env.storage().persistent().set(&DataKey::Token, &token);
    }

    pub fn create_game(env: Env, creator: Address, buy_in: i128) -> u64 {
        creator.require_auth();
        assert!(buy_in > 0, "Buy-in must be positive");

        let game_id: u64 = env
            .storage()
            .persistent()
            .get(&DataKey::GameCount)
            .unwrap_or(0);
        env.storage()
            .persistent()
            .set(&DataKey::GameCount, &(game_id + 1));

        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &creator, &contract_addr, buy_in);

        env.storage()
            .persistent()
            .set(&DataKey::GamePhase(game_id), &PHASE_PREFLOP);
        env.storage()
            .persistent()
            .set(&DataKey::GameP1(game_id), &creator);
        env.storage()
            .persistent()
            .set(&DataKey::GameBuyIn(game_id), &buy_in);
        env.storage()
            .persistent()
            .set(&DataKey::GamePot(game_id), &buy_in);
        env.storage()
            .persistent()
            .set(&DataKey::GameP1Bet(game_id), &buy_in);
        env.storage()
            .persistent()
            .set(&DataKey::GameP2Bet(game_id), &0i128);
        env.storage()
            .persistent()
            .set(&DataKey::GameTurn(game_id), &creator);

        game_id
    }

    pub fn join_game(env: Env, game_id: u64, joiner: Address) {
        joiner.require_auth();

        let phase: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::GamePhase(game_id))
            .unwrap();
        assert!(phase == PHASE_PREFLOP, "Not accepting players");

        let player1: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP1(game_id))
            .unwrap();
        assert!(joiner != player1, "Cannot play yourself");

        let buy_in: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::GameBuyIn(game_id))
            .unwrap();
        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();

        transfer_token(&env, &token, &joiner, &contract_addr, buy_in);

        let new_pot = buy_in * 2;
        env.storage()
            .persistent()
            .set(&DataKey::GameP2(game_id), &joiner);
        env.storage()
            .persistent()
            .set(&DataKey::GamePot(game_id), &new_pot);
        env.storage()
            .persistent()
            .set(&DataKey::GameP2Bet(game_id), &buy_in);
        env.storage()
            .persistent()
            .set(&DataKey::GameTurn(game_id), &player1);
    }

    pub fn commit_cards(env: Env, game_id: u64, player: Address, card_hash: Bytes) {
        player.require_auth();

        let player1: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP1(game_id))
            .unwrap();
        let player2: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP2(game_id))
            .unwrap();

        if player == player1 {
            env.storage()
                .persistent()
                .set(&DataKey::GameP1Commit(game_id), &card_hash);
        } else if player == player2 {
            env.storage()
                .persistent()
                .set(&DataKey::GameP2Commit(game_id), &card_hash);
        } else {
            panic!("Not a player");
        }
    }

    pub fn place_bet(env: Env, game_id: u64, player: Address, amount: i128) {
        player.require_auth();
        assert!(amount > 0, "Bet must be positive");

        let turn: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameTurn(game_id))
            .unwrap();
        assert!(player == turn, "Not your turn");

        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &player, &contract_addr, amount);

        let pot: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::GamePot(game_id))
            .unwrap();
        env.storage()
            .persistent()
            .set(&DataKey::GamePot(game_id), &(pot + amount));

        let player1: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP1(game_id))
            .unwrap();
        let player2: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP2(game_id))
            .unwrap();

        if player == player1 {
            let cur: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::GameP1Bet(game_id))
                .unwrap();
            env.storage()
                .persistent()
                .set(&DataKey::GameP1Bet(game_id), &(cur + amount));
            env.storage()
                .persistent()
                .set(&DataKey::GameTurn(game_id), &player2);
        } else {
            let cur: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::GameP2Bet(game_id))
                .unwrap();
            env.storage()
                .persistent()
                .set(&DataKey::GameP2Bet(game_id), &(cur + amount));
            env.storage()
                .persistent()
                .set(&DataKey::GameTurn(game_id), &player1);
        }
    }

    pub fn fold(env: Env, game_id: u64, player: Address) -> Address {
        player.require_auth();

        let player1: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP1(game_id))
            .unwrap();
        let player2: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP2(game_id))
            .unwrap();

        let winner = if player == player1 {
            player2
        } else {
            player1
        };

        let pot: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::GamePot(game_id))
            .unwrap();
        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &contract_addr, &winner, pot);

        env.storage()
            .persistent()
            .set(&DataKey::GamePhase(game_id), &PHASE_OVER);
        env.storage()
            .persistent()
            .set(&DataKey::GameWinner(game_id), &winner);
        env.storage()
            .persistent()
            .set(&DataKey::GamePot(game_id), &0i128);

        winner
    }

    pub fn advance_phase(env: Env, game_id: u64) {
        let current: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::GamePhase(game_id))
            .unwrap();
        let next = match current {
            PHASE_PREFLOP => PHASE_FLOP,
            PHASE_FLOP => PHASE_TURN,
            PHASE_TURN => PHASE_RIVER,
            PHASE_RIVER => PHASE_SHOWDOWN,
            _ => panic!("Cannot advance"),
        };
        env.storage()
            .persistent()
            .set(&DataKey::GamePhase(game_id), &next);
    }

    pub fn distribute_pot(env: Env, game_id: u64, winner: Address) {
        let phase: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::GamePhase(game_id))
            .unwrap();
        assert!(phase == PHASE_SHOWDOWN, "Not at showdown");

        let player1: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP1(game_id))
            .unwrap();
        let player2: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP2(game_id))
            .unwrap();
        assert!(winner == player1 || winner == player2, "Not a player");

        let pot: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::GamePot(game_id))
            .unwrap();
        let token: Address = env.storage().persistent().get(&DataKey::Token).unwrap();
        let contract_addr = env.current_contract_address();
        transfer_token(&env, &token, &contract_addr, &winner, pot);

        env.storage()
            .persistent()
            .set(&DataKey::GamePhase(game_id), &PHASE_OVER);
        env.storage()
            .persistent()
            .set(&DataKey::GameWinner(game_id), &winner);
        env.storage()
            .persistent()
            .set(&DataKey::GamePot(game_id), &0i128);
    }

    pub fn get_game_state(env: Env, game_id: u64) -> GameState {
        let p1: Address = env
            .storage()
            .persistent()
            .get(&DataKey::GameP1(game_id))
            .unwrap();
        let has_p2 = env
            .storage()
            .persistent()
            .has(&DataKey::GameP2(game_id));
        let p2: Address = if has_p2 {
            env.storage()
                .persistent()
                .get(&DataKey::GameP2(game_id))
                .unwrap()
        } else {
            p1.clone()
        };
        let has_winner = env
            .storage()
            .persistent()
            .has(&DataKey::GameWinner(game_id));
        let winner: Address = if has_winner {
            env.storage()
                .persistent()
                .get(&DataKey::GameWinner(game_id))
                .unwrap()
        } else {
            p1.clone()
        };

        GameState {
            game_id,
            phase: env
                .storage()
                .persistent()
                .get(&DataKey::GamePhase(game_id))
                .unwrap_or(PHASE_CREATED),
            player1: p1.clone(),
            player2: p2,
            buy_in: env
                .storage()
                .persistent()
                .get(&DataKey::GameBuyIn(game_id))
                .unwrap_or(0),
            pot: env
                .storage()
                .persistent()
                .get(&DataKey::GamePot(game_id))
                .unwrap_or(0),
            p1_bet: env
                .storage()
                .persistent()
                .get(&DataKey::GameP1Bet(game_id))
                .unwrap_or(0),
            p2_bet: env
                .storage()
                .persistent()
                .get(&DataKey::GameP2Bet(game_id))
                .unwrap_or(0),
            turn: env
                .storage()
                .persistent()
                .get(&DataKey::GameTurn(game_id))
                .unwrap_or(p1),
            winner,
            has_p2,
            has_winner,
        }
    }
}
