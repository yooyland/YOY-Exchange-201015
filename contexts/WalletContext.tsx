import { YOY_UTILS } from '@/config/yoy-token';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface Wallet {
  id: string;
  symbol: string;
  name: string;
  network: string;
  address: string;
  privateKey?: string;
  createdAt: string;
  isActive: boolean;
}

export interface WalletContextValue {
  wallets: Wallet[];
  createWallet: (symbol: string, name: string, network: string) => Promise<Wallet>;
  deleteWallet: (symbol: string) => Promise<void>;
  deleteAllWallets: () => Promise<void>;
  getWalletBySymbol: (symbol: string) => Wallet | undefined;
  hasWallet: (symbol: string) => boolean;
  isLoading: boolean;
}

const WalletContext = createContext<WalletContextValue | undefined>(undefined);

const WALLET_STORAGE_KEY = 'user_wallets';

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // 지갑 데이터 로드
  useEffect(() => {
    loadWallets();
  }, []);

  const loadWallets = async () => {
    try {
      const stored = await AsyncStorage.getItem(WALLET_STORAGE_KEY);
      if (stored) {
        setWallets(JSON.parse(stored));
      }
    } catch (error) {
      console.error('Failed to load wallets:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // 지갑 생성
  const createWallet = useCallback(async (symbol: string, name: string, network: string): Promise<Wallet> => {
    try {
      // 간단한 주소 생성 (실제로는 더 복잡한 키 생성 로직이 필요)
      const address = generateWalletAddress(symbol);
      
      const newWallet: Wallet = {
        id: `${symbol}_${Date.now()}`,
        symbol,
        name,
        network,
        address,
        createdAt: new Date().toISOString(),
        isActive: true,
      };

      const updatedWallets = [...wallets, newWallet];
      setWallets(updatedWallets);
      
      // AsyncStorage에 저장
      await AsyncStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(updatedWallets));
      
      return newWallet;
    } catch (error) {
      console.error('Failed to create wallet:', error);
      throw error;
    }
  }, [wallets]);

  // 심볼로 지갑 찾기
  const getWalletBySymbol = useCallback((symbol: string): Wallet | undefined => {
    return wallets.find(wallet => wallet.symbol === symbol && wallet.isActive);
  }, [wallets]);

  // 지갑 삭제
  const deleteWallet = useCallback(async (symbol: string): Promise<void> => {
    try {
      const updatedWallets = wallets.filter(wallet => wallet.symbol !== symbol);
      setWallets(updatedWallets);
      await AsyncStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(updatedWallets));
    } catch (error) {
      console.error('Failed to delete wallet:', error);
      throw error;
    }
  }, [wallets]);

  // 모든 지갑 삭제
  const deleteAllWallets = useCallback(async (): Promise<void> => {
    try {
      setWallets([]);
      await AsyncStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify([]));
    } catch (error) {
      console.error('Failed to delete all wallets:', error);
      throw error;
    }
  }, []);

  // 지갑 존재 여부 확인
  const hasWallet = useCallback((symbol: string): boolean => {
    return wallets.some(wallet => wallet.symbol === symbol && wallet.isActive);
  }, [wallets]);

  const value: WalletContextValue = {
    wallets,
    createWallet,
    deleteWallet,
    deleteAllWallets,
    getWalletBySymbol,
    hasWallet,
    isLoading,
  };

  return (
    <WalletContext.Provider value={value}>
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const context = useContext(WalletContext);
  if (context === undefined) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
}

// 실제 지갑 주소 생성 함수 (올바른 길이와 형식)
function generateWalletAddress(symbol: string): string {
  if (symbol === 'BTC') {
    // Bitcoin 주소: 26-35자리 (보통 34자리)
    // Base58 인코딩된 주소 (1, 3으로 시작)
    const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let address = '1'; // P2PKH 주소로 시작
    for (let i = 0; i < 33; i++) {
      address += chars[Math.floor(Math.random() * chars.length)];
    }
    return address;
  } else if (YOY_UTILS.isYOYToken(symbol)) {
    // YOY 토큰: Ethereum 메인넷 기반 ERC-20 토큰
    // 컨트랙트 주소: 0xf999DA2B5132eA62A158dA8A82f2265A1b1d9701
    // YOY는 Ethereum 주소 형식 사용 (42자리: 0x + 40자리 hex)
    const hexChars = '0123456789abcdef';
    let address = '0x';
    for (let i = 0; i < 40; i++) {
      address += hexChars[Math.floor(Math.random() * hexChars.length)];
    }
    return address;
  } else {
    // 기타 EVM 호환 주소: 42자리 (0x + 40자리 hex)
    const hexChars = '0123456789abcdef';
    let address = '0x';
    for (let i = 0; i < 40; i++) {
      address += hexChars[Math.floor(Math.random() * hexChars.length)];
    }
    return address;
  }
}
