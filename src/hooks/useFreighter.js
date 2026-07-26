import { useState, useEffect, useCallback } from 'react';
import {
  isConnected as checkIsConnected,
  requestAccess,
  getAddress,
  getNetwork,
} from '@stellar/freighter-api';
import * as StellarSdk from '@stellar/stellar-sdk';

const NETWORK_MAP = {
  'Test Net': 'TESTNET',
  'Main Net': 'MAINNET',
  'Future Net': 'FUTURENET',
};

export function useFreighter() {
  const [address, setAddress] = useState(null);
  const [network, setNetwork] = useState(null);
  const [balance, setBalance] = useState(null);
  const [isFreighterInstalled, setIsFreighterInstalled] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const result = await checkIsConnected();
        if (!active) return;

        const installed = result.isConnected === true;
        setIsFreighterInstalled(installed);

        if (installed) {
          const addrResult = await getAddress();
          if (!active) return;

          if (addrResult.error) {
            setIsFreighterInstalled(false);
            setIsLoading(false);
            return;
          }

          const netResult = await getNetwork();
          if (!active) return;

          setAddress(addrResult.address);
          setNetwork(NETWORK_MAP[netResult.network] || netResult.network);
        }
      } catch (err) {
        if (!active) return;
        console.error('Freighter init failed:', err);
        setIsFreighterInstalled(false);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    init();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!address || !network) return;
    let active = true;

    async function loadBalance() {
      try {
        const horizonUrl = network === 'TESTNET'
          ? 'https://horizon-testnet.stellar.org'
          : 'https://horizon.stellar.org';

        const server = new StellarSdk.Horizon.Server(horizonUrl);
        const account = await server.loadAccount(address);
        const native = account.balances.find(b => b.asset_type === 'native');
        if (active) setBalance(native ? native.balance : '0');
      } catch (err) {
        console.error('Balance fetch failed:', err);
        if (active) setBalance('0');
      }
    }

    loadBalance();
    return () => { active = false; };
  }, [address, network]);

  const connect = useCallback(async () => {
    setError(null);
    setIsConnecting(true);

    try {
      const accessResult = await requestAccess();

      if (accessResult.error) {
        setError(accessResult.error || 'User denied access');
        setIsConnecting(false);
        return;
      }

      const netResult = await getNetwork();

      setAddress(accessResult.address);
      setNetwork(NETWORK_MAP[netResult.network] || netResult.network);
    } catch (err) {
      console.error('Connect failed:', err);
      setError(err.message || 'Failed to connect');
    } finally {
      setIsConnecting(false);
    }
  }, []);

  const disconnect = useCallback(() => {
    setAddress(null);
    setNetwork(null);
    setBalance(null);
    setError(null);
  }, []);

  return {
    address,
    network,
    balance,
    isFreighterInstalled,
    isConnecting,
    isLoading,
    isConnected: !!address,
    error,
    connect,
    disconnect,
  };
}
