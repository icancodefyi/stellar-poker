import * as StellarSdk from '@stellar/stellar-sdk';
import { getAddress, signTransaction } from '@stellar/freighter-api';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';
const CONTRACT_ID = 'CCR3ZJ57U4T3BHSXVKVBPSS4NHEEMMVIPV63KHNDCNSTLHP7X6KX6PHS';
const XLM_TOKEN = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

const server = new StellarSdk.rpc.Server(RPC_URL);

async function invokeContractFreighter(fnName, args) {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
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

  return txResult;
}

function parseScVal(val) {
  if (!val) return null;
  const name = val.switch().name;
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
  if (name === 'bytes') {
    const b = val.bytes();
    try {
      return new TextDecoder().decode(b);
    } catch {
      return b.toString('base64');
    }
  }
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
  if (name === 'tuple') {
    const t = val.tuple();
    if (!t) return [];
    return t.map(v => parseScVal(v));
  }
  return val.toXDR().toString('base64');
}

// ─── Agent Functions ───

export async function createAgent(name, model, initialBalance) {
  const { address } = await getAddress();
  return invokeContractFreighter('create_agent', [
    address,
    name,
    model,
    initialBalance,
  ]);
}

export async function getAgent(agentId) {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const result = await server.simulateTransaction(
    new StellarSdk.TransactionBuilder(
      await server.getAccount('GAAAAAAAAGAAAAAAAABAAAAAAAAAAAAAAAABAAAAAAA'),
      { fee: '100', networkPassphrase: NETWORK_PASSPHRASE }
    )
      .addOperation(contract.call('get_agent', StellarSdk.nativeToScVal(agentId, { type: 'u32' })))
      .setTimeout(30)
      .build()
  );

  if (result.error) throw new Error(result.error);
  if (!result.result?.retval) return null;

  const s = result.result.retval.struct();
  if (!s) return null;

  const fields = {};
  const keys = ['id', 'name', 'model', 'balance', 'wins', 'losses', 'games', 'owner'];
  let i = 0;
  s.forEach((_k, v) => {
    fields[keys[i]] = parseScVal(v);
    i++;
  });

  return fields;
}

export async function getAgentCount() {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const result = await server.simulateTransaction(
    new StellarSdk.TransactionBuilder(
      await server.getAccount('GAAAAAAAAGAAAAAAAABAAAAAAAAAAAAAAAABAAAAAAA'),
      { fee: '100', networkPassphrase: NETWORK_PASSPHRASE }
    )
      .addOperation(contract.call('get_agent_count'))
      .setTimeout(30)
      .build()
  );

  if (result.error) throw new Error(result.error);
  return result.result?.retval?.u32() ?? 0;
}

// ─── Game Functions ───

export async function createGame(agent1Id, agent2Id, buyIn) {
  return invokeContractFreighter('create_game', [agent1Id, agent2Id, buyIn]);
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
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const result = await server.simulateTransaction(
    new StellarSdk.TransactionBuilder(
      await server.getAccount('GAAAAAAAAGAAAAAAAABAAAAAAAAAAAAAAAABAAAAAAA'),
      { fee: '100', networkPassphrase: NETWORK_PASSPHRASE }
    )
      .addOperation(contract.call('get_game_state', StellarSdk.nativeToScVal(gameId, { type: 'u64' })))
      .setTimeout(30)
      .build()
  );

  if (result.error) throw new Error(result.error);
  if (!result.result?.retval) return null;

  const s = result.result.retval.struct();
  if (!s) return null;

  const keys = ['game_id', 'phase', 'player1', 'player2', 'buy_in', 'pot', 'p1_bet', 'p2_bet', 'turn', 'winner', 'has_winner'];
  const fields = {};
  let i = 0;
  s.forEach((_k, v) => {
    fields[keys[i]] = parseScVal(v);
    i++;
  });

  return fields;
}

// ─── Transaction History ───

export async function getTxCount() {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const result = await server.simulateTransaction(
    new StellarSdk.TransactionBuilder(
      await server.getAccount('GAAAAAAAAGAAAAAAAABAAAAAAAAAAAAAAAABAAAAAAA'),
      { fee: '100', networkPassphrase: NETWORK_PASSPHRASE }
    )
      .addOperation(contract.call('get_tx_count'))
      .setTimeout(30)
      .build()
  );

  if (result.error) throw new Error(result.error);
  return result.result?.retval?.u64?.() ?? 0;
}

export async function getTx(txId) {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const result = await server.simulateTransaction(
    new StellarSdk.TransactionBuilder(
      await server.getAccount('GAAAAAAAAGAAAAAAAABAAAAAAAAAAAAAAAABAAAAAAA'),
      { fee: '100', networkPassphrase: NETWORK_PASSPHRASE }
    )
      .addOperation(contract.call('get_tx', StellarSdk.nativeToScVal(txId, { type: 'u64' })))
      .setTimeout(30)
      .build()
  );

  if (result.error) throw new Error(result.error);
  if (!result.result?.retval) return null;

  const s = result.result.retval.struct();
  if (!s) return null;

  const keys = ['tx_id', 'game_id', 'from_agent', 'to_agent', 'amount', 'tx_type', 'timestamp', 'description'];
  const fields = {};
  let i = 0;
  s.forEach((_k, v) => {
    fields[keys[i]] = parseScVal(v);
    i++;
  });

  return fields;
}

// ─── Leaderboard ───

export async function getLeaderboard(count = 10) {
  const contract = new StellarSdk.Contract(CONTRACT_ID);
  const result = await server.simulateTransaction(
    new StellarSdk.TransactionBuilder(
      await server.getAccount('GAAAAAAAAGAAAAAAAABAAAAAAAAAAAAAAAABAAAAAAA'),
      { fee: '100', networkPassphrase: NETWORK_PASSPHRASE }
    )
      .addOperation(contract.call('get_leaderboard', StellarSdk.nativeToScVal(count, { type: 'u32' })))
      .setTimeout(30)
      .build()
  );

  if (result.error) throw new Error(result.error);
  if (!result.result?.retval) return [];

  const vec = result.result.retval.vec();
  if (!vec) return [];

  return vec.map(item => {
    const s = item.struct();
    if (!s) return null;
    const keys = ['id', 'name', 'model', 'balance', 'wins', 'losses', 'games', 'owner'];
    const fields = {};
    let i = 0;
    s.forEach((_k, v) => {
      fields[keys[i]] = parseScVal(v);
      i++;
    });
    return fields;
  }).filter(Boolean);
}

export function getContractId() {
  return CONTRACT_ID;
}

export function getXlmTokenAddress() {
  return XLM_TOKEN;
}

export function getNetworkPassphrase() {
  return NETWORK_PASSPHRASE;
}

export const TX_TYPES = {
  0: 'BET',
  1: 'FOLD',
  2: 'PAYOUT',
  3: 'BUY-IN',
  4: 'DEPOSIT',
};
