import * as StellarSdk from '@stellar/stellar-sdk';
import { getAddress, signTransaction, isConnected } from '@stellar/freighter-api';

const RPC_URL = import.meta.env.VITE_STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = import.meta.env.VITE_STELLAR_NETWORK || 'Test SDF Network ; September 2015';
const CONTRACT_ID = import.meta.env.VITE_CONTRACT_ID || '';
const XLM_TOKEN = import.meta.env.VITE_XLM_TOKEN || '';

const server = new StellarSdk.rpc.Server(RPC_URL);

async function invokeContractFreighter(fnName, args) {
  const { address: senderAddress } = await getAddress();
  const sourceAccount = await server.getAccount(senderAddress);

  let txBuilder = new StellarSdk.TransactionBuilder(sourceAccount, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  });

  const contractArgs = args.map(arg => {
    if (typeof arg === 'string' && arg.length === 56 && arg.startsWith('G')) {
      return StellarSdk.Address.fromString(arg);
    }
    if (typeof arg === 'number' || typeof arg === 'bigint') {
      return StellarSdk.nativeToScVal(arg, { type: 'i128' });
    }
    if (typeof arg === 'string') {
      return StellarSdk.nativeToScVal(arg, { type: 'string' });
    }
    if (arg === null || arg === undefined) {
      return StellarSdk.nativeToScVal(null, { type: 'i128' });
    }
    if (arg.address) {
      return arg;
    }
    return arg;
  });

  txBuilder = txBuilder.addOperation(contract.call(fnName, ...contractArgs));
  const tx = txBuilder.setTimeout(300).build();
  let preparedTx = await server.prepareTransaction(tx);

  const signedXDR = await signTransaction(preparedTx.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
  });

  const signedTx = StellarSdk.TransactionBuilder.fromXDR(signedXDR, NETWORK_PASSPHRASE);
  const result = await server.sendTransaction(signedTx);

  if (result.status === 'ERROR') {
    throw new Error(`Transaction failed: ${result.error || JSON.stringify(result)}`);
  }

  let txResult;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    txResult = await server.getTransaction(result.hash);
    if (txResult.status !== 'NOT_FOUND') break;
  }

  return { ...txResult, hash: result.hash };
}

function parseScVal(val) {
  if (!val) return null;
  const name = val.switch().name;
  if (name === 'void') return null;
  if (name === 'bool') return val.b();
  if (name === 'u32') return val.u32();
  if (name === 'i32') return val.i32();
  if (name === 'u64') return Number(val.u64());
  if (name === 'i64') return Number(val.i64());
  if (name === 'i128') {
    const hi = val.i128().getHi();
    const lo = val.i128().getLo();
    return Number(BigInt(hi) * BigInt(2) ** BigInt(64) + BigInt(lo));
  }
  if (name === 'address') return StellarSdk.StrKey.encodeEd25519PublicKey(val.address().ed25519());
  if (name === 'string') return val.string();
  if (name === 'symbol') return val.symbol();
  if (name === 'option') {
    if (val.option().some) return parseScVal(val.option().some);
    return null;
  }
  if (name === 'vec') {
    const vec = val.vec();
    if (!vec) return [];
    return vec.map(v => parseScVal(v));
  }
  if (name === 'struct') {
    const s = val.struct();
    if (!s) return {};
    const obj = {};
    s.forEach((k, v) => { obj[parseScVal(k)] = parseScVal(v); });
    return obj;
  }
  if (name === 'map') {
    const m = val.map();
    if (!m) return {};
    const obj = {};
    m.forEach((k, v) => { obj[parseScVal(k)] = parseScVal(v); });
    return obj;
  }
  return null;
}

async function simulateQuery(fnName, args) {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const source = await server.getAccount('GBZXN7RPJVFV3Y4P7YFYNK5X5XQN4Q2OCV44P5PBYKXNI5CJ4CZH7JLM');
  const tx = new StellarSdk.TransactionBuilder(source, { fee: '100', networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(contract.call(fnName, ...args.map(arg => {
      if (typeof arg === 'string' && arg.length === 56 && arg.startsWith('G')) {
        return StellarSdk.Address.fromString(arg);
      }
      if (typeof arg === 'number' || arg === 'bigint') {
        return StellarSdk.nativeToScVal(arg, { type: 'i128' });
      }
      if (typeof arg === 'string') {
        return StellarSdk.nativeToScVal(arg, { type: 'string' });
      }
      if (typeof arg === 'object' && arg !== null) {
        return arg;
      }
      return arg;
    })))
    .setTimeout(30)
    .build();

  const result = await server.simulateTransaction(tx);
  if (result.error) throw new Error(result.error);
  return result.result?.retval ?? null;
}

// ─── Wallet ───

export async function checkFreighter() {
  try {
    const { isConnected: connected } = await isConnected();
    if (!connected) return { connected: false };
    const { address } = await getAddress();
    return { connected: true, address };
  } catch {
    return { connected: false };
  }
}

// ─── Agent Functions ───

export async function createAgent(name, model, initialBalance) {
  const { address } = await getAddress();
  return invokeContractFreighter('create_agent', [
    StellarSdk.Address.fromString(address),
    name,
    model,
    initialBalance,
  ]);
}

export async function getAgent(agentId) {
  const val = await simulateQuery('get_agent', [agentId]);
  if (!val) return null;
  const s = val.struct();
  if (!s) return null;
  const fields = {};
  const keys = ['id', 'name', 'model', 'balance', 'wins', 'losses', 'games', 'owner'];
  let i = 0;
  s.forEach((_k, v) => { fields[keys[i]] = parseScVal(v); i++; });
  return fields;
}

export async function getAgentCount() {
  const val = await simulateQuery('get_agent_count', []);
  return val?.u32() ?? 0;
}

// ─── Game Functions ───

export async function createGame(agentIds, buyIn) {
  return invokeContractFreighter('create_game', [agentIds, buyIn]);
}

export async function placeBet(gameId, agentId, amount) {
  return invokeContractFreighter('place_bet', [gameId, agentId, amount]);
}

export async function foldAgent(gameId, agentId) {
  return invokeContractFreighter('fold', [gameId, agentId]);
}

export async function advancePhase(gameId) {
  return invokeContractFreighter('advance_phase', [gameId]);
}

export async function distributePot(gameId, winnerId) {
  return invokeContractFreighter('distribute_pot', [gameId, winnerId]);
}

export async function getGameState(gameId) {
  const val = await simulateQuery('get_game_state', [gameId]);
  if (!val) return null;
  const s = val.struct();
  if (!s) return null;
  const keys = ['game_id', 'phase', 'players', 'active_mask', 'buy_in', 'pot', 'num_active', 'winner', 'has_winner'];
  const fields = {};
  let i = 0;
  s.forEach((_k, v) => { fields[keys[i]] = parseScVal(v); i++; });
  return fields;
}

export async function getGameCount() {
  const val = await simulateQuery('get_game_count', []);
  return Number(val?.u64() ?? 0);
}

// ─── Transaction History ───

export async function getTxCount() {
  const val = await simulateQuery('get_tx_count', []);
  return Number(val?.u64() ?? 0);
}

export async function getTx(txId) {
  const val = await simulateQuery('get_tx', [txId]);
  if (!val) return null;
  const s = val.struct();
  if (!s) return null;
  const keys = ['tx_id', 'game_id', 'from_agent', 'to_agent', 'amount', 'tx_type', 'timestamp', 'description'];
  const fields = {};
  let i = 0;
  s.forEach((_k, v) => { fields[keys[i]] = parseScVal(v); i++; });
  return fields;
}

// ─── Leaderboard ───

export async function getLeaderboard(count = 10) {
  const val = await simulateQuery('get_leaderboard', [count]);
  if (!val) return [];
  const vec = val.vec();
  if (!vec) return [];
  return vec.map(item => {
    const s = item.struct();
    if (!s) return null;
    const keys = ['id', 'name', 'model', 'balance', 'wins', 'losses', 'games', 'owner'];
    const fields = {};
    let i = 0;
    s.forEach((_k, v) => { fields[keys[i]] = parseScVal(v); i++; });
    return fields;
  }).filter(Boolean);
}

export function getContractId() { return CONTRACT_ID; }
export function getXlmTokenAddress() { return XLM_TOKEN; }
export function getNetworkPassphrase() { return NETWORK_PASSPHRASE; }

export const TX_TYPES = {
  0: 'BET',
  1: 'FOLD',
  2: 'PAYOUT',
  3: 'BUY-IN',
  4: 'DEPOSIT',
};

export const PHASE_NAMES = {
  0: 'PREFLOP',
  1: 'FLOP',
  2: 'TURN',
  3: 'RIVER',
  4: 'SHOWDOWN',
  5: 'OVER',
};
