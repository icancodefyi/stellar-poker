import * as StellarSdk from '@stellar/stellar-sdk';
import { isConnected, getAddress, signTransaction } from '@stellar/freighter-api';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';
const CONTRACT_ID = 'CBCJ66WR2RCQHBT5ZVPM3QBS42WSB6L7LRYKAW4BREL3QLEEIDEHNT25';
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
    return arg;
  });

  txBuilder = txBuilder.addOperation(
    contract.call(fnName, ...contractArgs)
  );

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

export async function createGame(buyIn) {
  const { address } = await getAddress();
  const result = await invokeContractFreighter('create_game', [
    address,
    buyIn,
  ]);

  if (!result || result.status === 'ERROR') throw new Error('Failed to create game');
  return result;
}

export async function joinGame(gameId) {
  const { address } = await getAddress();
  const result = await invokeContractFreighter('join_game', [
    gameId,
    address,
  ]);

  if (!result || result.status === 'ERROR') throw new Error('Failed to join game');
  return result;
}

export async function placeBet(gameId, amount) {
  const { address } = await getAddress();
  const result = await invokeContractFreighter('place_bet', [
    gameId,
    address,
    amount,
  ]);

  if (!result || result.status === 'ERROR') throw new Error('Failed to place bet');
  return result;
}

export async function fold(gameId) {
  const { address } = await getAddress();
  const result = await invokeContractFreighter('fold', [
    gameId,
    address,
  ]);

  if (!result || result.status === 'ERROR') throw new Error('Failed to fold');
  return result;
}

export async function advancePhase(gameId) {
  const result = await invokeContractFreighter('advance_phase', [
    gameId,
  ]);

  if (!result || result.status === 'ERROR') throw new Error('Failed to advance phase');
  return result;
}

export async function distributePot(gameId, winnerAddress) {
  const result = await invokeContractFreighter('distribute_pot', [
    gameId,
    winnerAddress,
  ]);

  if (!result || result.status === 'ERROR') throw new Error('Failed to distribute pot');
  return result;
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
