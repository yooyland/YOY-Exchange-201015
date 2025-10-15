import CoinDetailModal from '@/components/CoinDetailModal';
import HamburgerMenu from '@/components/hamburger-menu';
import ProfileSheet from '@/components/profile-sheet';
import QuickActionsSettings from '@/components/QuickActionsSettings';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import TopBar from '@/components/top-bar';
import TransactionDetailModal from '@/components/TransactionDetailModal';
import WalletCreateModal from '@/components/WalletCreateModal';
import { useAuth } from '@/contexts/AuthContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useQuickActions } from '@/contexts/QuickActionsContext';
import { useTransaction } from '@/contexts/TransactionContext';
import { useWallet } from '@/contexts/WalletContext';
import { t } from '@/i18n';
import { ExchangeRates, formatCurrency, getExchangeRates } from '@/lib/currency';
import { getCoinPriceByCurrency, updateRealTimePrices } from '@/lib/priceManager';
import { getAllUpbitMarkets, UpbitTicker } from '@/lib/upbit';
import { getMockBalancesForUser } from '@/lib/userBalances';
import { useTransactionStore } from '@/src/stores/transaction.store';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BarCodeScanner } from 'expo-barcode-scanner';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Image, Modal, Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
// QR: 네이티브 라이브러리 우선, 없으면 Google Chart 이미지로 폴백
let QRCode: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  QRCode = require('react-native-qrcode-svg').default || require('react-native-qrcode-svg');
} catch {}

// View capture (native 우선)
let captureRef: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  captureRef = require('react-native-view-shot').captureRef;
} catch {}

// VisionCamera 동적 로딩 (가능 시 고성능 스캔 사용)
let VisionCamera: any = null;
let useCameraDevices: any = null;
let useCodeScanner: any = null;
// Guard native-only imports on web to avoid bundling errors
if (Platform.OS !== 'web') {
  try {
    const vc = require('react-native-vision-camera');
    VisionCamera = vc.Camera;
    useCameraDevices = vc.useCameraDevices;
    try {
      useCodeScanner = vc.useCodeScanner || require('vision-camera-code-scanner').useCodeScanner;
    } catch {}
  } catch {}
}

// jsQR 동적 로딩 (웹에서만 사용)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jsQRLib: any = (()=>{ try { return require('jsqr'); } catch { return null; } })();

// 이미지 전처리 및 멀티 디코더 스캔 (웹 전용)
async function scanImageWithAll(uri: string): Promise<string | null> {
  try {
    // 1) Expo BarCodeScanner 우선 시도 (네이티브/웹 공통)
    try {
      const res1 = await BarCodeScanner.scanFromURLAsync(uri);
      const code1 = res1?.[0]?.data ? String(res1[0].data) : '';
      if (code1) return code1;
    } catch {}

    if (typeof document === 'undefined') return null;

    // 이미지 로드 (CORS 우회 시도) - 웹 DOM 전용 API 사용
    const loadImg = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
      const img = document.createElement('img');
      img.setAttribute('crossorigin', 'anonymous');
      img.onload = () => resolve(img as HTMLImageElement);
      img.onerror = reject as any;
      img.src = src;
    });

    const imgEl = await loadImg(uri);

    // 캔버스 준비 및 정사각 크롭 + 리사이즈(최대 800)
    const square = Math.min(imgEl.naturalWidth || imgEl.width, imgEl.naturalHeight || imgEl.height);
    const sx = Math.floor(((imgEl.naturalWidth || imgEl.width) - square) / 2);
    const sy = Math.floor(((imgEl.naturalHeight || imgEl.height) - square) / 2);
    const TARGET = 800;
    const cvs = document.createElement('canvas');
    cvs.width = TARGET; cvs.height = TARGET;
    const ctx = cvs.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(imgEl, sx, sy, square, square, 0, 0, TARGET, TARGET);

    // 전처리: 그레이스케일 + 이진화 + 4px white padding
    try {
      const imgData = ctx.getImageData(0, 0, TARGET, TARGET);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i+1], b = data[i+2];
        const y = (r * 0.299 + g * 0.587 + b * 0.114) | 0;
        data[i] = data[i+1] = data[i+2] = y;
      }
      // Otsu 대신 고정 임계값 128 사용 (노이즈 적은 QR에 유리)
      for (let i = 0; i < data.length; i += 4) {
        const y = data[i];
        const v = y > 128 ? 255 : 0;
        data[i] = data[i+1] = data[i+2] = v;
      }
      ctx.putImageData(imgData, 0, 0);

      // 패딩 적용
      const PAD = 6;
      const padded = document.createElement('canvas');
      padded.width = TARGET + PAD * 2; padded.height = TARGET + PAD * 2;
      const pctx = padded.getContext('2d');
      if (!pctx) return null;
      pctx.fillStyle = '#fff';
      pctx.fillRect(0,0,padded.width,padded.height);
      pctx.imageSmoothingEnabled = false;
      pctx.drawImage(cvs, PAD, PAD);

      // jsQR 최종 시도
      try {
        if (jsQRLib) {
          const pimg = pctx.getImageData(0, 0, padded.width, padded.height);
          const out = jsQRLib(pimg.data, padded.width, padded.height, { inversionAttempts: 'attemptBoth' });
          if (out?.data) return String(out.data);
        }
      } catch {}
    } catch {}
  } catch {}
  return null;
}

type TabKey = 'assets' | 'send' | 'receive' | 'history' | 'orders';

export default function WalletScreen() {
  const { currentUser, accessToken } = useAuth();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { currency, language } = usePreferences();
  
  // 전역 거래 스토어 사용
  const { getTransactions, getTransactionStats } = useTransactionStore();
  
  // 대시보드와 동일한 잔액 데이터 사용
  const currentUserEmail = currentUser?.email || '';
  const baseBalances = getMockBalancesForUser(currentUserEmail);
  const cryptoOnlyBalances = baseBalances.filter(b => !['KRW', 'USD', 'JPY', 'CNY', 'EUR'].includes(b.symbol));
  const [realTimeBalances, setRealTimeBalances] = useState(cryptoOnlyBalances);

  // 코인 상세 모달 상태
  const [coinDetailModalVisible, setCoinDetailModalVisible] = useState(false);
  const [selectedCoinForDetail, setSelectedCoinForDetail] = useState<any>(null);

  // 거래 내역을 기반으로 최종 잔액 계산
  const calculateFinalBalances = (initialBalances: Record<string, number>) => {
    const transactions = getTransactions();
    const finalBalances = { ...initialBalances };
    
    transactions.forEach(transaction => {
      if (transaction.type === 'swap') {
        // 새로운 스왑 거래 구조: symbol과 change 사용
        if (transaction.symbol && transaction.change !== undefined) {
          finalBalances[transaction.symbol] = (finalBalances[transaction.symbol] || 0) + transaction.change;
        }
        // 기존 스왑 거래 구조도 지원
        else if (transaction.fromToken && transaction.fromAmount) {
          finalBalances[transaction.fromToken] = (finalBalances[transaction.fromToken] || 0) - transaction.fromAmount;
        }
        if (transaction.toToken && transaction.toAmount) {
          finalBalances[transaction.toToken] = (finalBalances[transaction.toToken] || 0) + transaction.toAmount;
        }
      } else if (transaction.type === 'reward' || transaction.type === 'daily_reward' || transaction.type === 'event_reward') {
        // 보상 거래: 해당 토큰 증가
        if (transaction.symbol && transaction.amount) {
          finalBalances[transaction.symbol] = (finalBalances[transaction.symbol] || 0) + transaction.amount;
        }
      } else if (transaction.type === 'staking') {
        // 스테이킹 거래: 해당 토큰 차감
        if (transaction.symbol && transaction.amount) {
          finalBalances[transaction.symbol] = (finalBalances[transaction.symbol] || 0) - transaction.amount;
        }
      }
    });
    
    return finalBalances;
  };

  // 코인 클릭 핸들러
  const handleCoinPress = useCallback((coin: any) => {
    setSelectedCoinForDetail(coin);
    setCoinDetailModalVisible(true);
  }, []);

  // 모달 닫기 핸들러
  const handleCloseModal = useCallback(() => {
    setCoinDetailModalVisible(false);
    setSelectedCoinForDetail(null);
  }, []);

  
  // 잔액을 영구적으로 저장하고 불러오기 (대시보드와 동일한 방식)
  useEffect(() => {
    const loadRealTimeBalances = async () => {
      if (!currentUserEmail) return;
      
      const storageKey = `user_balances_${currentUserEmail}`;
      
      try {
        const savedBalances = await AsyncStorage.getItem(storageKey);
        
        if (savedBalances) {
          // payments.tsx에서 저장된 userBalances를 dashboard 형식으로 변환
          const savedBalancesData = JSON.parse(savedBalances);
          console.log('Wallet - Parsed saved balances:', savedBalancesData);
          
          // 거래 내역을 기반으로 최종 잔액 계산
          const finalBalances = calculateFinalBalances(savedBalancesData);
          console.log('Wallet - Final balances after transactions:', finalBalances);
          console.log('Wallet - YOY balance:', finalBalances.YOY);
          
          const convertedBalances = Object.entries(finalBalances).map(([symbol, amount]) => {
            const baseBalance = baseBalances.find(b => b.symbol === symbol);
            if (baseBalance) {
              return {
                ...baseBalance,
                amount: amount as number,
                valueUSD: (amount as number) * (baseBalance.valueUSD / baseBalance.amount)
              };
            }
            return {
              symbol,
              amount: amount as number,
              valueUSD: 0,
              name: symbol,
              change24h: 0,
              change24hPct: 0
            };
          });
          setRealTimeBalances(convertedBalances);
        } else {
          setRealTimeBalances(cryptoOnlyBalances);
        }
      } catch (error) {
        console.error('Error loading wallet balances:', error);
        setRealTimeBalances(cryptoOnlyBalances);
      }
    };
    
    loadRealTimeBalances();
  }, [currentUserEmail, baseBalances]);

  // 주기적으로 잔액 새로고침 (5초마다)
  useEffect(() => {
    const loadRealTimeBalances = async () => {
      if (!currentUserEmail) return;
      
      const storageKey = `user_balances_${currentUserEmail}`;
      
      try {
        const savedBalances = await AsyncStorage.getItem(storageKey);
        
        if (savedBalances) {
          // payments.tsx에서 저장된 userBalances를 dashboard 형식으로 변환
          const savedBalancesData = JSON.parse(savedBalances);
          
          // 거래 내역을 기반으로 최종 잔액 계산
          const finalBalances = calculateFinalBalances(savedBalancesData);
          console.log('Wallet - YOY balance (periodic refresh):', finalBalances.YOY);
          
          const convertedBalances = Object.entries(finalBalances).map(([symbol, amount]) => {
            const baseBalance = baseBalances.find(b => b.symbol === symbol);
            if (baseBalance) {
              return {
                ...baseBalance,
                amount: amount as number,
                valueUSD: (amount as number) * (baseBalance.valueUSD / baseBalance.amount)
              };
            }
            return {
              symbol,
              amount: amount as number,
              valueUSD: 0,
              name: symbol,
              change24h: 0,
              change24hPct: 0
            };
          });
          setRealTimeBalances(convertedBalances);
        }
      } catch (error) {
        console.error('Error refreshing wallet balances:', error);
      }
    };

    const interval = setInterval(loadRealTimeBalances, 5000);
    return () => clearInterval(interval);
  }, [currentUserEmail, baseBalances]);
  
  // 실제 가격 데이터 상태
  const [upbitMarkets, setUpbitMarkets] = useState<{
    KRW: UpbitTicker[];
    USDT: UpbitTicker[];
    BTC: UpbitTicker[];
    ETH: any[];
  }>({ KRW: [], USDT: [], BTC: [], ETH: [] });
  const [exchangeRates, setExchangeRates] = useState<ExchangeRates | null>(null);
  const [pricesLoaded, setPricesLoaded] = useState(false);
  // 전송 버튼 에러 상태
  const [sendErrorText, setSendErrorText] = useState<string | null>(null);

  // 숫자 입력(천단위 구분자 등) 정규화
  const parseNumericInput = (value: string | number | null | undefined): number => {
    if (value === null || value === undefined) return 0;
    const s = String(value).replace(/,/g, '').trim();
    const n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  };
  
  // 중앙화된 가격 시스템 사용 (EXCHANGE 페이지와 동일한 방식)
  useEffect(() => {
    const loadPrices = async () => {
      try {
        console.log('🔄 지갑 실시간 가격 업데이트 시작...');
        await updateRealTimePrices();
        
        const [markets, rates] = await Promise.all([
          getAllUpbitMarkets(),
          getExchangeRates()
        ]);
        setUpbitMarkets(markets);
        setExchangeRates(rates);
        setPricesLoaded(true);
        
        console.log('✅ 지갑 가격 업데이트 완료');
      } catch (error) {
        console.error('❌ 지갑 가격 업데이트 실패:', error);
        setPricesLoaded(true);
        // 사용자에게 네트워크 오류 알림
        Alert.alert(
          language === 'en' ? 'Network Error' : '네트워크 오류',
          language === 'en' ? 'Failed to load market data. Please check your internet connection.' : '시장 데이터를 불러오는데 실패했습니다. 인터넷 연결을 확인해주세요.'
        );
      }
    };
    loadPrices();
    // 1분마다 가격 업데이트
    const interval = setInterval(loadPrices, 60000);
    return () => clearInterval(interval);
  }, []);
  
  // 정확한 코인 가격 가져오기 함수 (KRW 기준) - EXCHANGE 페이지와 동일한 방식
  const getCoinPriceKRW = (symbol: string): number => {
    if (!pricesLoaded) {
      // 가격이 로드되지 않았을 때는 기본값 사용
      const fallbackPrices: { [key: string]: number } = {
        'YOY': 500,
        'BTC': 45000000,
        'ETH': 3000000,
        'USDT': 1300,
        'USDC': 1300,
      };
      return fallbackPrices[symbol] || 0;
    }
    
    // 중앙화된 가격 시스템에서 KRW 가격 가져오기
    return getCoinPriceByCurrency(symbol, 'KRW');
  };
  
  // 사용자 설정 화폐로 변환된 가격 가져오기
  const getCoinPrice = (symbol: string): number => {
    if (!pricesLoaded || !exchangeRates) {
      // 가격이 로드되지 않았을 때는 기본값 사용
      const fallbackPrices: { [key: string]: number } = {
        'YOY': 0.5,
        'BTC': 45000,
        'ETH': 3000,
        'USDT': 1,
        'USDC': 1,
      };
      return fallbackPrices[symbol] || 0;
    }
    
    const krwPrice = getCoinPriceKRW(symbol);
    
    if (krwPrice === 0) {
      return 0;
    }
    
    // KRW를 사용자 설정 화폐로 변환
    let convertedPrice: number;
    switch (currency) {
      case 'USD':
        convertedPrice = krwPrice / exchangeRates.KRW;
        break;
      case 'KRW':
        convertedPrice = krwPrice;
        break;
      case 'EUR':
        convertedPrice = (krwPrice / exchangeRates.KRW) * exchangeRates.EUR;
        break;
      case 'JPY':
        convertedPrice = (krwPrice / exchangeRates.KRW) * exchangeRates.JPY;
        break;
      case 'CNY':
        convertedPrice = (krwPrice / exchangeRates.KRW) * exchangeRates.CNY;
        break;
      default:
        convertedPrice = krwPrice / exchangeRates.KRW; // USD 기본값
    }
    
    return convertedPrice;
  };
  
  // 금액을 수량으로 변환하는 함수 (정확한 계산, 반올림 없음)
  const convertAmountToQuantity = (amount: number, symbol: string): number => {
    if (!pricesLoaded) {
      // 가격이 로드되지 않았을 때는 기본값 사용
      const fallbackPrices: { [key: string]: number } = {
        'YOY': 0.5,
        'BTC': 45000,
        'ETH': 3000,
        'USDT': 1,
        'USDC': 1,
      };
      const fallbackPrice = fallbackPrices[symbol] || 1;
      const quantity = amount / fallbackPrice;
      // 정확한 계산, 반올림 없음
      return quantity;
    }
    
    const price = getCoinPrice(symbol);
    if (price === 0) {
      return 0;
    }
    
    const quantity = amount / price;
    // 정확한 계산, 반올림 없음 - JavaScript의 부동소수점 정밀도 유지
    return quantity;
  };
  
  // 수량을 금액으로 변환하는 함수 (정확한 계산, 반올림 없음)
  const convertQuantityToAmount = (quantity: number, symbol: string): number => {
    if (!pricesLoaded) {
      // 가격이 로드되지 않았을 때는 기본값 사용
      const fallbackPrices: { [key: string]: number } = {
        'YOY': 0.5,
        'BTC': 45000,
        'ETH': 3000,
        'USDT': 1,
        'USDC': 1,
      };
      const fallbackPrice = fallbackPrices[symbol] || 1;
      const amount = quantity * fallbackPrice;
      return amount;
    }
    
    const price = getCoinPrice(symbol);
    
    if (price === 0) {
      return 0;
    }
    
    const amount = quantity * price;
    // 정확한 계산, 반올림 없음 - JavaScript의 부동소수점 정밀도 유지
    return amount;
  };
  const { hasWallet, getWalletBySymbol, createWallet, deleteAllWallets, deleteWallet } = useWallet();
  const { addTransaction } = useTransaction();
  const [recvAddress, setRecvAddress] = useState('');
  const [sendAddress, setSendAddress] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [hasCamPerm, setHasCamPerm] = useState<boolean | null>(null);
  const [recvSelectedSymbol, setRecvSelectedSymbol] = useState('YOY');
  const [recvInput, setRecvInput] = useState('');
  const [recvAmountType, setRecvAmountType] = useState<'quantity' | 'amount'>('quantity'); // 수량/금액 구분
  const scanLineY = useState(new Animated.Value(0))[0];
  // 간단한 거부 알림 시뮬레이터
  function sendRejectionNotification(payload: { toAddress: string; symbol: string; amount: string }) {
    try {
      // TODO: 서버/푸시 연동 지점. 현재는 콘솔 로그로 시뮬레이션
    } catch {}
  }
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [symbol, setSymbol] = useState('YOY');
  const [rates, setRates] = useState<any>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('');
  const total = useMemo(() => realTimeBalances.reduce((s, b) => s + b.valueUSD, 0), [realTimeBalances]);
  
  // Load username on component mount
  useEffect(() => {
    (async () => {
      if (currentUser?.uid) {
        const info = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.info`);
        if (info) {
          try {
            const parsedInfo = JSON.parse(info);
            setUsername(parsedInfo.username || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
          } catch {
            setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
          }
        } else {
          setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
        }
      }
    })();
  }, [currentUser?.uid]);
  const [activeTab, setActiveTab] = useState<TabKey>('assets');
  const [orderFilter, setOrderFilter] = useState<'all' | 'buy' | 'sell'>('all');
  
  // 주문 관련 상태
  const [orderType, setOrderType] = useState<'buy' | 'sell'>('buy');
  const [orderSymbol, setOrderSymbol] = useState('BTC/KRW');
  const [orderPrice, setOrderPrice] = useState('');
  const [orderQuantity, setOrderQuantity] = useState('');
  const [isOrdering, setIsOrdering] = useState(false);
  const [orderResult, setOrderResult] = useState<any>(null);
  const [showOrderReceiptModal, setShowOrderReceiptModal] = useState(false);
  
  // URL 파라미터로 전달된 탭 설정
  useEffect(() => {
    if (tab && ['assets', 'send', 'receive', 'history'].includes(tab)) {
      setActiveTab(tab as TabKey);
    }
  }, [tab]);

  // Wallet 페이지로 이동하는 함수
  const handleNavigateToWallet = useCallback((tab: 'send' | 'receive', coinSymbol: string) => {
    // 지갑이 있는 코인인지 확인 (YOY, USDT, USDC, BTC, ETH 등)
    const supportedCoins = ['YOY', 'USDT', 'USDC', 'BTC', 'ETH'];
    
    if (supportedCoins.includes(coinSymbol)) {
      // 현재 Wallet 페이지에서 해당 탭과 코인 선택
      setActiveTab(tab);
      // 코인 선택 로직 추가 (필요시)
    } else {
      // 지갑이 없는 코인의 경우 Wallet 페이지로 이동 (지갑 생성 기능은 Wallet 페이지에서 처리)
      router.push(`/(tabs)/wallet?tab=${tab}&coin=${coinSymbol}&create=true`);
    }
  }, []);

  // 마켓 페이지로 이동하는 함수
  const handleNavigateToMarket = useCallback(async (coinSymbol: string) => {
    try {
      // 먼저 KRW 마켓이 있는지 확인
      const krwMarketSymbol = coinSymbol === 'YOY' ? 'KRW-YOY' : `KRW-${coinSymbol}`;
      
      // Upbit 마켓 목록을 가져와서 해당 마켓이 존재하는지 확인
      const markets = await getAllUpbitMarkets();
      const allMarkets = [...markets.KRW, ...markets.USDT, ...markets.BTC, ...markets.ETH];
      const availableMarkets = allMarkets.filter((market: any) => 
        market.market.includes(coinSymbol) || market.market.includes(krwMarketSymbol)
      );
      
      if (availableMarkets.length > 0) {
        // KRW 마켓이 있으면 KRW 마켓으로, 없으면 첫 번째 사용 가능한 마켓으로 이동
        const targetMarket = availableMarkets.find((market: any) => market.market.startsWith('KRW-')) || availableMarkets[0];
        router.push(`/market/${targetMarket.market}?tab=주문`);
      } else {
        // 마켓이 전혀 없는 경우 기본 KRW 마켓으로 이동
        router.push(`/market/${krwMarketSymbol}?tab=주문`);
      }
    } catch (error) {
      console.error('마켓 정보 조회 오류:', error);
      // 오류 발생 시 기본 KRW 마켓으로 이동
      const marketSymbol = coinSymbol === 'YOY' ? 'KRW-YOY' : `KRW-${coinSymbol}`;
      router.push(`/market/${marketSymbol}?tab=정보`);
    }
  }, []);
  const { transactions, loading: txLoading, updateTransactionMemo } = useTransaction();
  const [memoEditingId, setMemoEditingId] = useState<string|null>(null);
  const [txDetail, setTxDetail] = useState<any|null>(null);

  useEffect(() => {
    (async () => {
      try {
        if (VisionCamera) {
          const camStatus = await VisionCamera.requestCameraPermission();
          setHasCamPerm(camStatus === 'authorized');
        } else {
          const { status } = await BarCodeScanner.requestPermissionsAsync();
          setHasCamPerm(status === 'granted');
        }
      } catch {
        setHasCamPerm(false);
      }
    })();
  }, []);

  // 스캔 라인 애니메이션 루프
  useEffect(() => {
    if (!scanOpen) return;
    const loop = () => {
      scanLineY.setValue(0);
      Animated.timing(scanLineY, { toValue: 0.6 *  (/* container height fraction */  (1) ), duration: 1600, useNativeDriver: true }).start(() => loop());
    };
    loop();
    return () => scanLineY.stopAnimation();
  }, [scanOpen, scanLineY]);

  // Receive 탭: 코인 선택 시 내 지갑 주소 자동 입력
  useEffect(() => {
    try {
      const w = getWalletBySymbol?.(recvSelectedSymbol);
      setRecvAddress(w?.address || '');
    } catch {}
  }, [recvSelectedSymbol, getWalletBySymbol]);

  // QR 저장/공유 헬퍼
  const qrRef = useRef<any>(null);
  
  // QR 공유 함수
  const handleShareQr = async () => {
    try {
      const addr = getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress || '';
      // 금액 모드인 경우 수량으로 변환
      const amountForUrl = recvAmountType === 'amount' 
        ? convertAmountToQuantity(parseFloat(recvInput) || 0, recvSelectedSymbol).toString()
        : recvInput;
      const payload = buildPayUri(addr, recvSelectedSymbol, amountForUrl);
      
      if (navigator.share) {
        await navigator.share({
          title: 'YOY Pay QR Code',
          text: `Send ${recvInput || '0'} ${recvSelectedSymbol} to ${addr}`,
          url: `https://chart.googleapis.com/chart?cht=qr&chs=300x300&chld=L|0&chl=${encodeURIComponent(payload)}`
        });
      } else {
        // 폴백: 클립보드에 복사
        await navigator.clipboard.writeText(payload);
        Alert.alert(
          language === 'en' ? 'Copied' : '복사됨', 
          language === 'en' ? 'QR code data copied to clipboard' : 'QR 코드 데이터가 클립보드에 복사되었습니다'
        );
      }
    } catch (error) {
      // 폴백: 클립보드에 복사
      console.error('Share failed:', error);
      try {
        const addr = getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress || '';
        // 금액 모드인 경우 수량으로 변환
        const amountForUrl = recvAmountType === 'amount' 
          ? convertAmountToQuantity(parseFloat(recvInput) || 0, recvSelectedSymbol).toString()
          : recvInput;
        const payload = buildPayUri(addr, recvSelectedSymbol, amountForUrl);
        await navigator.clipboard.writeText(payload);
        Alert.alert(
          language === 'en' ? 'Copied' : '복사됨', 
          language === 'en' ? 'QR code data copied to clipboard' : 'QR 코드 데이터가 클립보드에 복사되었습니다'
        );
      } catch (clipboardError) {
        Alert.alert(
          language === 'en' ? 'Error' : '오류', 
          language === 'en' ? 'Failed to share QR code' : 'QR 코드 공유에 실패했습니다'
        );
      }
    }
  };
  
  async function handleSaveQrImage(payload: string, title?: string): Promise<boolean> {
    try {
      // 우선적으로 RN QR 컴포넌트의 toDataURL 사용
      let base64: string | null = null;
      if ((qrRef as any)?.current?.toDataURL) {
        base64 = await new Promise<string>((resolve) => (qrRef as any).current.toDataURL((d: string) => resolve(d)));
      }
      if (Platform.OS === 'web') {
        // 팝업 DOM을 그대로 캡처 시도 (하단 잘림 방지)
        try {
          if (qrModalContentRef?.current) {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const html2canvas = (require('html2canvas').default || require('html2canvas')) as any;
            if (html2canvas) {
              const node: any = qrModalContentRef.current;
              const canvasDom: any = await html2canvas(node, {
                scale: (window as any)?.devicePixelRatio || 2,
                backgroundColor: '#000000',
                useCORS: true,
                logging: false,
              });
              const dataDom = canvasDom.toDataURL('image/png');
              const linkDom = document.createElement('a');
              linkDom.href = dataDom;
              let fnameDom = 'yooy-qr.png';
              try {
                const u = new URL(payload);
                const symP = u.searchParams.get('sym') || 'sym';
                const amtP = u.searchParams.get('amt') || '0';
                fnameDom = `yooy-qr-${symP}-${amtP}.png`;
              } catch {}
              linkDom.download = fnameDom;
              document.body.appendChild(linkDom);
              linkDom.click();
              document.body.removeChild(linkDom);
              Alert.alert('Saved', 'PNG saved to downloads');
              return true;
            }
          }
        } catch {}
        // 캔버스 360x420, QR 300x300 완전 노출, 제목 골드, 외곽 골드 프레임
        const imgEl: any = document.createElement('img');
        imgEl.crossOrigin = 'anonymous';
        imgEl.onload = () => {
          const CANVAS_W = 360;
          const CANVAS_H = 450; // 기존보다 30px 늘려 세로 여유 확보
          const TITLE_H = title ? 64 : 0;
          // 패널/QR 레이아웃 (finder 3개 모서리 완전 노출 보장)
          const QR_SIZE_TARGET = 200;       // 요청: QR 200x200 정사각형
          const PANEL_MARGIN_X = 0;         // 좌우 여백 0
          const PANEL_MARGIN_TOP = 0;       // 상단 여백 0
          const PANEL_MARGIN_BOTTOM = 0;    // 하단 여백 0
          const FRAME_RADIUS = 18;
          const OUTER_STROKE = 8;  // 골드 외곽 프레임
          const INNER_STROKE = 4;  // 안쪽 입체감
          const LOGO_SIZE = 56;

          const canvas: any = document.createElement('canvas');
          canvas.width = CANVAS_W;
          canvas.height = CANVAS_H;
          const ctx: any = canvas.getContext('2d');
          if (!ctx) return;
          // 스캔 안정화를 위해 안티앨리어싱 비활성화
          if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = false;

          // 배경
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

          // 제목
          if (title) {
            ctx.fillStyle = '#FFD700';
            ctx.font = 'bold 28px system-ui, -apple-system, Segoe UI, Roboto';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(title, CANVAS_W / 2, TITLE_H / 2 + 2);
          }

          // 패널/프레임 영역 계산
          const panelW = QR_SIZE_TARGET + PANEL_MARGIN_X * 2;
          const panelH = QR_SIZE_TARGET + PANEL_MARGIN_TOP + PANEL_MARGIN_BOTTOM;
          const panelX = Math.round((CANVAS_W - panelW) / 2);
          const panelY = TITLE_H;

          const roundRect = (x:number, y:number, w:number, h:number, r:number) => {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + w, y, x + w, y + h, r);
            ctx.arcTo(x + w, y + h, x, y + h, r);
            ctx.arcTo(x, y + h, x, y, r);
            ctx.arcTo(x, y, x + w, y, r);
            ctx.closePath();
          };

          // 외곽 골드 프레임
          roundRect(panelX, panelY, panelW, panelH, FRAME_RADIUS);
          ctx.lineWidth = OUTER_STROKE;
          ctx.strokeStyle = '#D4AF37';
          ctx.stroke();
          // 안쪽 입체감
          roundRect(panelX + OUTER_STROKE/2, panelY + OUTER_STROKE/2, panelW - OUTER_STROKE, panelH - OUTER_STROKE, FRAME_RADIUS - 6);
          ctx.lineWidth = INNER_STROKE;
          ctx.strokeStyle = '#333333';
          ctx.stroke();
          // 흰 패널 채움(프레임 내부)
          roundRect(panelX + OUTER_STROKE, panelY + OUTER_STROKE, panelW - OUTER_STROKE*2, panelH - OUTER_STROKE*2, FRAME_RADIUS - 8);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();

          // QR 그리기: 패널 내부 사각 영역에서 SAFE 여백 두고 1:1로 맞춤
          const SAFE = 0; // 안전 거리 0
          const innerW = panelW - OUTER_STROKE*2 - SAFE*2;
          const innerH = panelH - OUTER_STROKE*2 - SAFE*2;
          const QR_DRAW_SIZE = Math.floor(Math.min(innerW, innerH));
          const QR_X = Math.floor(panelX + OUTER_STROKE + SAFE);
          const QR_Y = Math.floor(panelY + OUTER_STROKE + SAFE);
          // 원본이 정사각형이 아닐 수 있으므로 중앙 정사각 크롭 후 그리기(1:1 유지)
          const srcSize = Math.min(imgEl.naturalWidth || imgEl.width, imgEl.naturalHeight || imgEl.height);
          const srcX = Math.floor(((imgEl.naturalWidth || imgEl.width) - srcSize) / 2);
          const srcY = Math.floor(((imgEl.naturalHeight || imgEl.height) - srcSize) / 2);
          if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = false;
          ctx.drawImage(imgEl, srcX, srcY, srcSize, srcSize, QR_X, QR_Y, QR_DRAW_SIZE, QR_DRAW_SIZE);

          // 로고 제거: 바로 저장
          const data = canvas.toDataURL('image/png');
          const link = document.createElement('a');
          link.href = data;
          // 파일명: sym-amt 포함 (payload 파싱)
          let fname = 'yooy-qr.png';
          try {
            const u = new URL(payload);
            const symP = u.searchParams.get('sym') || 'sym';
            const amtP = u.searchParams.get('amt') || '0';
            fname = `yooy-qr-${symP}-${amtP}.png`;
          } catch {}
          link.download = fname;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          Alert.alert('Saved', 'PNG saved to downloads');
        };
        // 원본은 600x600로 받아 300으로 축소해 가장자리 손실 방지
        if (base64) imgEl.src = `data:image/png;base64,${base64.replace(/^data:image\/png;base64,/, '')}`;
        else imgEl.src = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(payload)}`;
        return true;
      }
      // 네이티브: base64 존재 시 파일 저장, 없으면 외부 이미지 다운로드
      const fileUri = '/tmp/yooy-qr.png';
      if (base64) {
        await FileSystem.writeAsStringAsync(fileUri, base64.replace(/^data:image\/png;base64,/, ''), { encoding: 'base64' as any });
      } else {
        const url = `https://api.qrserver.com/v1/create-qr-code/?size=800x800&data=${encodeURIComponent(payload)}`;
        const download = await FileSystem.downloadAsync(url, fileUri);
        await FileSystem.copyAsync({ from: download.uri, to: fileUri }).catch(()=>{});
      }
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (perm.status === 'granted') {
        await MediaLibrary.saveToLibraryAsync(fileUri);
        Alert.alert('Saved', 'PNG saved to gallery');
        return true;
      }
    } catch {}
    return false;
  }

  // 코드 URI 스킴: yooy://pay?addr=0x..&sym=YOY&amt=1.23
  const buildPayUri = (addr: string, sym: string, amt: string) => `yooy://pay?addr=${encodeURIComponent(addr)}&sym=${encodeURIComponent(sym)}&amt=${encodeURIComponent(amt||'')}`;
  const parsePayUri = (data: string) => {
    try {
      const url = new URL(data);
      if (url.protocol !== 'yooy:') return null;
      const addr = url.searchParams.get('addr') || '';
      const sym = url.searchParams.get('sym') || '';
      const amt = url.searchParams.get('amt') || '';
      return { addr, sym, amt };
    } catch { return null; }
  };

  // 수량 포맷팅 함수: 천단위 구분, 소수점 3자리 금지
  const formatAmount = (value: string) => {
    if (!value) return '';
    const num = parseFloat(value);
    if (isNaN(num)) return value;
    
    // 소수점이 있는 경우
    if (value.includes('.')) {
      const parts = value.split('.');
      const integerPart = parts[0];
      const decimalPart = parts[1];
      
      // 정수 부분에 천단위 구분 추가
      const formattedInteger = parseInt(integerPart).toLocaleString();
      
      // 소수점 부분 처리 (3자리 금지)
      let formattedDecimal = decimalPart;
      if (decimalPart.length === 3) {
        // 3자리면 2자리로 줄이기
        formattedDecimal = decimalPart.substring(0, 2);
      } else if (decimalPart.length > 4) {
        // 4자리 초과면 4자리로 제한
        formattedDecimal = decimalPart.substring(0, 4);
      }
      
      return `${formattedInteger}.${formattedDecimal}`;
    }
    
    // 정수면 천단위 구분 추가
    return num.toLocaleString();
  };

  // 받기 탭 URL 검증 함수
  const validateReceiveUrl = (urlData: {addr: string, sym: string, amt: string}) => {
    const errors: string[] = [];
    
    // 1. 코인 종류 검증
    if (urlData.sym !== recvSelectedSymbol) {
      errors.push(language === 'en' ? `Coin type mismatch. Expected ${recvSelectedSymbol}, but received ${urlData.sym}` : `코인 종류가 다릅니다. ${recvSelectedSymbol}을(를) 기대했지만 ${urlData.sym}이(가) 전송되었습니다.`);
    }
    
    // 2. 주소 검증
    const expectedAddress = getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress;
    if (urlData.addr !== expectedAddress) {
      errors.push(t('addressMismatch', language));
    }
    
    // 3. 수량 검증 (받기 희망 수량보다 같거나 크면 성공)
    if (urlData.amt && urlData.amt !== '0') {
      const requestedAmount = parseFloat(urlData.amt);
      const enteredAmount = parseFloat(recvInput);
      
      // 수량/금액 타입에 따라 변환
      let actualEnteredAmount = enteredAmount;
      if (recvAmountType === 'amount') {
        // 금액으로 입력된 경우 수량으로 변환
        actualEnteredAmount = convertAmountToQuantity(enteredAmount, recvSelectedSymbol);
      }
      
      if (actualEnteredAmount < requestedAmount) {
        errors.push(language === 'en' ? `Insufficient amount. URL requests ${urlData.amt} ${urlData.sym}, but you entered ${recvInput} ${recvAmountType === 'amount' ? currency : recvSelectedSymbol}` : `수량 부족. URL에서 ${urlData.amt} ${urlData.sym}을(를) 요청했지만 ${recvInput} ${recvAmountType === 'amount' ? currency : recvSelectedSymbol}을(를) 입력했습니다.`);
      }
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  };

  // 보내기 탭 URL 검증 함수
  const validateSendUrl = (urlData: {addr: string, sym: string, amt: string}, currentInput?: string) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    
    // 현재 입력값 (붙여넣기 시에는 parsed.amt, 보내기 시에는 sendInput)
    const enteredAmount = currentInput ? parseFloat(currentInput) : parseNumericInput(sendInput);
    const currentSymbol = urlData.sym || sendSelectedSymbol;
    
    // 1. 코인 종류 검증 (실패 - 보내기 자체를 막음)
    if (urlData.sym !== sendSelectedSymbol) {
      errors.push(language === 'en' 
        ? `❌ Coin type mismatch!\n\nYou are trying to send ${sendSelectedSymbol}, but the request is for ${urlData.sym}.\n\nPlease select the correct coin type.`
        : `❌ 코인 종류가 다릅니다!\n\n${sendSelectedSymbol}을(를) 보내려고 하시지만, 요청은 ${urlData.sym}코인입니다.\n\n올바른 코인을 선택해주세요.`);
    }
    
    // 2. 수량 검증 (요청 수량보다 같거나 크면 성공, 미만이면 실패)
    if (urlData.amt && urlData.amt !== '0') {
      const requestedAmount = parseFloat(urlData.amt);
      
      // 입력값을 수량으로 변환 (금액 모드인 경우)
      let actualEnteredAmount = enteredAmount;
      if (sendAmountType === 'amount') {
        actualEnteredAmount = convertAmountToQuantity(enteredAmount, sendSelectedSymbol);
      }
      
      if (actualEnteredAmount < requestedAmount) {
        errors.push(language === 'en' 
          ? `❌ ${t('insufficientAmount', language)}\n\n${t('requested', language)}: ${urlData.amt} ${urlData.sym}\n${t('yourInput', language)}: ${currentInput || sendInput} ${sendAmountType === 'amount' ? currency : currentSymbol}`
          : `❌ ${t('insufficientAmount', language)}\n\n${t('requested', language)}: ${urlData.amt} ${urlData.sym}\n${t('yourInput', language)}: ${currentInput || sendInput} ${sendAmountType === 'amount' ? currency : currentSymbol}`);
      } else if (actualEnteredAmount > requestedAmount) {
        warnings.push(language === 'en' 
          ? `⚠️ ${t('amountExceedsRequest', language)}\n\n${t('requested', language)}: ${urlData.amt} ${urlData.sym}\n${t('yourInput', language)}: ${currentInput || sendInput} ${sendAmountType === 'amount' ? currency : currentSymbol}`
          : `⚠️ ${t('amountExceedsRequest', language)}\n\n${t('requested', language)}: ${urlData.amt} ${urlData.sym}\n${t('yourInput', language)}: ${currentInput || sendInput} ${sendAmountType === 'amount' ? currency : currentSymbol}`);
      }
    }
    
    return {
      isValid: errors.length === 0,
      hasWarnings: warnings.length > 0,
      errors,
      warnings
    };
  };

  // 받기 탭에서 URL 입력 처리
  const handleReceiveUrlInput = (inputText: string) => {
    const urlData = parsePayUri(inputText);
    if (!urlData) return; // yooy://pay URL이 아닌 경우 무시
    
    // URL 검증
    const validation = validateReceiveUrl(urlData);
    
    if (!validation.isValid) {
      // 경고 메시지 표시
      Alert.alert(
        language === 'en' ? '⚠️ Validation Warning' : '⚠️ 검증 경고',
        validation.errors.join('\n\n'),
        [
          {
            text: language === 'en' ? 'Cancel' : '취소',
            style: 'cancel',
            onPress: () => {
              // 입력값 초기화
              setRecvInput('');
            }
          },
          {
            text: language === 'en' ? 'Continue Anyway' : '그래도 진행',
            style: 'destructive',
            onPress: () => {
              // 사용자가 강제로 진행하길 원하는 경우
              // 실패 트랜잭션 기록
              const failedTransaction = {
                id: `tx_failed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                type: 'receive' as const,
                from: urlData.addr,
                to: getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress || '',
                amount: parseFloat(urlData.amt) || 0,
                currency: urlData.sym,
                description: `Failed receive attempt (user continued despite warning): ${validation.errors.join(', ')}`,
                timestamp: new Date().toISOString(),
                status: 'failed' as const,
                hash: `failed_${Date.now()}`,
                network: urlData.sym === 'YOY' ? 'YOY' as const : 'Ethereum' as const,
                blockTimestamp: new Date().toISOString(),
                memo: `Validation failed (user continued): ${validation.errors.join('; ')}`
              };
              
              // 실패 트랜잭션 추가
              addTransaction(failedTransaction);
              
              // 최종 경고
              Alert.alert(
                language === 'en' ? 'Transaction Failed' : '거래 실패',
                language === 'en' ? 'Transaction has been recorded as failed due to validation errors.' : '검증 오류로 인해 거래가 실패로 기록되었습니다.',
                [
                  {
                    text: language === 'en' ? 'OK' : '확인',
                    onPress: () => {
                      // 입력값 초기화
                      setRecvInput('');
                    }
                  }
                ]
              );
            }
          }
        ]
      );
      
      return;
    }
    
    // 성공 시 - 실제로는 여기서 받기 처리를 하지만, 
    // 현재는 검증만 하고 성공 메시지만 표시
    Alert.alert(
      language === 'en' ? 'Validation Success' : '검증 성공',
      language === 'en' ? 'All validation checks passed. Transaction can proceed.' : '모든 검증이 통과되었습니다. 거래를 진행할 수 있습니다.',
      [
        {
          text: language === 'en' ? 'OK' : '확인'
        }
      ]
    );
  };

  // 실제 보내기 기능
  const handleSendTransaction = async () => {
    try {
      // 입력값 검증
      if (!sendToAddress || !sendInput || !sendSelectedSymbol) {
        Alert.alert(
          language === 'en' ? 'Error' : '오류',
          language === 'en' ? 'Please fill in all required fields' : '모든 필수 항목을 입력해주세요'
        );
        return;
      }

      // URL 검증 (yooy://pay URL인 경우 또는 요청 상태인 경우)
      let urlData = parsePayUri(sendToAddress);
      
      // sendToAddress가 일반 주소이지만 isRequest가 true인 경우, 
      // 저장된 원본 URL 데이터를 사용
      if (!urlData && isRequest && originalUrlData) {
        urlData = originalUrlData;
      }
      
      if (urlData) {
        // 현재 입력값 정규화(천단위 구분 제거) 후 검증
        const normalizedInput = parseNumericInput(sendInput);
        const validation = validateSendUrl(urlData, String(normalizedInput));
        
        // 코인 종류가 다르면 보내기 차단
        if (!validation.isValid) {
          // 간단 라벨 매핑: 코인 다름 / 수량 낮음
          let label = language==='en' ? 'Invalid' : '검증 실패';
          if (urlData.sym !== sendSelectedSymbol) {
            label = language==='en' ? 'Wrong coin' : '코인 다름';
          } else if (urlData.amt && urlData.amt !== '0') {
            const requested = parseFloat(urlData.amt);
            const enteredRaw = parseNumericInput(sendInput);
            const entered = sendAmountType === 'amount' ? convertAmountToQuantity(enteredRaw, sendSelectedSymbol) : enteredRaw;
            if (entered < requested) label = language==='en' ? 'Low amount' : '수량 낮음';
          }
          setSendErrorText(label);
          // 5초 후 자동 복구
          setTimeout(()=>setSendErrorText(null), 5000);
          return;
        }
        
        // 수량이 요청보다 큰 경우: 추가 확인 없이 바로 진행 (성공 처리)
        // 수량이 동일한 경우도 그대로 진행
        // validation.hasWarnings 는 요청 초과를 의미하므로 별도 경고 팝업 없이 계속 진행
      }

             // 보유량 확인
             const ownedAmount = ownedSendAmount;
             const sendAmount = sendAmountType === 'amount' 
               ? convertAmountToQuantity(parseFloat(sendInput) || 0, sendSelectedSymbol)
               : parseFloat(sendInput) || 0;
      
      if (sendAmount > ownedAmount) {
        setSendErrorText(language==='en'?'Insufficient balance':'잔액 부족');
        setTimeout(()=>setSendErrorText(null), 5000);
        return;
      }

      // 실제 트랜잭션 처리 함수
      const proceedWithTransaction = async () => {
        // 트랜잭션 해시 생성 (실제로는 블록체인에서 받아옴)
        const generateTxHash = () => {
          const chars = '0123456789abcdef';
          let hash = '0x';
          for (let i = 0; i < 64; i++) {
            hash += chars[Math.floor(Math.random() * chars.length)];
          }
          return hash;
        };

        // 블록 번호 생성 (실제로는 블록체인에서 받아옴)
        const generateBlockNumber = () => {
          return Math.floor(Math.random() * 1000000) + 18000000; // Ethereum 현재 블록 번호 근사치
        };

        // 가스 사용량 및 가스 가격 생성
        const gasUsed = Math.floor(Math.random() * 50000) + 21000; // 기본 21000 + 추가 가스
        const gasPrice = Math.floor(Math.random() * 50) + 20; // 20-70 Gwei

        // 트랜잭션 데이터 생성
        const transactionData = {
          id: `tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          type: 'send' as const,
          from: getWalletBySymbol(sendSelectedSymbol)?.address || '',
          to: sendToAddress,
          amount: sendAmount,
          currency: sendSelectedSymbol,
          description: isRequest 
            ? `Payment request approved: ${sendAmount} ${sendSelectedSymbol} to ${sendToAddress.slice(0, 6)}...${sendToAddress.slice(-4)}`
            : `Sent ${sendAmount} ${sendSelectedSymbol} to ${sendToAddress.slice(0, 6)}...${sendToAddress.slice(-4)}`,
          timestamp: new Date().toISOString(),
          status: 'completed' as const,
          fee: (gasUsed * gasPrice) / 1e9, // Gwei to ETH
          hash: generateTxHash(),
          blockNumber: generateBlockNumber(),
          gasUsed,
          gasPrice,
          network: sendSelectedSymbol === 'YOY' ? 'YOY' as const : 
                  sendSelectedSymbol === 'ETH' ? 'Ethereum' as const : 'Ethereum' as const,
          blockTimestamp: new Date().toISOString(),
          memo: isRequest ? 'Payment request approved' : undefined
        };

        // 트랜잭션 추가
        await addTransaction(transactionData);

        // 입력값 초기화
        setSendToAddress('');
        setSendInput('');
        setSendPct(null);
        setIsRequest(false);
        setOriginalUrlData(null);

        // 성공 알림 (환경에 따라 토스트/팝업 중복 방지)
        try {
          Alert.alert(
            language === 'en' ? 'Success' : '완료',
            isRequest 
              ? (language === 'en' ? 'Payment request approved and sent successfully' : '결제 요청을 승인하고 성공적으로 전송했습니다')
              : (language === 'en' ? 'Payment sent successfully' : '결제가 성공적으로 전송되었습니다')
          );
        } catch {}
        
        // 자동으로 거래 상세 페이지 열기 (1초 후)
        setTimeout(() => {
          setSelectedTransaction(transactionData);
          setTransactionDetailVisible(true);
        }, 1000);
      };

      // URL 검증이 없거나 통과/초과한 경우 바로 진행
      await proceedWithTransaction();

    } catch (error) {
      console.error('Send transaction failed:', error);
      
      // 실패 트랜잭션 기록
      const failedTransaction = {
        id: `tx_failed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'send' as const,
        from: getWalletBySymbol(sendSelectedSymbol)?.address || '',
        to: sendToAddress,
        amount: parseFloat(sendInput) || 0,
        currency: sendSelectedSymbol,
        description: `Send transaction failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
        status: 'failed' as const,
        hash: `failed_${Date.now()}`,
        network: sendSelectedSymbol === 'YOY' ? 'YOY' as const : 'Ethereum' as const,
        blockTimestamp: new Date().toISOString(),
        memo: `Transaction failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
      
      // 실패 트랜잭션 추가
      addTransaction(failedTransaction);
      
      Alert.alert(
        language === 'en' ? 'Transaction Failed' : '거래 실패',
        language === 'en' ? 'Failed to send transaction. Please try again.' : '트랜잭션 전송에 실패했습니다. 다시 시도해주세요.',
        [
          {
            text: language === 'en' ? 'Try Again' : '다시 시도',
            onPress: () => {
              // 입력값 초기화하여 다시 시도할 수 있게 함
              setSendToAddress('');
              setSendInput('');
              setSendPct(null);
              setIsRequest(false);
            }
          }
        ]
      );
    }
  };
  
  // 지갑 생성 모달 상태
  const [walletModalVisible, setWalletModalVisible] = useState(false);
  const [selectedCoin, setSelectedCoin] = useState<{symbol: string, name: string, network: string} | null>(null);
  
  // QR 코드 팝업 상태
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [qrCoin, setQrCoin] = useState<{symbol: string, name: string, network: string, address: string} | null>(null);
  const [qrModalTab, setQrModalTab] = useState<TabKey>('receive');
  const [qrModalType, setQrModalType] = useState<'wallet' | 'pngsave'>('wallet');
  const qrModalContentRef = useRef<View|null>(null);
  
  // 복사 상태 관리
  const [copySuccess, setCopySuccess] = useState(false);
  const [qrModalCopySuccess, setQrModalCopySuccess] = useState(false);
  
  // 거래 상세 모달 상태
  const [transactionDetailVisible, setTransactionDetailVisible] = useState(false);
  const [selectedTransaction, setSelectedTransaction] = useState<any>(null);
  const [memoDraft, setMemoDraft] = useState('');

  // 지갑 안내 모달 (진입 시)
  const [introVisible, setIntroVisible] = useState(false);
  const [introDontShow, setIntroDontShow] = useState(false);

  // 보내기/받기 상단 폼 상태
  const [sendSelectedSymbol, setSendSelectedSymbol] = useState('YOY');
  const [sendSelectOpen, setSendSelectOpen] = useState(false);
  const [sendMode, setSendMode] = useState<'amount' | 'value'>('amount');
  const [sendPct, setSendPct] = useState<number | null>(null);
  const [sendInput, setSendInput] = useState('');
  const [sendAmountType, setSendAmountType] = useState<'quantity' | 'amount'>('quantity'); // 수량/금액 구분
  const [sendToAddress, setSendToAddress] = useState('');
  const [isRequest, setIsRequest] = useState(false);
  const [originalUrlData, setOriginalUrlData] = useState<{addr: string, sym: string, amt: string} | null>(null); // QR 요청 여부 (요청수량 존재 시 true)

  // 이전에 선언된 recvSelectedSymbol과 중복되는 상태 제거
  const [recvSelectOpen, setRecvSelectOpen] = useState(false);
  const [recvMode, setRecvMode] = useState<'amount' | 'value'>('amount');
  const [recvFromAddress, setRecvFromAddress] = useState('');
  // 빠른 액션 설정(공유 컨텍스트)
  const { actions: quickActionsState, replaceAll, setActionEnabled } = useQuickActions();
  const [quickSettingsVisible, setQuickSettingsVisible] = useState(false);

  // 보유 수량 조회
  const getOwnedAmount = (sym: string) => {
    const b = realTimeBalances.find(x => x.symbol === sym);
    return b?.amount ?? 0;
  };
  const ownedSendAmount = useMemo(() => getOwnedAmount(sendSelectedSymbol), [sendSelectedSymbol, realTimeBalances]);
  // 거래내역 Type 컬러 (파스텔)
  const getTypeColor = (type: string) => {
    const key = String(type || '').toUpperCase();
    switch (key) {
      case 'SEND': return '#9EC9FF'; // pastel blue
      case 'RECEIVE': return '#A8E6CF'; // pastel mint
      case 'SWAP': return '#CBB2FE'; // pastel purple
      case 'BUY': return '#B2F0B2'; // pastel green
      case 'SELL': return '#FFD3B6'; // pastel orange
      case 'STAKE': return '#FDE2FF';
      case 'UNSTAKE': return '#FFDFD3';
      default: return '#D7D7D7';
    }
  };
  // 빠른 액션 엔트리(아이콘/라벨 매핑)
  const quickEntries = useMemo(() => ([
    { key: 'send', labelEn: 'Send', labelKo: '보내기', icon: '↗' },
    { key: 'receive', labelEn: 'Receive', labelKo: '받기', icon: '↘' },
    { key: 'qr', labelEn: 'QR Code', labelKo: 'QR 코드', icon: '▦' },
    { key: 'history', labelEn: 'History', labelKo: '히스토리', icon: '≡' },
    { key: 'schedule', labelEn: 'Schedule', labelKo: '일정', icon: '▣' },
    { key: 'reward', labelEn: 'Reward', labelKo: '리워드', icon: '★' },
    { key: 'chat', labelEn: 'Chat', labelKo: '채팅', icon: '○' },
    { key: 'shop', labelEn: 'Shop', labelKo: '상점', icon: '◆' },
    { key: 'nft', labelEn: 'NFT', labelKo: 'NFT', icon: '◇' },
    { key: 'buy', labelEn: 'Buy', labelKo: '매수', icon: '△' },
    { key: 'sell', labelEn: 'Sell', labelKo: '매도', icon: '▽' },
    { key: 'diary', labelEn: 'Diary', labelKo: '일기', icon: '◌' },
    { key: 'accountBook', labelEn: 'Account Book', labelKo: '가계부', icon: '◐' },
    { key: 'memo', labelEn: 'Memo', labelKo: '메모', icon: '◑' },
  ]), [language]);

  const renderQuickTile = (entry: any) => (
    <TouchableOpacity key={`qa-${entry.key}`} style={styles.quickTile}
      onPress={() => {
        if (entry.key === 'send') setActiveTab('send');
        else if (entry.key === 'receive') setActiveTab('receive');
        else if (entry.key === 'history') setActiveTab('history');
    
        else if (entry.key === 'qr') setActiveTab('receive');
        else if (entry.key === 'schedule') {
          // Schedule 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Schedule 기능은 준비 중입니다.');
        } else if (entry.key === 'reward') {
          // Reward 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Reward 기능은 준비 중입니다.');
        } else if (entry.key === 'chat') {
          // Chat 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Chat 기능은 준비 중입니다.');
        } else if (entry.key === 'shop') {
          // Shop 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Shop 기능은 준비 중입니다.');
        } else if (entry.key === 'nft') {
          // NFT 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'NFT 기능은 준비 중입니다.');
        } else if (entry.key === 'buy') {
          // Exchange 페이지로 이동
          Alert.alert('알림', 'Exchange 페이지로 이동합니다.');
        } else if (entry.key === 'sell') {
          // Exchange 페이지로 이동
          Alert.alert('알림', 'Exchange 페이지로 이동합니다.');
        } else if (entry.key === 'diary') {
          // Diary 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Diary 기능은 준비 중입니다.');
        } else if (entry.key === 'accountBook') {
          // Account Book 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Account Book 기능은 준비 중입니다.');
        } else if (entry.key === 'memo') {
          // Memo 기능이 구현되면 해당 페이지로 이동
          Alert.alert('알림', 'Memo 기능은 준비 중입니다.');
        } else {
          // 기타 항목은 일단 Quick Set을 열어 사용자 커스터마이즈 유도
          setQuickSettingsVisible(true);
        }
      }}>
      <View style={styles.tileIcon}><ThemedText style={styles.tileIconText}>{entry.icon}</ThemedText></View>
      <ThemedText style={styles.tileText}>{language==='en'? entry.labelEn : entry.labelKo}</ThemedText>
    </TouchableOpacity>
  );
  
  // 거래 쌍 연결 상태
  const [transactionPair, setTransactionPair] = useState<{
    sendTab: {symbol: string, amount: string, toAddress: string} | null;
    receiveTab: {symbol: string, amount: string, fromAddress: string} | null;
    isMatched: boolean;
  }>({
    sendTab: null,
    receiveTab: null,
    isMatched: false
  });
  // 거래내역 페이지네이션
  const [historyPage, setHistoryPage] = useState(1);

  useEffect(() => {
    (async () => {
      const exchangeRates = await getExchangeRates();
      setRates(exchangeRates);
    })();
  }, [currency]);

  useEffect(() => {
    (async () => {
      if (currentUser?.uid) {
        const saved = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.photoUri`);
        if (saved) setAvatarUri(saved);
        
        // Load username
        const info = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.info`);
        if (info) {
          try {
            const parsedInfo = JSON.parse(info);
            setUsername(parsedInfo.username || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
          } catch {
            setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
          }
        } else {
          setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
        }
      }
    })();
  }, [currentUser?.uid]);

  // 지갑 안내 모달 표시 여부 로드
  useEffect(() => {
    (async () => {
      try {
        const dismissed = await AsyncStorage.getItem('wallet.intro.dismissed');
        if (dismissed !== 'true') setIntroVisible(true);
      } catch {}
    })();
  }, []);

  // 거래 쌍 매칭 자동 확인
  useEffect(() => {
    checkTransactionMatch();
  }, [transactionPair.sendTab, transactionPair.receiveTab]);

  // 지갑 생성 핸들러
  const handleCreateWallet = (coin: {symbol: string, name: string, network: string}) => {
    setSelectedCoin(coin);
    setWalletModalVisible(true);
  };

  // QR 코드 팝업 열기
  const handleOpenQrModal = (coin: {symbol: string, name: string, network: string}) => {
    const wallet = getWalletBySymbol(coin.symbol);
    if (wallet) {
      setQrCoin({
        symbol: coin.symbol,
        name: coin.name,
        network: coin.network,
        address: wallet.address
      });
      setQrModalTab(activeTab); // 현재 탭 정보 전달
      setQrModalType('wallet'); // 지갑 생성 팝업으로 설정
      setQrModalVisible(true);
    }
  };

  // 지갑 안내 모달: 확인/취소
  const handleIntroConfirm = async () => {
    try {
      if (introDontShow) await AsyncStorage.setItem('wallet.intro.dismissed', 'true');
    } catch {}
    setIntroVisible(false);
  };
  const handleIntroCancel = () => {
    setIntroVisible(false);
  };

  // 거래 쌍 매칭 확인
  const checkTransactionMatch = () => {
    if (transactionPair.sendTab && transactionPair.receiveTab) {
      const isMatched = 
        transactionPair.sendTab.symbol === transactionPair.receiveTab.symbol &&
        transactionPair.sendTab.amount === transactionPair.receiveTab.amount &&
        transactionPair.sendTab.toAddress === transactionPair.receiveTab.fromAddress;
      
      setTransactionPair(prev => ({
        ...prev,
        isMatched
      }));
    }
  };

  // 보내기 거래 설정
  const setSendTransaction = (symbol: string, amount: string, toAddress: string) => {
    setTransactionPair(prev => ({
      ...prev,
      sendTab: { symbol, amount, toAddress }
    }));
  };

  // 받기 거래 설정
  const setReceiveTransaction = (symbol: string, amount: string, fromAddress: string) => {
    setTransactionPair(prev => ({
      ...prev,
      receiveTab: { symbol, amount, fromAddress }
    }));
  };

  // 주문 처리 함수
  const handleWalletOrder = async () => {
    if (isOrdering) return;
    
    try {
      setIsOrdering(true);
      
      const price = parseFloat(orderPrice) || 0;
      const quantity = parseFloat(orderQuantity) || 0;
      
      // 입력 검증
      if (price <= 0 || quantity <= 0) {
        alert(language === 'en' ? 'Please enter valid price and quantity.' : '가격과 수량을 올바르게 입력하세요.');
        return;
      }
      
      if (!orderSymbol) {
        alert(language === 'en' ? 'Please enter a symbol.' : '종목을 입력하세요.');
        return;
      }
      
      // 주문 데이터 준비
      const orderData = {
        symbol: orderSymbol,
        side: orderType,
        type: 'LIMIT',
        price: price,
        quantity: quantity,
        timestamp: Date.now()
      };
      
      // 개발 환경에서 모의 주문 처리
      const isDevelopment = !process.env.EXPO_PUBLIC_API_BASE_URL || process.env.EXPO_PUBLIC_API_BASE_URL.includes('localhost');
      
      let orderResponse;
      
      if (isDevelopment) {
        // 모의 주문 응답 생성
        orderResponse = {
          id: `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          status: 'PENDING',
          ...orderData
        };
        
        // 2초 후 체결 시뮬레이션
        setTimeout(() => {
          const fillData = {
            status: 'FILLED',
            filledQuantity: orderData.quantity,
            filledAmount: orderData.price * orderData.quantity
          };
          
          setOrderResult((prev: any) => ({ ...prev, status: 'FILLED', fillData }));
        }, 2000);
        
      } else {
        // 실제 서버 호출
        const token = accessToken;
        if (!token) {
          alert(language === 'en' ? 'Authentication token not found. Please login again.' : '인증 토큰이 없습니다. 다시 로그인해주세요.');
          return;
        }
        
        const API_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL as string) || (process.env.API_BASE_URL as string) || 'https://api-test.yooyland.com';
        
        const response = await fetch(`${API_BASE}/api/v1/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(orderData)
        });
        
        if (!response.ok) {
          let errorMessage = language === 'en' ? 'Order submission failed' : '주문 전송 실패';
          try {
            const errorData = await response.json();
            errorMessage = errorData.message || errorMessage;
          } catch {
            const errorText = await response.text();
            errorMessage = errorText || errorMessage;
          }
          throw new Error(errorMessage);
        }
        
        orderResponse = await response.json();
      }
      
      setOrderResult(orderResponse);
      setShowOrderReceiptModal(true);
      
      // 입력 필드 초기화
      setOrderPrice('');
      setOrderQuantity('');
      
    } catch (error) {
      console.error('주문 처리 오류:', error);
      alert(`${language === 'en' ? 'Order processing error:' : '주문 처리 중 오류가 발생했습니다:'} ${(error as Error).message}`);
    } finally {
      setIsOrdering(false);
    }
  };

  // 간단 가격/수익 데이터 생성 (대시보드 마켓 뷰 유사)
  const holdingsForMarket = useMemo(() => {
    return realTimeBalances
      .filter(b => !['KRW','USD','JPY','CNY','EUR'].includes(b.symbol))
      .map(b => {
        const currentPrice = b.valueUSD / (b.amount || 1);
        const buyPrice = currentPrice * 0.97; // 임시 매수가
        const currentValue = b.valueUSD;
        const profitLoss = currentValue - (b.amount * buyPrice);
        const profitLossPercent = (profitLoss / Math.max(1, (b.amount * buyPrice))) * 100;
        return { symbol: b.symbol, name: b.name, amount: b.amount, currentPrice, buyPrice, currentValue, profitLoss, profitLossPercent };
      });
  }, [realTimeBalances]);

  // 코인명 번역 토글 및 정렬 상태
  const [useKoreanCoinName, setUseKoreanCoinName] = useState(false);
  const [sortKey, setSortKey] = useState<'price' | 'change' | 'value'>('price');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const sortedHoldingsForMarket = useMemo(() => {
    const arr = [...holdingsForMarket];
    const dir = sortOrder === 'asc' ? 1 : -1;
    arr.sort((a, b) => {
      if (sortKey === 'price') return (a.currentPrice - b.currentPrice) * dir;
      if (sortKey === 'change') return (a.profitLossPercent - b.profitLossPercent) * dir;
      return (a.currentValue - b.currentValue) * dir;
    });
    return arr;
  }, [holdingsForMarket, sortKey, sortOrder]);

  // 실제 보유한 자산 확인 (amount > 0)
  const hasAsset = (symbol: string) => {
    const balance = realTimeBalances.find(b => b.symbol === symbol);
    return balance && balance.amount > 0;
  };

  // Exchange 페이지의 모든 코인 리스트 (실제 마켓 데이터 기반)
  const getAllExchangeCoins = () => {
    // Exchange 페이지의 모든 마켓 코인들 (중복 제거, YOY 우선)
    const marketCoins = {
      // KRW 마켓 코인들 (업비트 KRW 마켓 상위 50개 + YOY)
      KRW: [
        'YOY', // YOY 코인을 맨 앞에 배치
        'BTC', 'ETH', 'XRP', 'ADA', 'DOT', 'DOGE', 'SOL', 'AVAX', 'MATIC',
        'LINK', 'UNI', 'LTC', 'ATOM', 'NEAR', 'ALGO', 'VET', 'ICP', 'FIL', 'THETA',
        'EOS', 'XTZ', 'SUSHI', 'COMP', 'MKR', 'SNX', 'YFI', 'UMA', 'LRC', 'REN',
        'BNB', 'TRX', 'XLM', 'XMR', 'AAVE', 'FTM', 'SHIB', 'MANA', 'SAND', 'AXS',
        'CHZ', 'ENJ', 'BAT', 'ZRX', 'KNC', 'REP', 'STORJ', 'GNT', 'OMG', 'QTUM',
        'USDT' // USDT는 마지막에 배치
      ],
      
      // USDT 마켓 코인들 (바이낸스 주요 코인 30개)
      USDT: [
        'YOY', 'BTC', 'ETH', 'USDC', 'BNB', 'ADA', 'DOT', 'SOL', 'AVAX', 'ATOM',
        'TRX', 'XLM', 'XMR', 'XRP', 'DOGE', 'LTC', 'LINK', 'UNI', 'AAVE', 'MATIC',
        'SHIB', 'FTM', 'NEAR', 'ALGO', 'VET', 'ICP', 'FIL', 'THETA', 'EOS', 'XTZ'
      ],
      
      // ETH 마켓 코인들 (이더리움 생태계 주요 코인 30개)
      ETH: [
        'YOY', 'BTC', 'USDT', 'LINK', 'UNI', 'AAVE', 'COMP', 'MKR', 'SNX', 'YFI',
        'UMA', 'LRC', 'REN', 'KNC', 'BAL', 'CRV', '1INCH', 'GRT', 'SUSHI', 'MATIC',
        'SHIB', 'FTM', 'NEAR', 'ALGO', 'VET', 'ICP', 'FIL', 'THETA', 'EOS', 'XTZ'
      ],
      
      // BTC 마켓 코인들 (비트코인 생태계 주요 코인 30개)
      BTC: [
        'YOY', 'ETH', 'USDT', 'LTC', 'BCH', 'BSV', 'XRP', 'ADA', 'DOT', 'SOL',
        'AVAX', 'ATOM', 'TRX', 'XLM', 'XMR', 'DOGE', 'LINK', 'UNI', 'AAVE', 'MATIC',
        'SHIB', 'FTM', 'NEAR', 'ALGO', 'VET', 'ICP', 'FIL', 'THETA', 'EOS', 'XTZ'
      ],
      
      // 추가 주요 코인들 (마켓에 없는 코인들만)
      OTHER: ['DAI', 'BUSD', 'WBTC', 'LUNA', 'MIR', 'ANC', 'UST', 'KAVA', 'BAND']
    };
    
    // 모든 마켓의 코인들을 수집 (중복 제거)
    const allMarketCoins = new Set([
      ...marketCoins.KRW,
      ...marketCoins.USDT,
      ...marketCoins.ETH,
      ...marketCoins.BTC
    ]);
    
    // 마켓에 없는 추가 코인들만 OTHER에서 추가
    const additionalCoins = marketCoins.OTHER.filter(coin => !allMarketCoins.has(coin));
    
    // 최종 코인 리스트 (YOY가 맨 앞에 오도록)
    const finalCoins = ['YOY', ...Array.from(allMarketCoins).filter(coin => coin !== 'YOY'), ...additionalCoins];
    
    return finalCoins.map(sym => ({
      symbol: sym,
      name: getCoinDisplayName(sym),
      network: getCoinNetwork(sym),
      hasWallet: hasWallet(sym), // 실제 지갑 상태 확인
      hasAsset: hasAsset(sym), // 실제 보유 자산 확인 (amount > 0)
    }));
  };

  // 코인 표시 이름 가져오기
  const getCoinDisplayName = (symbol: string) => {
    const balance = realTimeBalances.find(b => b.symbol === symbol);
    return balance?.name || symbol;
  };

  // 코인 네트워크 결정
  const getCoinNetwork = (symbol: string) => {
    // Layer 1 블록체인
    if (symbol === 'BTC') return 'Bitcoin';
    if (symbol === 'ETH') return 'Ethereum';
    if (symbol === 'BNB') return 'BSC';
    if (symbol === 'MATIC') return 'Polygon';
    if (symbol === 'AVAX') return 'Avalanche';
    if (symbol === 'SOL') return 'Solana';
    if (symbol === 'DOT') return 'Polkadot';
    if (symbol === 'ATOM') return 'Cosmos';
    if (symbol === 'XLM') return 'Stellar';
    if (symbol === 'XRP') return 'Ripple';
    if (symbol === 'TRX') return 'Tron';
    if (symbol === 'LTC') return 'Litecoin';
    if (symbol === 'DOGE') return 'Dogecoin';
    if (symbol === 'XMR') return 'Monero';
    if (symbol === 'ADA') return 'Cardano';
    if (symbol === 'ALGO') return 'Algorand';
    if (symbol === 'VET') return 'VeChain';
    if (symbol === 'ICP') return 'Internet Computer';
    if (symbol === 'FIL') return 'Filecoin';
    if (symbol === 'THETA') return 'Theta';
    if (symbol === 'EOS') return 'EOS';
    if (symbol === 'XTZ') return 'Tezos';
    if (symbol === 'NEAR') return 'NEAR';
    if (symbol === 'FTM') return 'Fantom';
    if (symbol === 'LUNA') return 'Terra';
    if (symbol === 'KAVA') return 'Kava';
    
    // YOY 네트워크
    if (symbol === 'YOY') return 'YOY';
    
    // Stablecoins
    if (symbol === 'USDT' || symbol === 'USDC' || symbol === 'DAI' || symbol === 'UST') return 'Ethereum';
    
    // DeFi 토큰들 (대부분 Ethereum)
    if (['LINK', 'UNI', 'AAVE', 'SUSHI', 'COMP', 'MKR', 'SNX', 'YFI', 'UMA', 'LRC', 'REN', 'KNC', 'BAL', 'CRV', '1INCH', 'GRT', 'SHIB', 'WBTC'].includes(symbol)) {
      return 'Ethereum';
    }
    
    return 'Ethereum'; // 기본값
  };

  // (사용 안 함) 폴백 로고 컴포넌트는 제거

  // 코인 로고 컴포넌트: 로고 없으면 빈 상태 유지
  const CoinLogo = ({ symbol }: { symbol: string }) => {
    const [error, setError] = useState(false);
    if (symbol === 'YOY') {
      return <Image source={require('@/assets/images/yoy.png')} style={styles.walletLogo} />;
    }
    if (error) {
      return <View style={styles.walletLogoEmpty} />;
    }
    return (
      <Image
        source={{ uri: `https://static.upbit.com/logos/${symbol}.png` }}
        style={styles.walletLogo}
        onError={() => setError(true)}
      />
    );
  };

  // 발행한 코인 수와 전체 코인 수 계산
  const allCoins = getAllExchangeCoins();
  const createdWalletsCount = allCoins.filter(c => c.hasWallet).length;
  const totalCoinsCount = allCoins.length;

  // 주요 코인 우선순위 정의 (YOY가 맨 처음, 마켓별 주요 코인들 포함)
  const majorCoins = [
    'YOY', 'BTC', 'ETH', 'USDT', 'USDC', // 기본 주요 코인
    'SOL', 'DOT', 'BNB', 'AVAX', 'LTC', 'LINK', 'ADA', 'ATOM', 'XLM', 'XRP', 'DOGE', 'TRX', // KRW/USDT 마켓 주요 코인
    'UNI', 'AAVE', 'MATIC', 'SHIB', 'FTM', 'NEAR', 'ALGO', 'VET', 'ICP', 'FIL', 'THETA', 'EOS', 'XTZ', // 추가 주요 코인
    'SUSHI', 'COMP', 'MKR', 'SNX', 'YFI', 'UMA', 'LRC', 'REN', 'KNC', 'BAL', 'CRV', '1INCH', 'GRT', // DeFi 코인
    'LUNA', 'MIR', 'ANC', 'UST', 'KAVA', 'BAND', 'WBTC', 'DAI' // 기타 주요 코인
  ];

  // 코인 정렬: 생성된 지갑 우선, 그 다음 주요 코인 순 (YOY가 맨 처음), 나머지는 알파벳 순
  const walletCoins = allCoins.sort((a, b) => {
    // 1순위: 생성된 지갑 우선
    if (a.hasWallet && !b.hasWallet) return -1;
    if (!a.hasWallet && b.hasWallet) return 1;
    
    // 2순위: YOY가 항상 맨 처음 (지갑 생성 여부와 무관)
    if (a.symbol === 'YOY' && b.symbol !== 'YOY') return -1;
    if (a.symbol !== 'YOY' && b.symbol === 'YOY') return 1;
    
    // 3순위: 주요 코인 우선 (YOY 제외)
    const aIsMajor = majorCoins.includes(a.symbol);
    const bIsMajor = majorCoins.includes(b.symbol);
    if (aIsMajor && !bIsMajor) return -1;
    if (!aIsMajor && bIsMajor) return 1;
    
    // 4순위: 알파벳 순
    return a.symbol.localeCompare(b.symbol);
  });

  // 기본 선택 코인을 생성된 지갑 보유 코인으로 설정
  useEffect(() => {
    const created = walletCoins.filter(c => c.hasWallet);
    if (created.length > 0) {
      if (!sendSelectedSymbol) {
        setSendSelectedSymbol(created[0].symbol);
      }
      if (!recvSelectedSymbol) {
        setRecvSelectedSymbol(created[0].symbol);
        const wallet = getWalletBySymbol(created[0].symbol);
        if (wallet) setRecvAddress(wallet.address);
      }
    }
  }, [walletCoins]);

  return (
    <ThemedView style={{ flex: 1 }}>
      <TopBar 
        title={username} 
        onMenuPress={() => setMenuOpen(true)}
        onProfilePress={() => setProfileOpen(true)}
        avatarUri={avatarUri} 
      />
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 80 }} showsVerticalScrollIndicator>
        {/* 탭 바 */}
        <View style={styles.tabBar}>
          {[
            { key: 'assets', label: t('walletAssets', language) },
            { key: 'send', label: t('walletSend', language) },
            { key: 'receive', label: t('walletReceive', language) },
            { key: 'history', label: language === 'en' ? 'History' : t('walletHistory', language) },
            
          ].map(t => (
            <TouchableOpacity key={t.key} style={[styles.tabBtn, activeTab === (t.key as TabKey) && styles.tabBtnActive]} onPress={() => setActiveTab(t.key as TabKey)}>
              <ThemedText style={[styles.tabText, activeTab === (t.key as TabKey) && styles.tabTextActive]}>{t.label}</ThemedText>
            </TouchableOpacity>
          ))}
        </View>

        {/* 중복 Total 라인은 제거됨 */}

        {/* 탭 컨텐츠 */}
        {activeTab === 'assets' && (
          <View>
            {/* 보유 총자산 카드 섹션 */}
            <LinearGradient colors={['#1B0D2A','#21113A','#161327']} start={{x:0,y:0}} end={{x:1,y:1}} style={styles.assetCardBg}>
              <View style={styles.assetCardBorder}>
                <View style={[styles.cardContent,{ alignItems:'stretch' }]}>
                  <View style={styles.assetHeaderRow}>
                    <ThemedText style={styles.totalLabel}>{language === 'en' ? `Total Assets (${currency})` : `총 보유 자산 (${currency})`}</ThemedText>
                    <ThemedText style={styles.assetsCountText}>{realTimeBalances.length} Assets</ThemedText>
                  </View>
                  <ThemedText style={[styles.totalAmount,{ color:'#FFD700', textAlign:'center' }]}>{formatCurrency(total, currency, rates)}</ThemedText>
                  <Image source={require('@/assets/images/logo.png')} style={styles.cardCornerLogo} resizeMode="contain" />
                </View>
              </View>
            </LinearGradient>

            {/* 빠른 액션 */}
            <View style={styles.quickHeaderRow}>
              <ThemedText style={styles.quickHeader}>{language==='en'?'Quick Actions':'빠른 액션'}</ThemedText>
            </View>
            <View style={styles.quickGrid}>
              {quickEntries.filter(e => (quickActionsState as any)[e.key]).map(renderQuickTile)}
              {quickActionsState.chat !== false && (
                <TouchableOpacity style={styles.quickTile} onPress={()=>setQuickSettingsVisible(true)}>
                  <View style={styles.tileIcon}><ThemedText style={styles.tileIconText}>⋯</ThemedText></View>
                  <ThemedText style={styles.tileText}>Quick Set</ThemedText>
                </TouchableOpacity>
              )}
            </View>
            {/* 헤더 (빠른 액션 아래 충분한 여백 확보) */}
            <View style={styles.listHeader}>
              <TouchableOpacity style={[styles.headerCol, styles.headerColName]} onPress={()=>setUseKoreanCoinName(v=>!v)}>
                <ThemedText style={[styles.headerText, useKoreanCoinName && { color: '#FFD700' }]}>Coin/Market</ThemedText>
              </TouchableOpacity>
              <TouchableOpacity style={styles.headerColRight} onPress={()=>{ setSortKey('price'); setSortOrder(o=> (sortKey==='price' && o==='desc') ? 'asc' : 'desc'); }}>
                {(() => { const label = t('currentPriceBuyPrice', language); const parts = label.split('/'); return parts.length>1 ? (
                  <View style={styles.headerTwoLine}>
                    <ThemedText style={[styles.headerTextRight, (sortKey==='price' && sortOrder==='asc') && { color: '#FFD700' }]}>{parts[0].trim()}</ThemedText>
                    <ThemedText style={[styles.headerSubTextRight, (sortKey==='price' && sortOrder==='asc') && { color: '#FFD700' }]}>{parts[1].trim()}</ThemedText>
                  </View>
                ) : (<ThemedText style={styles.headerTextRight}>{label}</ThemedText>); })()}
              </TouchableOpacity>
              <TouchableOpacity style={styles.headerColRight} onPress={()=>{ setSortKey('change'); setSortOrder(o=> (sortKey==='change' && o==='desc') ? 'asc' : 'desc'); }}>
                {(() => { const label = t('profitRateProfitAmount', language); const parts = label.split('/'); return parts.length>1 ? (
                  <View style={styles.headerTwoLine}>
                    <ThemedText style={[styles.headerTextRight, (sortKey==='change' && sortOrder==='asc') && { color: '#FFD700' }]}>{parts[0].trim()}</ThemedText>
                    <ThemedText style={[styles.headerSubTextRight, (sortKey==='change' && sortOrder==='asc') && { color: '#FFD700' }]}>{parts[1].trim()}</ThemedText>
                  </View>
                ) : (<ThemedText style={styles.headerTextRight}>{label}</ThemedText>); })()}
              </TouchableOpacity>
              <TouchableOpacity style={styles.headerColRight} onPress={()=>{ setSortKey('value'); setSortOrder(o=> (sortKey==='value' && o==='desc') ? 'asc' : 'desc'); }}>
                <ThemedText style={[styles.headerTextRight, (sortKey==='value' && sortOrder==='asc') && { color: '#FFD700' }]}>{t('totalHoldings', language)}</ThemedText>
              </TouchableOpacity>
            </View>
            {/* 리스트 */}
            {sortedHoldingsForMarket.map((h) => {
              const isProfit = h.profitLoss >= 0;
              return (
                <TouchableOpacity 
                  key={h.symbol} 
                  style={styles.marketRow}
                  onPress={() => handleCoinPress(h)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.headerCol, styles.headerColName, { flexDirection: 'row', alignItems: 'center' }]}>
                    <View style={styles.coinIcon}>
                      {h.symbol === 'YOY' ? (
                        <Image source={require('@/assets/images/yoy.png')} style={styles.coinLogo} />
                      ) : (
                        <Image source={{ uri: `https://static.upbit.com/logos/${h.symbol}.png` }} style={styles.coinLogo} />
                      )}
                    </View>
                    <View>
                      <ThemedText style={styles.coinSymbol}>{useKoreanCoinName ? (t(`coinNames.${h.symbol as any}`, 'ko') || h.name) : h.symbol}</ThemedText>
                      <ThemedText style={styles.coinPair}>{useKoreanCoinName ? (t(`coinNames.${h.symbol as any}`, 'ko') || h.name) : `${h.symbol}/USD`}</ThemedText>
                    </View>
                  </View>
                  <View style={styles.headerCol}>
                    <ThemedText style={styles.cellText}>${h.currentPrice.toLocaleString('en-US', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</ThemedText>
                    <ThemedText style={[styles.cellSubText]}>${h.buyPrice.toLocaleString('en-US', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</ThemedText>
                  </View>
                  <View style={styles.headerCol}>
                    <ThemedText style={[styles.cellText, { color: isProfit ? '#4CAF50' : '#F44336' }]}>{isProfit ? '+' : ''}{h.profitLossPercent.toFixed(2)}%</ThemedText>
                    <ThemedText style={[styles.cellSubText, { color: isProfit ? '#4CAF50' : '#F44336' }]}>{isProfit ? '+' : ''}${Math.abs(h.profitLoss).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</ThemedText>
                  </View>
                  <View style={styles.headerCol}>
                    <ThemedText style={styles.cellText}>${h.currentValue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</ThemedText>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {activeTab === 'send' && (
          <View>
            <ThemedText type="subtitle">{t('send', language)}</ThemedText>
            
              {/* 상단 송금 폼 (스샷 스타일) */}
              <View style={styles.sendBox}>

              {/* 보내는 코인 선택 */}
              <ThemedText style={styles.sendLabel}>{t('sendingCoin', language)}</ThemedText>
              <View style={styles.selectWrap}>
                <TouchableOpacity style={styles.selectField} onPress={()=>setSendSelectOpen(v=>!v)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={styles.selectIcon}>
                      <Image 
                        source={sendSelectedSymbol==='YOY' 
                          ? require('@/assets/images/yoy.png') 
                          : { uri: `https://static.upbit.com/logos/${sendSelectedSymbol}.png` }} 
                        style={{ width: 20, height: 20, borderRadius: 10 }} 
                      />
                    </View>
                    <ThemedText style={styles.selectText}>{sendSelectedSymbol}</ThemedText>
                  </View>
                  <View style={styles.selectChevron} />
                </TouchableOpacity>
                {sendSelectOpen && (
                  <View style={styles.dropdown}
                  >
                  {walletCoins.filter(c=>c.hasWallet).map(c => (
                    <TouchableOpacity key={`send-dd-${c.symbol}`} style={styles.dropdownItem} onPress={()=>{ setSendSelectedSymbol(c.symbol); setSendSelectOpen(false); }}>
                      <ThemedText style={styles.dropdownText}>{c.symbol}</ThemedText>
                    </TouchableOpacity>
                  ))}
                  </View>
                )}
              </View>


              {/* 수량/금액 토글 */}
              <View style={{ flexDirection:'row', alignItems:'center', gap:18, marginTop:8, marginBottom:8 }}>
                <TouchableOpacity 
                  style={[styles.toggleButton, sendAmountType === 'quantity' && styles.toggleButtonActive]}
                  onPress={() => {
                    if (sendAmountType === 'amount' && sendInput) {
                      // 금액 → 수량 변환
                      const currentAmount = parseFloat(sendInput);
                      const quantity = convertAmountToQuantity(currentAmount, sendSelectedSymbol);
                      setSendInput(quantity.toString());
                    }
                    setSendAmountType('quantity');
                  }}
                >
                  <ThemedText style={[styles.toggleButtonText, sendAmountType === 'quantity' && styles.toggleButtonTextActive]}>
                    {t('quantity', language)}
                  </ThemedText>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.toggleButton, sendAmountType === 'amount' && styles.toggleButtonActive]}
                  onPress={() => {
                    if (sendAmountType === 'quantity' && sendInput) {
                      // 수량 → 금액 변환
                      const currentQuantity = parseFloat(sendInput);
                      const amount = convertQuantityToAmount(currentQuantity, sendSelectedSymbol);
                      setSendInput(amount.toString());
                    }
                    setSendAmountType('amount');
                  }}
                >
                  <ThemedText style={[styles.toggleButtonText, sendAmountType === 'amount' && styles.toggleButtonTextActive]}>
                    {t('amount', language)}
                  </ThemedText>
                </TouchableOpacity>
                {!pricesLoaded && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <ActivityIndicator size="small" color="#FFD700" />
                    <ThemedText style={{ color: '#FFD700', fontSize: 12 }}>
                      {t('loadingPrices', language)}
                    </ThemedText>
                    <ThemedText style={{ color: '#888', fontSize: 10 }}>
                      {language === 'en' ? '(Using fallback)' : '(기본값 사용)'}
                    </ThemedText>
                  </View>
                )}
              </View>

              {/* 비율 버튼 (토글 아래 배치) */}
              <View style={[styles.pctRow]}>
                {[10,25,50,100].map(p => (
                  <TouchableOpacity key={p} onPress={() => {
                    setSendPct(p);
                    if (sendAmountType === 'quantity') {
                      // 보유 수량 기준
                      const q = (ownedSendAmount * p) / 100;
                      setSendInput(String(q));
                    } else {
                      // 금액 기준: 보유 수량 → 금액 환산 후 비율
                      const totalAmount = convertQuantityToAmount(ownedSendAmount, sendSelectedSymbol);
                      const amt = (totalAmount * p) / 100;
                      // 입력은 금액 모드이므로 금액 문자열로 설정
                      setSendInput(String(amt));
                    }
                  }} style={[styles.pctBtn, sendPct===p && styles.pctBtnActive]}>
                    <ThemedText style={[styles.pctText, sendPct===p && styles.pctTextActive]}>{p}%</ThemedText>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <View style={[styles.inputField, { flex: 1, paddingVertical: 0 }] }>
                  <TextInput
                    style={sendAmountType === 'amount' ? styles.numericInputAmount : styles.numericInput}
                    placeholder={sendAmountType === 'quantity' ? t('enterQuantity', language) : t('enterAmount', language)}
                    placeholderTextColor="#666"
                    keyboardType="numeric"
                    value={formatAmount(sendInput)}
                    onChangeText={(v)=>{ 
                      // 포맷팅된 값에서 콤마 제거 후 저장
                      const cleanValue = v.replace(/,/g, '');
                      setSendInput(cleanValue.replace(/[^0-9.]/g,'')); 
                      setSendPct(null); 
                      // URL 기반 요청인 경우 isRequest 상태 유지
                      if (!originalUrlData) {
                        setIsRequest(false); 
                      }
                    }}
                  />
                </View>
                <View style={styles.unitBadge}>
                  <ThemedText style={styles.unitBadgeText}>
                    {sendAmountType === 'quantity' ? sendSelectedSymbol : currency}
                  </ThemedText>
                </View>
              </View>
              <ThemedText style={styles.availableTextRight}>{t('available', language)}: {formatAmount(ownedSendAmount.toString())} {sendSelectedSymbol}</ThemedText>

              <ThemedText style={[styles.sendLabel,{ marginTop: 12 }]}>{t('recipientAddress', language)}</ThemedText>
              <View style={styles.addrField}>
                <TextInput
                  value={sendToAddress}
                  onChangeText={(text) => {
                    // yooy://pay URL인지 확인하고 파싱
                    const parsed = parsePayUri(text);
                    if (parsed) {
                      // URL 검증
                      const validation = validateSendUrl(parsed);
                      
                      // 코인 종류가 다르면 보내기 자체를 막음
                      if (!validation.isValid) {
                        // 실패 메시지 표시 (보내기 불가)
                        Alert.alert(
                          language === 'en' ? '❌ Transaction Blocked' : '❌ 거래 차단',
                          validation.errors.join('\n\n'),
                          [
                            {
                              text: language === 'en' ? 'OK' : '확인',
                              onPress: () => {
                                // 입력값 초기화
                                setSendToAddress('');
                                setSendInput('');
                                setIsRequest(false);
                              }
                            }
                          ]
                        );
                        return;
                      }
                      
                      // 데이터 반영
                      setSendToAddress(parsed.addr);
                      setSendSelectedSymbol(parsed.sym || sendSelectedSymbol);
                      setSendInput(parsed.amt || '');
                      setIsRequest(true); // 요청 상태로 설정
                      setOriginalUrlData(parsed); // 원본 URL 데이터 저장
                      
                      // 수량 경고가 있으면 표시 (보내기는 가능)
                      if (validation.hasWarnings) {
                        Alert.alert(
                          language === 'en' ? '⚠️ Amount Warning' : '⚠️ 수량 경고',
                          validation.warnings.join('\n\n'),
                          [
                            {
                              text: language === 'en' ? 'OK' : '확인'
                            }
                          ]
                        );
                      }
                    } else {
                      // 일반 주소면 그대로 설정
                      setSendToAddress(text);
                      setIsRequest(false); // 일반 상태로 설정
                    }
                  }}
                  placeholder="0x..."
                  placeholderTextColor="#666"
                  style={{ color:'#fff', flex:1 }}
                />
                <View style={{ flexDirection:'row', gap: 8 }}>
                  {/* 붙여넣기 */}
                  <TouchableOpacity accessibilityLabel="Paste" style={[styles.addrIconBtn,{ backgroundColor:'#243034', borderColor:'#375A64' }]} onPress={async()=>{ 
                    try{ 
                      const text = await (navigator as any)?.clipboard?.readText?.(); 
                      if(text) {
                        // yooy://pay URL인지 확인하고 파싱
                        const parsed = parsePayUri(text);
                        if (parsed) {
                          // 데이터 반영 (항상 붙여넣기 허용)
                          setSendToAddress(parsed.addr);
                          setSendSelectedSymbol(parsed.sym || sendSelectedSymbol);
                          
                          // URL에서 받은 수량을 현재 모드에 따라 표시
                          const urlAmount = parseFloat(parsed.amt || '0');
                          if (sendAmountType === 'amount') {
                            // 금액 모드인 경우 수량을 금액으로 변환하여 표시
                            const amountValue = convertQuantityToAmount(urlAmount, parsed.sym || sendSelectedSymbol);
                            setSendInput(amountValue.toString());
                          } else {
                            // 수량 모드인 경우 그대로 표시
                            setSendInput(parsed.amt || '');
                          }
                          
                          setIsRequest(true); // 요청 상태로 설정
                          setOriginalUrlData(parsed); // 원본 URL 데이터 저장
                          
                          // URL 검증 (붙여넣기 후 경고만 표시)
                          const validation = validateSendUrl(parsed, parsed.amt);
                          
                          // 검증 실패 시 경고 표시 (붙여넣기는 허용)
                          if (!validation.isValid) {
                            Alert.alert(
                              language === 'en' ? '⚠️ Paste Warning' : '⚠️ 붙여넣기 경고',
                              validation.errors.join('\n\n') + '\n\n' + (language === 'en' ? 'You can still modify the values and try again.' : '값을 수정한 후 다시 시도할 수 있습니다.'),
                              [
                                {
                                  text: language === 'en' ? 'OK' : '확인'
                                }
                              ]
                            );
                          } else if (validation.hasWarnings) {
                            // 수량 경고가 있으면 표시
                            Alert.alert(
                              language === 'en' ? '⚠️ Amount Warning' : '⚠️ 수량 경고',
                              validation.warnings.join('\n\n'),
                              [
                                {
                                  text: language === 'en' ? 'OK' : '확인'
                                }
                              ]
                            );
                          }
                        } else {
                          // 일반 주소면 그대로 설정
                          setSendToAddress(text);
                          setIsRequest(false); // 일반 상태로 설정
                          setOriginalUrlData(null); // 원본 URL 데이터 초기화
                        }
                      }
                    }catch{}
                  }}>
                    <Ionicons name="clipboard-outline" size={18} color="#D5E7EC" />
                  </TouchableOpacity>
                  {/* 이미지 스캔 */}
                  <TouchableOpacity accessibilityLabel="Scan Image" style={[styles.addrIconBtn,{ backgroundColor:'#243034', borderColor:'#375A64' }]} onPress={async()=>{
                    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality:1 });
                    if (!res.canceled && res.assets?.length) {
                      try {
                        const code = await scanImageWithAll(res.assets[0].uri);
                        if (code) {
                          const parsed = parsePayUri(code);
                          if (parsed) {
                            setSendToAddress(parsed.addr);
                            setSendSelectedSymbol(parsed.sym || sendSelectedSymbol);
                            setSendInput(parsed.amt || '');
                            setIsRequest(true);
                            setOriginalUrlData(parsed);
                            const validation = validateSendUrl(parsed, parsed.amt);
                            if (!validation.isValid) {
                              Alert.alert(
                                language === 'en' ? '⚠️ Scan Warning' : '⚠️ 스캔 경고',
                                validation.errors.join('\n\n') + '\n\n' + (language === 'en' ? 'You can still modify the values and try again.' : '값을 수정한 후 다시 시도할 수 있습니다.'),
                                [{ text: language === 'en' ? 'OK' : '확인' }]
                              );
                            } else if (validation.hasWarnings) {
                              Alert.alert(
                                language === 'en' ? '⚠️ Amount Warning' : '⚠️ 수량 경고',
                                validation.warnings.join('\n\n'),
                                [{ text: language === 'en' ? 'OK' : '확인' }]
                              );
                            }
                          } else {
                            setSendToAddress(code);
                            setIsRequest(false);
                            setOriginalUrlData(null);
                          }
                        } else {
                          Alert.alert(
                            language==='en'?'Scan failed':'스캔 실패',
                            language==='en'?'Could not detect a QR code in the selected image.':'선택한 이미지에서 QR 코드를 찾을 수 없습니다.'
                          );
                        }
                      } catch (e) {
                        Alert.alert(language==='en'?'Scan error':'스캔 오류', String(e instanceof Error ? e.message : e));
                      }
                    }
                  }}>
                    <Ionicons name="image-outline" size={18} color="#D5E7EC" />
                  </TouchableOpacity>
                  {/* 카메라 스캔 */}
                  <TouchableOpacity accessibilityLabel="Scan QR" style={[styles.addrIconBtn,{ backgroundColor:'#243034', borderColor:'#375A64' }]} onPress={()=>setScanOpen(true)}>
                    <Ionicons name="scan-outline" size={18} color="#D5E7EC" />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={{ flexDirection:'row', gap: 12, marginTop: 14 }}>
                {/* 거부하기 버튼 */}
                <TouchableOpacity 
                  style={[styles.secondaryCta, { flex: 1 }]} 
                  onPress={()=>{
                    if (isRequest && sendInput) {
                      // 요청 거부: 상대방에게 알림 전송
                      Alert.alert(
                        language === 'en' ? 'Request Rejected' : '요청 거부',
                        language === 'en' ? 'Payment request has been rejected and the sender has been notified' : '결제 요청이 거부되었으며 발신자에게 알림이 전송되었습니다',
                        [
                          {
                            text: language === 'en' ? 'OK' : '확인',
                            onPress: () => {
                              // 입력값 초기화
                              setSendToAddress('');
                              setSendInput('');
                              setSendPct(null);
                              setIsRequest(false);
                              setOriginalUrlData(null);
                            }
                          }
                        ]
                      );
                    }
                  }}
                >
                  <ThemedText style={styles.secondaryCtaText}>{t('reject', language)}</ThemedText>
                </TouchableOpacity>
                
                {/* 초기화 버튼 */}
                <TouchableOpacity 
                  style={[styles.secondaryCta, { flex: 1 }]}
                  onPress={() => {
                    setSendToAddress('');
                    setSendInput('');
                    setSendPct(null);
                    setIsRequest(false);
                    setOriginalUrlData(null);
                  }}
                >
                  <ThemedText style={styles.secondaryCtaText}>{t('reset', language)}</ThemedText>
                </TouchableOpacity>
                
                {/* 보내기 버튼 */}
                <TouchableOpacity 
                  style={[styles.primaryCta, sendErrorText && styles.primaryCtaError, { flex: 1 }]}
                  onPress={handleSendTransaction}
                >
                  <ThemedText style={[styles.primaryCtaText, sendErrorText && styles.primaryCtaErrorText]}>
                    {sendErrorText ? sendErrorText : t('send', language)}
                  </ThemedText>
                </TouchableOpacity>
              </View>

              {/* 경고문 하단 */}
              <View style={[styles.warningBox,{ marginTop: 16 }]}>
                <ThemedText style={styles.warningText}>
                  {t('addressWarning', language)}
                </ThemedText>
              </View>
            </View>
            
            
            <View style={styles.walletSection}>
              <View style={{ alignItems:'center', gap: 4 }}>
                <View style={{ flexDirection:'row', alignItems:'baseline', gap: 6 }}>
                  <ThemedText style={styles.sectionTitle}>{t('walletCreatableCoins', language)}</ThemedText>
                  <ThemedText style={styles.coinCounter}>( {createdWalletsCount} / {totalCoinsCount} )</ThemedText>
                </View>
                <ThemedText style={styles.sectionSubtitle}>{t('walletCreatableDescription', language)}</ThemedText>
              </View>
            </View>
            
            <View style={styles.walletGrid}>
              {walletCoins.map(c => (
                <View key={`send-${c.symbol}`} style={[styles.walletCard, c.hasAsset ? styles.walletCardActive : styles.walletCardInactive]}>
                  <View style={styles.walletIcon}>
                    <CoinLogo symbol={c.symbol} />
                  </View>
                  <ThemedText style={styles.walletName}>{c.name}</ThemedText>
                  <ThemedText style={styles.walletNetwork}>{c.network}</ThemedText>
                  <TouchableOpacity 
                    style={[styles.walletBtn, c.hasWallet ? styles.walletBtnActive : undefined]}
                    onPress={() => {
                      if (c.hasWallet) {
                        // 지갑이 생성되었으면 QR1 표시
                        handleOpenQrModal(c);
                      } else {
                        // 지갑이 없으면 생성
                        handleCreateWallet(c);
                      }
                    }}
                  >
                    <ThemedText style={[styles.walletBtnText, c.hasWallet && styles.walletBtnTextActive]}>
                      {c.hasWallet 
                        ? (language === 'en' ? `${c.symbol} QR Code` : `${c.symbol} QR 코드`)
                        : t('createWallet', language)
                      }
                    </ThemedText>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        )}

        {activeTab === 'receive' && (
          <View>
            <ThemedText type="subtitle">{t('receive', language)}</ThemedText>
            <View style={styles.receiveSection}>
              <View style={styles.receiveCard}>
                <View style={styles.receiveContent}>
                  <View style={styles.qrCodeContainer}>
                    <View style={styles.qrCodePlaceholder}>
                      {(() => {
                        const addr = getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress || '0x0000000000000000000000000000000000000000';
                        // 금액 모드인 경우 수량으로 변환
                        const amountForUrl = recvAmountType === 'amount' 
                          ? convertAmountToQuantity(parseFloat(recvInput) || 0, recvSelectedSymbol).toString()
                          : recvInput;
                        const payload = buildPayUri(addr, recvSelectedSymbol, amountForUrl);
                        if (QRCode) {
                          const Comp = QRCode as any;
                          return (
                            <Comp 
                              value={payload} 
                              size={160} 
                              backgroundColor="#FFFFFF" 
                              color="#000000"
                              logo={require('@/assets/images/side_logo.png')}
                              logoSize={32}
                              logoBackgroundColor="#000000"
                              logoMargin={4}
                              logoBorderRadius={4}
                            />
                          );
                        }
                        const url = `https://chart.googleapis.com/chart?cht=qr&chs=240x240&chld=L|0&chl=${encodeURIComponent(payload)}`;
                        return (
                          <View style={styles.qrCodeFallback}>
                            <Image source={{ uri: url }} style={{ width: 160, height: 160 }} resizeMode="contain" />
                            <View style={styles.qrLogoOverlayQR2}>
                              <Image 
                                source={require('@/assets/images/side_logo.png')} 
                                style={styles.logoImageSmall}
                                resizeMode="contain"
                              />
                            </View>
                          </View>
                        );
                      })()}
                    </View>
                  </View>

                  {/* [ID] 지갑 보내기 버튼 제거 (요청에 따른 삭제) */}

                  <ThemedText style={[styles.receiveTitle,{ marginTop: 12 }]}>{`[${recvSelectedSymbol}] ${language==='en'?'Receive Address':'받을 주소'}`}</ThemedText>
                  <View style={styles.addressBox}>
                    <ThemedText style={styles.addressText} numberOfLines={1} ellipsizeMode="middle">
                      {getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress || '—'}
                    </ThemedText>
                    <TouchableOpacity style={styles.copyButton} onPress={()=>{ const a = getWalletBySymbol(recvSelectedSymbol)?.address || recvAddress; if(!a) return; (navigator as any)?.clipboard?.writeText?.(a); }}>
                      <ThemedText style={styles.copyButtonText}>{t('copy', language)}</ThemedText>
                    </TouchableOpacity>
                  </View>

                  <View style={{ width:'100%', marginTop: 14 }}>
                    <ThemedText style={styles.receiveSubtitle}>{language==='en'?'Select coin received':'받을 코인'}</ThemedText>
                    <View style={styles.selectWrap}>
                      <TouchableOpacity style={styles.selectField} onPress={()=>setRecvSelectOpen(v=>!v)}>
                        <ThemedText style={styles.selectText}>{recvSelectedSymbol}</ThemedText>
                        <View style={styles.selectChevron} />
                      </TouchableOpacity>
                      {recvSelectOpen && (
                        <View style={styles.dropdown}>
                          {walletCoins.filter(c=>c.hasWallet).map(c => (
                            <TouchableOpacity key={`recv-dd-${c.symbol}`} style={styles.dropdownItem} onPress={()=>{ 
                              setRecvSelectedSymbol(c.symbol); 
                              setRecvSelectOpen(false);
                              const wallet = getWalletBySymbol(c.symbol);
                              if (wallet) setRecvAddress(wallet.address);
                            }}>
                              <ThemedText style={styles.dropdownText}>{c.symbol}</ThemedText>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>

                    {/* 수량/금액 토글 */}
                    <View style={{ flexDirection:'row', alignItems:'center', gap:8, marginTop:10, marginBottom:8 }}>
                      <TouchableOpacity 
                        style={[styles.toggleButton, recvAmountType === 'quantity' && styles.toggleButtonActive]}
                        onPress={() => {
                          if (recvAmountType === 'amount' && recvInput) {
                            // 금액 → 수량 변환
                            const currentAmount = parseFloat(recvInput);
                            const quantity = convertAmountToQuantity(currentAmount, recvSelectedSymbol);
                            setRecvInput(quantity.toString());
                          }
                          setRecvAmountType('quantity');
                        }}
                      >
                        <ThemedText style={[styles.toggleButtonText, recvAmountType === 'quantity' && styles.toggleButtonTextActive]}>
                          {t('quantity', language)}
                        </ThemedText>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={[styles.toggleButton, recvAmountType === 'amount' && styles.toggleButtonActive]}
                        onPress={() => {
                          if (recvAmountType === 'quantity' && recvInput) {
                            // 수량 → 금액 변환
                            const currentQuantity = parseFloat(recvInput);
                            const amount = convertQuantityToAmount(currentQuantity, recvSelectedSymbol);
                            setRecvInput(amount.toString());
                          }
                          setRecvAmountType('amount');
                        }}
                      >
                        <ThemedText style={[styles.toggleButtonText, recvAmountType === 'amount' && styles.toggleButtonTextActive]}>
                          {t('amount', language)}
                        </ThemedText>
                      </TouchableOpacity>
                      {!pricesLoaded && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <ActivityIndicator size="small" color="#FFD700" />
                          <ThemedText style={{ color: '#FFD700', fontSize: 12 }}>
                            {t('loadingPrices', language)}
                          </ThemedText>
                          <ThemedText style={{ color: '#888', fontSize: 10 }}>
                            {language === 'en' ? '(Using fallback)' : '(기본값 사용)'}
                          </ThemedText>
                        </View>
                      )}
                    </View>

                    <View style={{ flexDirection:'row', alignItems:'center', gap:8, marginTop:10 }}>
                      <View style={[styles.inputField, { flex:1, paddingVertical:0 }] }>
                        <TextInput
                          style={recvAmountType === 'amount' ? styles.numericInputAmount : styles.numericInput}
                          placeholder={recvAmountType === 'quantity' ? (language==='en'?'Quantity':'수량') : (language==='en'?'Amount':'금액')}
                          placeholderTextColor="#666"
                          keyboardType="numeric"
                          value={formatAmount(recvInput)}
                          onChangeText={(v)=>{ 
                            // 포맷팅된 값에서 콤마 제거 후 저장
                            const cleanValue = v.replace(/,/g, '');
                            setRecvInput(cleanValue.replace(/[^0-9.]/g,'')); 
                          }}
                        />
                      </View>
                      <View style={styles.unitBadge}>
                        <ThemedText style={styles.unitBadgeText}>
                          {recvAmountType === 'quantity' ? recvSelectedSymbol : currency}
                        </ThemedText>
                      </View>
                    </View>

                    <ThemedText style={[styles.receiveSubtitle,{ marginTop: 12 }]}>{language==='en'?'Receive address':'받을 주소'}</ThemedText>
                    <View style={styles.addrField}>
                      <TextInput 
                        value={recvAddress} 
                        placeholder={language==='en'?'Enter yooy://pay URL or address':'yooy://pay URL 또는 주소 입력'} 
                        placeholderTextColor="#666" 
                        style={{ color:'#fff', flex:1 }} 
                        editable={true}
                        onChangeText={(text) => {
                          setRecvAddress(text);
                          // yooy://pay URL인 경우 검증 실행
                          if (text.startsWith('yooy://pay')) {
                            handleReceiveUrlInput(text);
                          }
                        }}
                      />
                    </View>
                  </View>

                  <View style={[styles.ctaRow,{ width:'100%', alignSelf:'stretch' }]}>
                    <TouchableOpacity style={[styles.ctaShare,{ flex:1.5, width:undefined }]} onPress={()=>{
                      const addr = getWalletBySymbol(recvSelectedSymbol)?.address||recvAddress||'';
                      // 금액 모드인 경우 수량으로 변환
                      const amountForUrl = recvAmountType === 'amount' 
                        ? convertAmountToQuantity(parseFloat(recvInput) || 0, recvSelectedSymbol).toString()
                        : recvInput;
                      const payload = buildPayUri(addr, recvSelectedSymbol, amountForUrl);
                    // 팝업 모달로 열기
                    setQrCoin({ symbol: recvSelectedSymbol, name: getCoinDisplayName(recvSelectedSymbol), network: getCoinNetwork(recvSelectedSymbol), address: addr });
                    setQrModalTab('receive');
                    setQrModalType('pngsave'); // PNG Save 팝업으로 설정
                    setQrModalVisible(true);
                    }}>
                      <ThemedText style={styles.ctaShareText} numberOfLines={1}>{language==='en'?'Png Save':'Png 저장'}</ThemedText>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.ctaCopy,{ flex:2, width:undefined }]} onPress={handleShareQr}>
                      <ThemedText style={styles.ctaCopyText} numberOfLines={1}>{language==='en'?'Share QR':'QR공유하기'}</ThemedText>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.ctaCopy,{ flex:1.5, width:undefined }]} onPress={async ()=>{ 
                      try {
                        const addr = getWalletBySymbol(recvSelectedSymbol)?.address||recvAddress||'';
                        // 금액 모드인 경우 수량으로 변환
                        const amountForUrl = recvAmountType === 'amount' 
                          ? convertAmountToQuantity(parseFloat(recvInput) || 0, recvSelectedSymbol).toString()
                          : recvInput;
                        const uri = buildPayUri(addr, recvSelectedSymbol, amountForUrl); 
                        await (navigator as any)?.clipboard?.writeText?.(uri);
                        setCopySuccess(true);
                        setTimeout(() => setCopySuccess(false), 2000); // 2초 후 원래 상태로
                      } catch (error) {
                        console.error('Copy failed:', error);
                      }
                    }}>
                      {copySuccess ? (
                        <Ionicons name="checkmark" size={16} color="#4CAF50" />
                      ) : (
                        <ThemedText style={styles.ctaCopyText} numberOfLines={1}>{language==='en'?'Copy':'복사하기'}</ThemedText>
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={[styles.warningBox,{ marginTop: 12 }]}>
                    <ThemedText style={styles.warningText}>
                      {t('addressWarning', language)}
                    </ThemedText>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.walletSection}>
              <View style={{ flexDirection:'row', alignItems:'baseline', gap: 6 }}>
                <ThemedText style={styles.sectionTitle}>{t('walletCreatableCoins', language)}</ThemedText>
                <ThemedText style={styles.coinCounter}>( {createdWalletsCount} / {totalCoinsCount} )</ThemedText>
              </View>
              <ThemedText style={styles.sectionSubtitle}>{t('walletCreatableDescription', language)}</ThemedText>
              
              <View style={styles.walletGrid}>
                {walletCoins.map(c => (
                  <View key={`recv-${c.symbol}`} style={[styles.walletCard, c.hasAsset ? styles.walletCardActive : styles.walletCardInactive]}>
                    <View style={styles.walletIcon}>
                      <CoinLogo symbol={c.symbol} />
                    </View>
                    <ThemedText style={styles.walletName}>{c.name}</ThemedText>
                    <ThemedText style={styles.walletNetwork}>{c.network}</ThemedText>
                    <TouchableOpacity 
                      style={[styles.walletBtn, c.hasWallet ? styles.walletBtnActive : undefined]}
                      onPress={() => {
                        if (c.hasWallet) {
                          // 지갑이 생성되었으면 QR1 표시
                          handleOpenQrModal(c);
                        } else {
                          // 지갑이 없으면 생성
                          handleCreateWallet(c);
                        }
                      }}
                    >
                      <ThemedText style={[styles.walletBtnText, c.hasWallet && styles.walletBtnTextActive]}>
                        {c.hasWallet 
                          ? (language === 'en' ? `${c.symbol} QR Code` : `${c.symbol} QR 코드`)
                          : t('createWallet', language)
                        }
                      </ThemedText>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* QR 스캔 모달 */}
        <Modal visible={scanOpen} transparent animationType="slide" onRequestClose={()=>setScanOpen(false)}>
          <View style={{ flex:1, backgroundColor:'rgba(0,0,0,0.9)', justifyContent:'center', alignItems:'center' }}>
            {hasCamPerm === false ? (
              <ThemedText style={{ color:'#fff' }}>{language==='en'?'Camera permission denied':'카메라 권한이 없습니다'}</ThemedText>
            ) : (
              <View style={{ width:'90%', maxWidth:420, aspectRatio:0.75, overflow:'hidden', borderRadius:16, borderWidth:2, borderColor:'#FFD700', position:'relative', backgroundColor:'#000' }}>
                {VisionCamera ? (
                  // VisionCamera 경로
                  <View style={{ flex:1 }}>
                    {(() => {
                      const devices = useCameraDevices?.();
                      const device = devices?.back;
                      const codeScanner = useCodeScanner?.({
                        codeTypes: ['qr', 'ean-13', 'code-128'],
                        onCodeScanned: (codes: any[]) => {
                          const value = String(codes?.[0]?.value || codes?.[0]?.rawValue || '');
                          if (!value) return;
                          const parsed = parsePayUri(value);
                          if (parsed) {
                            // 데이터 반영 (항상 스캔 허용)
                            setSendToAddress(parsed.addr);
                            setSendSelectedSymbol(parsed.sym || sendSelectedSymbol);
                            setSendInput(parsed.amt || '');
                            setIsRequest(true); // 요청 상태로 설정
                            setOriginalUrlData(parsed); // 원본 URL 데이터 저장
                            
                            // URL 검증 (스캔 후 경고만 표시)
                            const validation = validateSendUrl(parsed, parsed.amt);
                            
                            // 검증 실패 시 경고 표시 (스캔은 허용)
                            if (!validation.isValid) {
                              Alert.alert(
                                language === 'en' ? '⚠️ Scan Warning' : '⚠️ 스캔 경고',
                                validation.errors.join('\n\n') + '\n\n' + (language === 'en' ? 'You can still modify the values and try again.' : '값을 수정한 후 다시 시도할 수 있습니다.'),
                                [
                                  {
                                    text: language === 'en' ? 'OK' : '확인'
                                  }
                                ]
                              );
                            } else if (validation.hasWarnings) {
                              // 수량 경고가 있으면 표시
                              Alert.alert(
                                language === 'en' ? '⚠️ Amount Warning' : '⚠️ 수량 경고',
                                validation.warnings.join('\n\n'),
                                [
                                  {
                                    text: language === 'en' ? 'OK' : '확인'
                                  }
                                ]
                              );
                            }
                          } else {
                            setSendToAddress(value);
                            setIsRequest(false); // 일반 상태로 설정
                            setOriginalUrlData(null); // 원본 URL 데이터 초기화
                          }
                          setScanOpen(false);
                        },
                      });
                      if (!device) return <View style={{ flex:1 }} />;
                      return (
                        <VisionCamera
                          style={{ flex:1 }}
                          device={device}
                          isActive={true}
                          codeScanner={codeScanner}
                        />
                      );
                    })()}
                  </View>
                ) : (
                  // Expo BarCodeScanner 폴백 경로
                  <BarCodeScanner
                    style={{ flex:1 }}
                    onBarCodeScanned={({ data }) => {
                      const parsed = parsePayUri(String(data));
                      if (parsed) {
                        // 데이터 반영 (항상 스캔 허용)
                        setSendToAddress(parsed.addr);
                        setSendSelectedSymbol(parsed.sym || sendSelectedSymbol);
                        setSendInput(parsed.amt || '');
                        setIsRequest(true); // 요청 상태로 설정
                        setOriginalUrlData(parsed); // 원본 URL 데이터 저장
                        
                        // URL 검증 (스캔 후 경고만 표시)
                        const validation = validateSendUrl(parsed);
                        
                        // 검증 실패 시 경고 표시 (스캔은 허용)
                        if (!validation.isValid) {
                          Alert.alert(
                            language === 'en' ? '⚠️ Scan Warning' : '⚠️ 스캔 경고',
                            validation.errors.join('\n\n') + '\n\n' + (language === 'en' ? 'You can still modify the values and try again.' : '값을 수정한 후 다시 시도할 수 있습니다.'),
                            [
                              {
                                text: language === 'en' ? 'OK' : '확인'
                              }
                            ]
                          );
                        } else if (validation.hasWarnings) {
                          // 수량 경고가 있으면 표시
                          Alert.alert(
                            language === 'en' ? '⚠️ Amount Warning' : '⚠️ 수량 경고',
                            validation.warnings.join('\n\n'),
                            [
                              {
                                text: language === 'en' ? 'OK' : '확인'
                              }
                            ]
                          );
                        }
                      } else {
                        setSendToAddress(String(data));
                        setIsRequest(false); // 일반 상태로 설정
                        setOriginalUrlData(null); // 원본 URL 데이터 초기화
                      }
                      setScanOpen(false);
                    }}
                  />
                )}
                {/* 가이드 프레임 */}
                <View style={{ position:'absolute', left:'10%', right:'10%', top:'20%', bottom:'20%', borderWidth:3, borderColor:'#FFD700', borderRadius:12 }} />
                {/* 스캔 레이저 애니메이션 */}
                <Animated.View style={{ position:'absolute', left:'10%', right:'10%', top:'20%', transform:[{ translateY: scanLineY }] }}>
                  <View style={{ height:2, backgroundColor:'#FF3B30', width:'100%' }} />
                </Animated.View>
                <View style={{ position:'absolute', left:0, right:0, bottom:16, alignItems:'center' }}>
                  <ThemedText style={{ color:'#fff' }}>{language==='en'?'Align the QR within the frame':'QR를 프레임 안에 맞춰주세요'}</ThemedText>
                </View>
              </View>
            )}
            <View style={{ width:'90%', maxWidth:420, marginTop:16, alignSelf:'center' }}>
              <TouchableOpacity style={[styles.scanFullBtn, { backgroundColor:'#3A3A3A', borderColor:'#4A4A4A' }]} onPress={()=>setScanOpen(false)}>
                <ThemedText style={styles.scanFullBtnText}>{language==='en'?'Close':'닫기'}</ThemedText>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {activeTab === 'history' && (
          <View>
            <View style={styles.quickHeaderRow}>
              <ThemedText style={styles.quickHeader}>{language==='en'?'Quick Actions':'빠른 액션'}</ThemedText>
            </View>
            <View style={styles.quickGrid}>
              {quickEntries.filter(e => (quickActionsState as any)[e.key]).map(renderQuickTile)}
              {quickActionsState.chat !== false && (
                <TouchableOpacity style={styles.quickTile} onPress={()=>setQuickSettingsVisible(true)}>
                  <View style={styles.tileIcon}><ThemedText style={styles.tileIconText}>⋯</ThemedText></View>
                  <ThemedText style={styles.tileText}>Quick Set</ThemedText>
                </TouchableOpacity>
              )}
            </View>

            <ThemedText type="subtitle">{t('transactionHistory', language)}</ThemedText>
            <View style={styles.txTable}>
              <View style={styles.txHeader}>
                <ThemedText style={[styles.txHeadText, {flex:1.2}]}>Time</ThemedText>
                <ThemedText style={[styles.txHeadText, {flex:1.1}]}>Type</ThemedText>
                <ThemedText style={[styles.txHeadText, {flex:1}]}>Amount</ThemedText>
                <ThemedText style={[styles.txHeadText, {flex:0.9}]}>Status</ThemedText>
                <ThemedText style={[styles.txHeadText, {flex:1.4, textAlign:'right'}]}>Memo</ThemedText>
              </View>
              {(() => {
                // 전역 거래 스토어에서 모든 거래 기록 가져오기
                const allTransactions = getTransactions({ limit: 1000 });
                const paginatedTransactions = allTransactions.slice(((historyPage||1)-1)*40, (historyPage||1)*40);
                
                return paginatedTransactions.map(tx => (
                  <TouchableOpacity key={tx.id} style={styles.txRow} onPress={()=>setTxDetail({
                    id: tx.id,
                    type: tx.type,
                    amount: tx.amount || tx.fromAmount || tx.toAmount || 0,
                    currency: tx.symbol || tx.fromToken || tx.toToken || '',
                    status: tx.status || (tx.success ? 'completed' : 'failed'),
                    timestamp: tx.timestamp,
                    memo: tx.memo || '',
                    description: tx.description
                  })}>
                    <ThemedText style={[styles.txCell, {flex:1.2}]} numberOfLines={1}>
                      {(() => {
                        try {
                          // ISO 형식 또는 기존 형식 모두 처리
                          let date: Date;
                          if (tx.timestamp.includes('T')) {
                            // ISO 형식인 경우
                            date = new Date(tx.timestamp);
                          } else {
                            // 기존 한국어 형식인 경우
                            date = new Date(tx.timestamp.replace(/\./g, '-'));
                          }
                          
                          if (isNaN(date.getTime())) {
                            // 여전히 유효하지 않은 경우 현재 날짜 사용
                            date = new Date();
                          }
                          
                          return date.toLocaleDateString('ko-KR', { 
                            month: 'short', 
                            day: 'numeric' 
                          });
                        } catch (error) {
                          // 오류 발생 시 현재 날짜 사용
                          return new Date().toLocaleDateString('ko-KR', { 
                            month: 'short', 
                            day: 'numeric' 
                          });
                        }
                      })()}
                    </ThemedText>
                    <ThemedText style={[styles.txCell, {flex:1.1, color: getTypeColor(tx.type)}]} numberOfLines={1}>
                      {tx.type.toUpperCase()}
                    </ThemedText>
                    <ThemedText style={[styles.txCell, {flex:1}]} numberOfLines={1}>
                      {tx.type === 'swap' 
                        ? tx.swapType === 'from' 
                          ? `-${tx.amount || tx.change || 0} ${tx.symbol || ''}`
                          : `+${tx.amount || tx.change || 0} ${tx.symbol || ''}`
                        : `${tx.amount || tx.change || 0} ${tx.symbol || ''}`
                      }
                    </ThemedText>
                    <ThemedText style={[styles.txCell, {flex:0.9, color: (tx.status || (tx.success ? 'completed' : 'failed'))==='completed'?'#4CAF50':(tx.status || (tx.success ? 'completed' : 'failed'))==='failed'?'#F44336':'#FFD54F'}]} numberOfLines={1}>
                      {tx.status || (tx.success ? 'completed' : 'failed')}
                    </ThemedText>
                    <View style={[styles.txMemoCell, {flex:1.4}]}> 
                      {memoEditingId===tx.id ? (
                        <View style={styles.memoEditRow}>
                          <TextInput style={styles.memoInput} value={memoDraft} onChangeText={setMemoDraft} placeholder="Add memo" placeholderTextColor="#666" />
                          <TouchableOpacity style={styles.memoSaveBtn} onPress={async()=>{ await updateTransactionMemo(tx.id, memoDraft); setMemoEditingId(null); }}>
                            <ThemedText style={styles.memoSaveText}>Save</ThemedText>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity style={[styles.memoView,{flex:1}]} onPress={()=>{ setMemoEditingId(tx.id); setMemoDraft(tx.memo||''); }}>
                          <ThemedText style={[styles.txCell,{textAlign:'right', maxWidth: 80, color: tx.memo ? '#FFFFFF' : '#FFD700'}]} numberOfLines={1} ellipsizeMode="tail">
                            {tx.memo ? tx.memo : '✎'}
                          </ThemedText>
                        </TouchableOpacity>
                      )}
                    </View>
                  </TouchableOpacity>
                ));
              })()}
            </View>
            {/* Pagination */}
            {(() => { 
              const total = getTransactions({ limit: 1000 }).length; 
              const pages = Math.max(1, Math.ceil(total/40)); 
              return (
                <View style={{ flexDirection:'row', justifyContent:'center', gap:8, paddingVertical:12 }}>
                  {Array.from({length: pages}).map((_,i)=> (
                    <TouchableOpacity key={`pg-${i+1}`} onPress={()=>setHistoryPage(i+1)} style={{ paddingHorizontal:10, paddingVertical:6, borderRadius:8, borderWidth:1, borderColor:'#333', backgroundColor: (historyPage||1)===(i+1)?'#FFD700':'#111' }}>
                      <ThemedText style={{ color: (historyPage||1)===(i+1)?'#000':'#fff', fontWeight:'800' }}>{i+1}</ThemedText>
                    </TouchableOpacity>
                  ))}
                </View>
              ); 
            })()}
          </View>
        )}

        {/* 주문내역 탭 */}
        {activeTab === 'orders' && (
          <View>
            <View style={styles.quickHeaderRow}>
              <ThemedText style={styles.quickHeader}>{language==='en'?'Quick Actions':'빠른 액션'}</ThemedText>
            </View>
            <View style={styles.quickGrid}>
              {quickEntries.filter(e => (quickActionsState as any)[e.key]).map(renderQuickTile)}
              {quickActionsState.chat !== false && (
                <TouchableOpacity style={styles.quickTile} onPress={()=>setQuickSettingsVisible(true)}>
                  <View style={styles.tileIcon}><ThemedText style={styles.tileIconText}>⋯</ThemedText></View>
                  <ThemedText style={styles.tileText}>Quick Set</ThemedText>
                </TouchableOpacity>
              )}
            </View>

            {/* 주문 폼 섹션 */}
            <View style={styles.orderFormSection}>
              <ThemedText type="subtitle">{language === 'en' ? 'Place Order' : '주문하기'}</ThemedText>
              
              {/* 매수/매도 선택 */}
              <View style={styles.orderTypeContainer}>
                <TouchableOpacity
                  style={[styles.orderTypeButton, orderType === 'buy' && styles.orderTypeButtonActive]}
                  onPress={() => setOrderType('buy')}
                >
                  <ThemedText style={[styles.orderTypeText, orderType === 'buy' && styles.orderTypeTextActive]}>
                    {language === 'en' ? 'Buy' : '매수'}
                  </ThemedText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.orderTypeButton, orderType === 'sell' && styles.orderTypeButtonActive]}
                  onPress={() => setOrderType('sell')}
                >
                  <ThemedText style={[styles.orderTypeText, orderType === 'sell' && styles.orderTypeTextActive]}>
                    {language === 'en' ? 'Sell' : '매도'}
                  </ThemedText>
                </TouchableOpacity>
              </View>

              {/* 종목 선택 */}
              <View style={styles.orderInputSection}>
                <ThemedText style={styles.orderInputLabel}>{language === 'en' ? 'Symbol' : '종목'}</ThemedText>
                <View style={styles.orderInputContainer}>
                  <TextInput
                    style={styles.orderInput}
                    value={orderSymbol}
                    onChangeText={setOrderSymbol}
                    placeholder={language === 'en' ? 'e.g., BTC/KRW' : '예: BTC/KRW'}
                    placeholderTextColor="#666"
                  />
                </View>
              </View>

              {/* 가격 입력 */}
              <View style={styles.orderInputSection}>
                <ThemedText style={styles.orderInputLabel}>{language === 'en' ? 'Price' : '가격'}</ThemedText>
                <View style={styles.orderInputContainer}>
                  <TextInput
                    style={styles.orderInput}
                    value={orderPrice}
                    onChangeText={setOrderPrice}
                    placeholder={language === 'en' ? 'Enter price' : '가격 입력'}
                    placeholderTextColor="#666"
                    keyboardType="numeric"
                  />
                </View>
              </View>

              {/* 수량 입력 */}
              <View style={styles.orderInputSection}>
                <ThemedText style={styles.orderInputLabel}>{language === 'en' ? 'Quantity' : '수량'}</ThemedText>
                <View style={styles.orderInputContainer}>
                  <TextInput
                    style={styles.orderInput}
                    value={orderQuantity}
                    onChangeText={setOrderQuantity}
                    placeholder={language === 'en' ? 'Enter quantity' : '수량 입력'}
                    placeholderTextColor="#666"
                    keyboardType="numeric"
                  />
                </View>
              </View>

              {/* 주문 버튼 */}
              <TouchableOpacity
                style={[
                  styles.orderSubmitButton,
                  orderType === 'buy' ? styles.buyOrderButton : styles.sellOrderButton,
                  isOrdering && styles.orderButtonDisabled
                ]}
                onPress={handleWalletOrder}
                disabled={isOrdering}
              >
                <ThemedText style={styles.orderSubmitButtonText}>
                  {isOrdering 
                    ? (language === 'en' ? 'Processing...' : '주문 처리 중...') 
                    : (orderType === 'buy' 
                        ? (language === 'en' ? 'Place Buy Order' : '매수 주문하기') 
                        : (language === 'en' ? 'Place Sell Order' : '매도 주문하기')
                      )
                  }
                </ThemedText>
              </TouchableOpacity>
            </View>

            <ThemedText type="subtitle">{language === 'en' ? 'Order History' : '주문내역'}</ThemedText>
            
            {/* 주문 필터 탭 */}
            <View style={styles.orderFilterTabs}>
              {[
                { key: 'all', label: language === 'en' ? 'All' : '전체' },
                { key: 'buy', label: language === 'en' ? 'Buy' : '매수' },
                { key: 'sell', label: language === 'en' ? 'Sell' : '매도' },
              ].map(filter => (
                <TouchableOpacity 
                  key={filter.key} 
                  style={[styles.orderFilterTab, orderFilter === filter.key && styles.orderFilterTabActive]}
                  onPress={() => setOrderFilter(filter.key as 'all' | 'buy' | 'sell')}
                >
                  <ThemedText style={[styles.orderFilterText, orderFilter === filter.key && styles.orderFilterTextActive]}>
                    {filter.label}
                  </ThemedText>
                </TouchableOpacity>
              ))}
            </View>

            {/* 주문 테이블 */}
            <View style={styles.orderTable}>
              <View style={styles.orderHeader}>
                <ThemedText style={[styles.orderHeadText, {flex:1.2}]}>{language === 'en' ? 'Time' : '시간'}</ThemedText>
                <ThemedText style={[styles.orderHeadText, {flex:0.8}]}>{language === 'en' ? 'Type' : '유형'}</ThemedText>
                <ThemedText style={[styles.orderHeadText, {flex:1}]}>{language === 'en' ? 'Symbol' : '종목'}</ThemedText>
                <ThemedText style={[styles.orderHeadText, {flex:1}]}>{language === 'en' ? 'Price' : '가격'}</ThemedText>
                <ThemedText style={[styles.orderHeadText, {flex:1}]}>{language === 'en' ? 'Quantity' : '수량'}</ThemedText>
                <ThemedText style={[styles.orderHeadText, {flex:0.8}]}>{language === 'en' ? 'Status' : '상태'}</ThemedText>
                <ThemedText style={[styles.orderHeadText, {flex:0.8}]}>{language === 'en' ? 'Action' : '액션'}</ThemedText>
              </View>
              
              {(() => {
                // 모의 주문 데이터 (실제로는 AsyncStorage나 API에서 가져와야 함)
                const mockOrders = [
                  {
                    id: 'order_1',
                    timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(), // 30분 전
                    side: 'buy',
                    symbol: 'BTC/KRW',
                    price: 112000000,
                    quantity: 0.001,
                    status: 'FILLED',
                    filledQuantity: 0.001,
                    filledPrice: 112000000
                  },
                  {
                    id: 'order_2',
                    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(), // 2시간 전
                    side: 'sell',
                    symbol: 'ETH/KRW',
                    price: 4500000,
                    quantity: 0.1,
                    status: 'PENDING',
                    filledQuantity: 0,
                    filledPrice: 0
                  },
                  {
                    id: 'order_3',
                    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(), // 1일 전
                    side: 'buy',
                    symbol: 'YOY/KRW',
                    price: 150,
                    quantity: 1000,
                    status: 'CANCELLED',
                    filledQuantity: 0,
                    filledPrice: 0
                  }
                ];

                // 필터 적용
                const filteredOrders = orderFilter === 'all' 
                  ? mockOrders 
                  : mockOrders.filter(order => order.side === orderFilter);

                return filteredOrders.map(order => (
                  <View key={order.id} style={styles.orderRow}>
                    <ThemedText style={[styles.orderCell, {flex:1.2}]} numberOfLines={1}>
                      {new Date(order.timestamp).toLocaleDateString('ko-KR', { 
                        month: 'short', 
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </ThemedText>
                    <ThemedText style={[styles.orderCell, {flex:0.8, color: order.side === 'buy' ? '#02C076' : '#F23645'}]} numberOfLines={1}>
                      {order.side === 'buy' ? (language === 'en' ? 'Buy' : '매수') : (language === 'en' ? 'Sell' : '매도')}
                    </ThemedText>
                    <ThemedText style={[styles.orderCell, {flex:1}]} numberOfLines={1}>
                      {order.symbol}
                    </ThemedText>
                    <ThemedText style={[styles.orderCell, {flex:1}]} numberOfLines={1}>
                      {order.price.toLocaleString()}
                    </ThemedText>
                    <ThemedText style={[styles.orderCell, {flex:1}]} numberOfLines={1}>
                      {order.quantity.toFixed(4)}
                    </ThemedText>
                    <ThemedText style={[styles.orderCell, {flex:0.8, color: 
                      order.status === 'FILLED' ? '#02C076' : 
                      order.status === 'PENDING' ? '#FFD54F' : 
                      order.status === 'CANCELLED' ? '#F23645' : '#FFFFFF'
                    }]} numberOfLines={1}>
                      {order.status === 'FILLED' ? (language === 'en' ? 'Filled' : '체결') :
                       order.status === 'PENDING' ? (language === 'en' ? 'Pending' : '대기') :
                       order.status === 'CANCELLED' ? (language === 'en' ? 'Cancelled' : '취소') : order.status}
                    </ThemedText>
                    <View style={{flex:0.8, alignItems: 'center'}}>
                      {order.status === 'PENDING' ? (
                        <TouchableOpacity 
                          style={styles.cancelOrderBtn}
                          onPress={() => {
                            Alert.alert(
                              language === 'en' ? 'Cancel Order' : '주문 취소',
                              language === 'en' ? 'Are you sure you want to cancel this order?' : '이 주문을 취소하시겠습니까?',
                              [
                                { text: language === 'en' ? 'No' : '아니오', style: 'cancel' },
                                { 
                                  text: language === 'en' ? 'Yes' : '예', 
                                  style: 'destructive',
                                  onPress: () => {
                                    // 주문 취소 로직
                                    Alert.alert(language === 'en' ? 'Order Cancelled' : '주문이 취소되었습니다.');
                                  }
                                }
                              ]
                            );
                          }}
                        >
                          <ThemedText style={styles.cancelOrderBtnText}>
                            {language === 'en' ? 'Cancel' : '취소'}
                          </ThemedText>
                        </TouchableOpacity>
                      ) : (
                        <ThemedText style={[styles.orderCell, {color: '#666'}]}>-</ThemedText>
                      )}
                    </View>
                  </View>
                ));
              })()}
            </View>
          </View>
        )}
      </ScrollView>
      <HamburgerMenu visible={menuOpen} onClose={() => setMenuOpen(false)} avatarUri={avatarUri} />
      <ProfileSheet 
        visible={profileOpen} 
        onClose={() => setProfileOpen(false)}
        onSaved={async (newAvatarUri) => {
          setAvatarUri(newAvatarUri);
          setProfileOpen(false);
          
          // username도 다시 로드
          if (currentUser?.uid) {
            const info = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.info`);
            if (info) {
              try {
                const parsedInfo = JSON.parse(info);
                setUsername(parsedInfo.username || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
              } catch {
                setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
              }
            }
          }
        }}
      />
      
      {/* 거래 상세 모달 */}
      {selectedTransaction && (
        <TransactionDetailModal
          visible={transactionDetailVisible}
          tx={selectedTransaction}
          onClose={() => {
            setTransactionDetailVisible(false);
            setSelectedTransaction(null);
          }}
          onSaveMemo={updateTransactionMemo}
          memoDraft={memoDraft}
          setMemoDraft={setMemoDraft}
        />
      )}
      
      {/* 지갑 생성 모달 */}
      {selectedCoin && (
        <WalletCreateModal
          visible={walletModalVisible}
          onClose={() => setWalletModalVisible(false)}
          coinSymbol={selectedCoin.symbol}
          coinName={selectedCoin.name}
          coinNetwork={selectedCoin.network}
        />
      )}

      {/* QR 코드 팝업 모달 */}
      {qrCoin && (
        <Modal
          visible={qrModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setQrModalVisible(false)}
        >
          <View style={styles.qrModalOverlay}>
            <View style={styles.qrModalContent} ref={qrModalContentRef as any}>
              <View style={styles.qrModalHeader}>
                <ThemedText style={styles.qrModalTitle}>
                  {qrModalType === 'pngsave' 
                    ? `${qrCoin.symbol} Png Save`
                    : qrModalTab === 'send' 
                      ? `${qrCoin.symbol} ${t('walletSend', language)}`
                      : `${qrCoin.symbol} ${t('walletReceive', language)}`
                  }
                </ThemedText>
                <TouchableOpacity 
                  style={styles.qrModalCloseButton}
                  onPress={() => setQrModalVisible(false)}
                >
                  <ThemedText style={styles.qrModalCloseButtonText}>×</ThemedText>
                </TouchableOpacity>
              </View>
              
              <View style={styles.qrModalBody}>
                <View style={styles.qrCodeContainer}>
                  <View style={[styles.qrCodeBox, styles.qrFrame]}> 
                    <View style={styles.qrCode}>
                    {(() => {
                      // QR2: 데이터 URL(payload) + 중앙 로고 포함
                      const addr = qrCoin.address;
                      const amtForUrl = recvAmountType === 'amount'
                        ? convertAmountToQuantity(parseFloat(recvInput) || 0, qrCoin.symbol).toString()
                        : (recvInput || '');
                      const payload = buildPayUri(addr, qrCoin.symbol, amtForUrl);
                      if (QRCode) {
                        const Comp = QRCode as any;
                        return (
                          <Comp 
                            value={payload} 
                            size={280} 
                            backgroundColor="#FFFFFF" 
                            color="#000000"
                            quietZone={16}
                            ecl="H"
                            getRef={(c:any)=>{ (qrRef as any).current = c; }}
                          />
                        );
                      }
                      // 폴백: Google Charts API 사용
                      const url = `https://chart.googleapis.com/chart?cht=qr&chs=300x300&chld=L|0&chl=${encodeURIComponent(payload)}`;
                      return (
                        <View style={styles.qrCodeFallback}>
                          <Image source={{ uri: url }} style={styles.qrCodeImage} resizeMode="contain" />
                        </View>
                      );
                    })()}
                    {/* 중앙 로고 오버레이 (정중앙 픽셀 스냅) */}
                    <View pointerEvents="none" style={styles.qrCenterLogoAbsWrap}>
                      <View style={styles.qrCenterLogoAbs}><Image source={require('@/assets/images/side_logo.png')} style={styles.qrCenterLogoAbsImg} resizeMode="contain" /></View>
                    </View>
                    </View>
                  </View>
                </View>
                
                <ThemedText style={styles.qrAddressLabel}>
                  {qrModalType === 'wallet' 
                    ? `${currentUser?.displayName || currentUser?.email || '사용자'}님의 ${qrCoin.symbol} 지갑입니다.`
                    : `[${qrCoin.symbol}] / ${recvInput ? `${recvInput} ${qrCoin.symbol}` : '—'}`
                  }
                </ThemedText>
                
                {qrModalType !== 'pngsave' && (
                  <View style={styles.qrAddressContainer}>
                  {(() => {
                    const addr = qrCoin.address;
                    const amtForUrl = recvAmountType === 'amount'
                      ? convertAmountToQuantity(parseFloat(recvInput) || 0, qrCoin.symbol).toString()
                      : (recvInput || '');
                    const url = buildPayUri(addr, qrCoin.symbol, amtForUrl);
                    return (
                      <>
                        <ThemedText style={styles.qrAddressText} numberOfLines={1} ellipsizeMode="middle">
                          {url}
                        </ThemedText>
                        <TouchableOpacity 
                          style={styles.qrCopyButton}
                          onPress={async () => {
                            try {
                              await (navigator as any)?.clipboard?.writeText?.(url);
                              setQrModalCopySuccess(true);
                              setTimeout(() => setQrModalCopySuccess(false), 2000);
                            } catch (error) {
                              console.error('Copy failed:', error);
                            }
                          }}
                        >
                          {qrModalCopySuccess ? (
                            <Ionicons name="checkmark" size={16} color="#4CAF50" />
                          ) : (
                            <Ionicons name="copy-outline" size={16} color="#FFFFFF" />
                          )}
                        </TouchableOpacity>
                      </>
                    );
                  })()}
                  </View>
                )}
                
                {qrModalType === 'wallet' && (
                  <View style={styles.qrButtonContainer}>
                    {qrModalTab === 'send' ? (
                      <View style={styles.qrButtonRow}>
                        <TouchableOpacity 
                          style={[styles.qrCancelButton, { flex: 1 }]}
                          onPress={async () => {
                            try {
                              await deleteWallet(qrCoin.symbol);
                              setQrModalVisible(false);
                              Alert.alert(
                                language === 'en' ? 'Success' : '완료',
                                language === 'en' ? `${qrCoin.symbol} wallet has been reset` : `${qrCoin.symbol} 지갑이 해제되었습니다`
                              );
                            } catch (error) {
                              Alert.alert(
                                language === 'en' ? 'Error' : '오류',
                                language === 'en' ? 'Failed to reset wallet' : '지갑 해제에 실패했습니다'
                              );
                            }
                          }}
                        >
                          <ThemedText style={styles.qrCancelButtonText}>
                            {language === 'en' ? 'Reset' : '해제'}
                          </ThemedText>
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={[styles.qrSendButton, { flex: 2 }]}
                          onPress={() => {
                            setQrModalVisible(false);
                            setActiveTab('send');
                            setSendSelectedSymbol(qrCoin.symbol);
                          }}
                        >
                          <ThemedText style={styles.qrSendButtonText}>
                            {qrCoin.symbol} {t('walletSend', language)}
                          </ThemedText>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.qrButtonRow}>
                        <TouchableOpacity 
                          style={[styles.qrCancelButton, { flex: 1 }]}
                          onPress={async () => {
                            try {
                              await deleteWallet(qrCoin.symbol);
                              setQrModalVisible(false);
                              Alert.alert(
                                language === 'en' ? 'Success' : '완료',
                                language === 'en' ? `${qrCoin.symbol} wallet has been reset` : `${qrCoin.symbol} 지갑이 해제되었습니다`
                              );
                            } catch (error) {
                              Alert.alert(
                                language === 'en' ? 'Error' : '오류',
                                language === 'en' ? 'Failed to reset wallet' : '지갑 해제에 실패했습니다'
                              );
                            }
                          }}
                        >
                          <ThemedText style={styles.qrCancelButtonText}>
                            {language === 'en' ? 'Reset' : '해제'}
                          </ThemedText>
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={[styles.qrReceiveButton, { flex: 2 }]}
                          onPress={() => {
                            setQrModalVisible(false);
                            setActiveTab('receive');
                            setRecvSelectedSymbol(qrCoin.symbol);
                          }}
                        >
                          <ThemedText style={styles.qrReceiveButtonText}>
                            {qrCoin.symbol} {t('walletReceive', language)}
                          </ThemedText>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}
                {qrModalType === 'pngsave' && (
                  <View style={styles.qrSaveRow}>
                    <TouchableOpacity style={[styles.qrSaveButton, qrModalCopySuccess && { backgroundColor:'#4CAF50', borderColor:'#4CAF50' }]} onPress={async()=>{
                      // copy 버튼과 동일한 payload(수량/금액 변환 포함)
                      const addr = qrCoin.address;
                      const amtForUrl = recvAmountType === 'amount' 
                        ? convertAmountToQuantity(parseFloat(recvInput) || 0, qrCoin.symbol).toString()
                        : (recvInput || '');
                      const payload = buildPayUri(addr, qrCoin.symbol, amtForUrl);
                      const title = `[${qrCoin.symbol}] / ${recvInput || '0'} ${qrCoin.symbol}`;
                      // 네이티브는 뷰 캡처 우선, 웹은 기존 합성
                      let ok = false;
                      try {
                        if (captureRef && qrModalContentRef.current && Platform.OS !== 'web') {
                          const uri = await captureRef(qrModalContentRef.current, { format: 'png', quality: 1, result: 'tmpfile' });
                          const perm = await MediaLibrary.requestPermissionsAsync();
                          if (perm.status === 'granted') { await MediaLibrary.saveToLibraryAsync(uri); ok = true; }
                        } else {
                          ok = await handleSaveQrImage(payload, title);
                        }
                      } catch {}
                      if (ok) {
                        try {
                          setQrModalCopySuccess(true);
                          setTimeout(()=>setQrModalCopySuccess(false), 1200);
                        } catch {}
                      }
                    }}>
                      {qrModalCopySuccess ? (
                        <Ionicons name="checkmark" size={22} color="#000" />
                      ) : (
                        <ThemedText style={styles.qrSaveIcon}>↓</ThemedText>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
              </View>
              
              {/* 경고 섹션 제거 요청 */}
            </View>
          </View>
        </Modal>
      )}

      {/* 지갑 안내 모달 */}
      <Modal visible={introVisible} transparent animationType="fade" onRequestClose={handleIntroCancel}>
        <View style={styles.introOverlay}>
          <View style={styles.introModal}>
            <View style={styles.introHeader}>
              <ThemedText style={styles.introTitle}>YOY 지갑 생성 안내</ThemedText>
            </View>

            <View style={styles.introBody}>
              <View style={styles.introNotice}>
                <ThemedText style={styles.introNoticeTitle}>고유한 YOY 지갑 주소가 생성됩니다. 이 주소는 계속 사용할 수 있습니다.</ThemedText>
                <TouchableOpacity><ThemedText style={styles.introGuideLink}>지갑 생성 가이드</ThemedText></TouchableOpacity>
              </View>

              <View style={styles.introList}>
                <ThemedText style={styles.introItem}>• 생성된 지갑 주소는 계정 고유 주소로 영구적으로 사용 가능합니다.</ThemedText>
                <ThemedText style={styles.introItem}>• YOY에 해당 주소로 입금 가능합니다. 다른 코인 입금 시 손실이 발생할 수 있습니다.</ThemedText>
                <ThemedText style={styles.introItem}>• 지갑 주소는 안전하게 보관하고, 타인과 공유하지 마세요.</ThemedText>
                <ThemedText style={styles.introItem}>• 네트워크 수수료가 발생할 수 있으며, 입금 시 충분한 수수료를 포함해 주세요.</ThemedText>
              </View>

              <View style={styles.introFooterNote}>
                <ThemedText style={styles.introFooterText}>위 주의사항을 충분히 읽고 YOY 지갑 생성을 진행하겠습니다.</ThemedText>
              </View>

              <TouchableOpacity style={styles.introCheckRow} onPress={() => setIntroDontShow(v => !v)}>
                <View style={[styles.checkbox, introDontShow && styles.checkboxChecked]} />
                <ThemedText style={styles.introCheckText}>다시 안보기</ThemedText>
              </TouchableOpacity>
            </View>

            <View style={styles.introActions}>
              <TouchableOpacity style={styles.introCancel} onPress={handleIntroCancel}>
                <ThemedText style={styles.introCancelText}>취소</ThemedText>
              </TouchableOpacity>
              <TouchableOpacity style={styles.introConfirm} onPress={handleIntroConfirm}>
                <ThemedText style={styles.introConfirmText}>확인</ThemedText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <TransactionDetailModal 
        visible={!!txDetail} 
        tx={txDetail} 
        onClose={()=>setTxDetail(null)} 
        memoDraft={memoDraft} 
        setMemoDraft={setMemoDraft} 
        onSaveMemo={async(id, memo)=>{ await updateTransactionMemo(id, memo); setTxDetail(null); }}
      />
      <QuickActionsSettings visible={quickSettingsVisible} onClose={()=>setQuickSettingsVisible(false)} />

      {/* 코인 상세 모달 */}
            {selectedCoinForDetail && (
              <CoinDetailModal
                visible={coinDetailModalVisible}
                onClose={handleCloseModal}
                coin={{
                  symbol: selectedCoinForDetail.symbol,
                  name: selectedCoinForDetail.name || selectedCoinForDetail.symbol,
                  amount: selectedCoinForDetail.amount,
                  valueUSD: selectedCoinForDetail.currentValue || selectedCoinForDetail.valueUSD,
                  logo: selectedCoinForDetail.symbol,
                }}
                onNavigateToWallet={handleNavigateToWallet}
                onNavigateToMarket={handleNavigateToMarket}
              />
        )}

        {/* 주문 영수증 모달 */}
        {showOrderReceiptModal && orderResult && (
          <Modal
            visible={showOrderReceiptModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowOrderReceiptModal(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.receiptModal}>
                <View style={styles.receiptHeader}>
                  <ThemedText style={styles.receiptTitle}>
                    {language === 'en' ? 'Order Receipt' : '주문 영수증'}
                  </ThemedText>
                  <TouchableOpacity
                    style={styles.closeButton}
                    onPress={() => setShowOrderReceiptModal(false)}
                  >
                    <ThemedText style={styles.closeButtonText}>×</ThemedText>
                  </TouchableOpacity>
                </View>

                <View style={styles.receiptContent}>
                  <View style={styles.receiptRow}>
                    <ThemedText style={styles.receiptLabel}>{language === 'en' ? 'Order ID' : '주문번호'}</ThemedText>
                    <ThemedText style={styles.receiptValue}>{orderResult.id}</ThemedText>
                  </View>
                  
                  <View style={styles.receiptRow}>
                    <ThemedText style={styles.receiptLabel}>{language === 'en' ? 'Symbol' : '종목'}</ThemedText>
                    <ThemedText style={styles.receiptValue}>{orderResult.symbol}</ThemedText>
                  </View>
                  
                  <View style={styles.receiptRow}>
                    <ThemedText style={styles.receiptLabel}>{language === 'en' ? 'Type' : '유형'}</ThemedText>
                    <ThemedText style={[
                      styles.receiptValue,
                      orderResult.side === 'buy' ? styles.buyText : styles.sellText
                    ]}>
                      {orderResult.side === 'buy' 
                        ? (language === 'en' ? 'Buy' : '매수') 
                        : (language === 'en' ? 'Sell' : '매도')
                      }
                    </ThemedText>
                  </View>
                  
                  <View style={styles.receiptRow}>
                    <ThemedText style={styles.receiptLabel}>{language === 'en' ? 'Price' : '가격'}</ThemedText>
                    <ThemedText style={styles.receiptValue}>{orderResult.price?.toLocaleString()}</ThemedText>
                  </View>
                  
                  <View style={styles.receiptRow}>
                    <ThemedText style={styles.receiptLabel}>{language === 'en' ? 'Quantity' : '수량'}</ThemedText>
                    <ThemedText style={styles.receiptValue}>{orderResult.quantity}</ThemedText>
                  </View>
                  
                  <View style={styles.receiptRow}>
                    <ThemedText style={styles.receiptLabel}>{language === 'en' ? 'Status' : '상태'}</ThemedText>
                    <ThemedText style={[
                      styles.receiptValue,
                      orderResult.status === 'FILLED' ? styles.filledText : 
                      orderResult.status === 'PENDING' ? styles.pendingText : styles.cancelledText
                    ]}>
                      {orderResult.status === 'FILLED' ? (language === 'en' ? 'Filled' : '체결') :
                       orderResult.status === 'PENDING' ? (language === 'en' ? 'Pending' : '대기') :
                       (language === 'en' ? 'Cancelled' : '취소')}
                    </ThemedText>
                  </View>
                </View>

                <View style={styles.receiptActions}>
                  {orderResult.status === 'PENDING' && (
                    <TouchableOpacity
                      style={styles.cancelOrderButton}
                      onPress={() => {
                        alert(language === 'en' ? 'Order cancelled' : '주문이 취소되었습니다.');
                        setOrderResult((prev: any) => ({ ...prev, status: 'CANCELLED' }));
                      }}
                    >
                      <ThemedText style={styles.cancelOrderButtonText}>
                        {language === 'en' ? 'Cancel Order' : '주문 취소'}
                      </ThemedText>
                    </TouchableOpacity>
                  )}
                  
                  <TouchableOpacity
                    style={styles.confirmButton}
                    onPress={() => setShowOrderReceiptModal(false)}
                  >
                    <ThemedText style={styles.confirmButtonText}>
                      {language === 'en' ? 'Confirm' : '확인'}
                    </ThemedText>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        )}
      </ThemedView>
    );
  }

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  totalCard: {
    backgroundColor: '#0B0B0B',
    borderWidth: 1,
    borderColor: '#222',
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  assetCardBg: { borderRadius: 16, overflow: 'hidden', marginBottom: 12, marginTop: 2 },
  assetCardBorder: { borderWidth: 2, borderColor: '#FFD700', borderRadius: 16 },
  cardContent: { paddingTop: 2, paddingBottom: 24, paddingHorizontal: 20, alignItems:'center', justifyContent:'center', minHeight: 180 },
  decorGlow: { display:'none' },
  patternLayer: { display:'none' },
  cardCornerLogo: { position:'absolute', right: 10, bottom: 10, width: 56, height: 24, opacity: 0.9 },
  assetHeaderRow: { flexDirection:'row', justifyContent:'space-between', alignItems:'center' },
  assetDivider: { height: 0 },
  totalTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  totalTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  totalAmount: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: 0.2, marginVertical: 20 },
  totalBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalMetaLabel: { color: '#9AA0A6' },
  assetsChip: { backgroundColor: 'rgba(212,175,55,0.12)', borderWidth: 1, borderColor: '#D4AF37', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  assetsChipText: { color: '#FFD700', fontWeight: '700' },
  currencyChip: { backgroundColor: '#131313', borderWidth: 1, borderColor: '#2A2A2A', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  currencyChipText: { color: '#FFFFFF', fontWeight: '700' },
  totalLabel: { color:'#C3C3C3', fontWeight:'700', marginBottom: 6 },
  assetsCountText: { color:'#7DE1B2', fontWeight:'700', marginTop: 10 },
  quickHeaderRow: { marginTop: 6, marginBottom: 6 },
  quickHeader: { color:'#FFFFFF', fontWeight:'800', fontSize: 16 },
  quickGrid: { flexDirection:'row', flexWrap:'wrap', justifyContent:'space-between', marginBottom: 12 },
  quickTile: { width:'23.5%', aspectRatio: 1, backgroundColor:'#0F0F0F', borderWidth:1, borderColor:'#D4AF37', borderRadius:14, marginBottom: 12, padding:4, alignItems:'center', justifyContent:'center' },
  tileIcon: { width:38, height:38, alignItems:'center', justifyContent:'center', marginBottom: 2 },
  tileIconText: { color:'#FFFFFF', fontWeight:'800', fontSize:24 },
  tileText: { color:'#FFFFFF', fontWeight:'700', fontSize:12, marginTop: 0 },
  rewardTile: { backgroundColor:'#22062A', borderColor:'#6E2A8C' },
  rewardIcon: {},
  rewardCheck: { position:'absolute', right:8, top:6, color:'#FFD700', fontWeight:'800' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#0E0E0E',
    borderRadius: 10,
    padding: 4,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: '#1E1E1E',
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  tabText: { color: '#AAA', fontWeight: '600' },
  tabTextActive: { color: '#FFD700' },
  txTable: { marginTop: 8, borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 10, overflow: 'hidden' },
  txHeader: { flexDirection: 'row', backgroundColor: '#121212', paddingVertical: 8, paddingHorizontal: 12 },
  txHeadText: { color: '#AAAAAA', fontWeight: '700', fontSize: 12 },
  txRow: { flexDirection: 'row', backgroundColor: '#0E0E0E', paddingVertical: 8, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: '#1A1A1A' },
  txCell: { color: '#FFFFFF', fontSize: 12 },
  txMemoCell: { justifyContent: 'center', alignItems: 'flex-end' },
  memoEditRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  memoInput: { minWidth: 120, maxWidth: 180, backgroundColor: '#151515', borderWidth: 1, borderColor: '#333', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, color: '#FFF', fontSize: 12 },
  memoSaveBtn: { backgroundColor: '#FFD700', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  memoSaveText: { color: '#000', fontWeight: '800', fontSize: 12 },
  memoView: { paddingVertical: 2, paddingHorizontal: 6 },
  txDetailRow: { color:'#FFFFFF' },

  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1A1A',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  headerCol: { flex: 1, alignItems: 'center' },
  headerColRight: { flex: 1, alignItems: 'flex-end', paddingRight: 6 },
  headerColName: { flex: 1.2, alignItems: 'flex-start', paddingLeft: 6 },
  headerText: { color: '#999', fontSize: 12 },
  headerSubText: { color: '#777', fontSize: 10 },
  headerTextRight: { color: '#999', fontSize: 12, textAlign: 'right' },
  headerSubTextRight: { color: '#777', fontSize: 10, textAlign: 'right' },
  headerTwoLine: { paddingVertical: 0 },

  marketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#000000', // 보유한 자산 배경을 검정색으로
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
    paddingVertical: 4,
  },
  coinIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    overflow: 'hidden',
  },
  coinLogo: { width: 28, height: 28, borderRadius: 14 },
  coinSymbol: { color: '#FFF', fontWeight: '700', fontSize: 12 },
  coinPair: { color: '#AAA', fontSize: 11 },
  cellText: { color: '#FFF', fontSize: 12 },
  cellSubText: { color: '#AAA', fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  input: { borderWidth: 1, borderColor: '#444', borderRadius: 8, padding: 10, marginVertical: 8 },
  walletGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  walletCard: {
    width: '30%', // 3xN 그리드에서 더 많은 코인 표시
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 6, // 10에서 6으로 줄임
    paddingHorizontal: 8,
    marginBottom: 6, // 10에서 6으로 줄임
    alignItems: 'center',
  },
  walletCardActive: {
    backgroundColor: '#000000', // 보유한 코인은 블랙 배경
    borderColor: '#FFD700',
  },
  walletCardInactive: {
    backgroundColor: '#1A1A1A', // 보유하지 않은 코인은 회색 배경
    borderColor: '#2A2A2A',
  },
  walletIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4, // 6에서 4로 줄임
  },
  walletLogo: { width: 36, height: 36, borderRadius: 18 },
  walletLogoEmpty: { width: 36, height: 36, borderRadius: 18 },
  walletName: { color: '#FFFFFF', fontWeight: '700', fontSize: 11 },
  walletNetwork: { color: '#9AA0A6', fontSize: 10, marginBottom: 4 }, // 6에서 4로 줄임
  walletBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#133A2E',
  },
  walletBtnActive: {
    backgroundColor: '#FFD700', // 발행된 코인 버튼은 골드색
  },
  walletBtnText: { color: '#A6F0C6', fontSize: 10 },
  walletBtnTextActive: { color: '#000000', fontSize: 10 }, // 발행된 코인 버튼 텍스트는 검정색
  
  // 받기 영역 스타일
  receiveSection: {
    marginBottom: 24,
  },
  receiveCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1A1A1A',
    padding: 20,
  },
  receiveHeader: {
    marginBottom: 20,
  },
  receiveTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  receiveSubtitle: {
    color: '#9AA0A6',
    fontSize: 14,
  },
  receiveContent: {
    alignItems: 'center',
  },
  qrCodeContainer: { marginBottom: 24, alignItems: 'center', justifyContent: 'center' },
  qrCodeBox: { padding: 8 },
  qrFrame: { borderWidth: 4, borderColor: '#D4AF37', borderRadius: 20, backgroundColor: '#000' },
  qrCodePlaceholder: {
    width: 160,
    height: 160,
    backgroundColor: '#1A1A1A',
    borderRadius: 4,
    borderWidth: 4,
    borderColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCodeText: {
    color: '#666',
    fontSize: 14,
  },
  addressContainer: {
    width: '100%',
    marginBottom: 16,
  },
  addressLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  addressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  addressText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  copyButton: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginLeft: 8,
  },
  copyButtonText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '600',
  },
  warningBox: {
    backgroundColor: '#2A1F13',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3A2F13',
    padding: 12,
  },
  warningText: {
    color: '#FFB74D',
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  
  // 지갑 섹션 스타일
  walletSection: {
    marginTop: 8,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  coinCounter: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '500',
  },
  sectionSubtitle: {
    color: '#9AA0A6',
    fontSize: 12,
    marginBottom: 16,
    textAlign: 'center',
  },
  
  // 지갑 액션 버튼 스타일
  walletActions: {
    marginBottom: 16,
    gap: 8,
  },
  resetYOYWalletButton: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FFC107',
  },
  resetYOYWalletButtonText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  resetWalletsButton: {
    backgroundColor: '#FF6B6B',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FF5252',
  },
  resetWalletsButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },

  // QR 코드 팝업 모달 스타일
  qrModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  qrModalContent: {
    backgroundColor: '#0A0A0A',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  qrModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  qrModalTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  qrModalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#333',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrModalCloseButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  qrModalBody: {
    alignItems: 'center',
  },
  qrModalCodeContainer: {
    marginBottom: 20,
  },
  qrCode: {
    width: 200,
    height: 200,
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    borderWidth: 4,
    borderColor: '#FFD700',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative', // 중앙 로고 절대 위치 기준
  },
  qrCodeFallback: {
    width: 200,
    height: 200,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCodeImage: {
    width: 200,
    height: 200,
  },
  qrLogoOverlay: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFD700',
  },
  qrLogoOverlayQR1: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 4,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#FFFFFF',
  },
  qrLogoOverlayQR2: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#FFD700',
  },
  // QR 중앙 로고(팝업 렌더용): 검정 배경 위, 4px 골드 테두리
  qrCenterLogoAbsWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  qrCenterLogoAbs: {
    position: 'absolute',
    width: 56,
    height: 56,
    backgroundColor: '#000000',
    borderWidth: 4,
    borderColor: '#FFD700',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  qrCenterLogoAbsImg: {
    width: 32,
    height: 32
  },
  qrLogo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrLogoImage: {
    width: 24,
    height: 24,
  },
  logoImage: {
    width: 30,
    height: 30,
  },
  logoImageSmall: {
    width: 24,
    height: 24,
  },
  qrAddressLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  qrAddressContainer: {
    width: '100%',
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qrAddressText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: 'monospace',
    textAlign: 'center',
    flex: 1,
  },
  qrCopyButton: {
    padding: 8,
    borderRadius: 4,
    backgroundColor: '#333333',
    marginLeft: 8,
  },
  qrButtonContainer: {
    width: '100%',
    marginBottom: 20,
  },
  qrButtonRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  qrReceiveButton: {
    backgroundColor: '#FFD700',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    minWidth: 120,
  },
  qrReceiveButtonText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '600',
  },
  qrFloatingSave: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: -48,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFD700',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#E5C556',
  },
  qrFloatingSaveInline: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFD700',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#E5C556',
    zIndex: 5,
  },
  qrSaveRow: { width: '100%', alignItems: 'center', marginTop: 12, marginBottom: 12 },
  qrSaveButton: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFD700', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#E5C556' },
  qrSaveIcon: { fontSize: 28, fontWeight: '900', color: '#000' },
  qrCenterLogo: { position: 'absolute', width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  qrCenterLogoBorder: { backgroundColor: '#000', padding: 6, borderRadius: 14 },
  qrCenterLogoImg: { width: 32, height: 32 },
  qrSendButton: {
    backgroundColor: '#133A2E',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    minWidth: 120,
  },
  qrSendButtonText: {
    color: '#A6F0C6',
    fontSize: 14,
    fontWeight: '600',
  },
  qrCancelButton: {
    backgroundColor: '#2B2B2B',
    borderWidth: 1,
    borderColor: '#3A3A3A',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCancelButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  qrWarningSection: {
    backgroundColor: '#2A1F13',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3A2F13',
    padding: 12,
  },
  qrWarningTitle: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  qrWarningItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  qrWarningBullet: {
    color: '#FFB74D',
    fontSize: 12,
    marginRight: 8,
    marginTop: 2,
  },
  qrWarningText: {
    color: '#FFB74D',
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
  },

  // Intro modal styles
  introOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  introModal: { width: '100%', maxWidth: 420, backgroundColor: '#0A0A0A', borderRadius: 16, borderWidth: 2, borderColor: '#FF3B30', overflow: 'hidden' },
  introHeader: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#FF3B30' },
  introTitle: { color: '#FFD700', fontWeight: '800', fontSize: 16 },
  introBody: { padding: 16 },
  introNotice: { backgroundColor: '#14110A', borderWidth: 1, borderColor: '#3A2F13', borderRadius: 12, padding: 12, marginBottom: 12 },
  introNoticeTitle: { color: '#FFCE54', fontWeight: '700', lineHeight: 18, marginBottom: 6 },
  introGuideLink: { color: '#7DB3FF', textDecorationLine: 'underline' },
  introList: { marginVertical: 8 },
  introItem: { color: '#E9E9E9', fontSize: 13, lineHeight: 18, marginBottom: 6 },
  introFooterNote: { marginTop: 4, marginBottom: 8 },
  introFooterText: { color: '#9AA0A6', fontSize: 12 },
  introCheckRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: '#FFD700', marginRight: 8 },
  checkboxChecked: { backgroundColor: '#FFD700' },
  introCheckText: { color: '#FFFFFF' },
  introActions: { flexDirection: 'row', padding: 12, gap: 10 },
  introCancel: { flex: 1, backgroundColor: '#1E1E1E', paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#3A3A3A', alignItems: 'center' },
  introCancelText: { color: '#FFFFFF', fontWeight: '700' },
  introConfirm: { flex: 1, backgroundColor: '#FFD700', paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  introConfirmText: { color: '#000000', fontWeight: '800' },
  quickSettingRow: { flexDirection:'row', alignItems:'center', gap: 10, paddingVertical: 8 },

  // 거래 폼 스타일
  transactionForm: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1A1A1A',
    padding: 20,
    marginBottom: 20,
  },
  formTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 16,
  },
  formRow: {
    marginBottom: 16,
  },
  formLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  coinSelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  coinOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    backgroundColor: '#1A1A1A',
  },
  coinOptionSelected: {
    borderColor: '#FFD700',
    backgroundColor: '#FFD700',
  },
  coinOptionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  coinOptionTextSelected: {
    color: '#000000',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputLabel: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '600',
    minWidth: 60,
  },
  amountInput: {
    flex: 1,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  amountText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
  addressInput: {
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  addressTextSecondary: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  matchIndicator: {
    backgroundColor: '#133A2E',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4CAF50',
    padding: 12,
    alignItems: 'center',
  },
  matchText: {
    color: '#4CAF50',
    fontSize: 14,
    fontWeight: '600',
  },

  // 상단 송금/수취 박스
  sendBox: { backgroundColor: '#0A0A0A', borderColor: '#1A1A1A', borderWidth: 1, borderRadius: 12, padding: 16, marginBottom: 16 },
  sendTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 16, marginBottom: 8 },
  sendLabel: { color: '#9AA0A6', marginTop: 4 },
  selectWrap: { position: 'relative', zIndex: 20, overflow: 'visible' },
  selectField: { marginTop: 6, backgroundColor: '#0F0F0F', borderColor: '#D4AF37', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  selectIcon: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#1A1A1A', alignItems: 'center', justifyContent: 'center' },
  selectText: { color: '#FFFFFF', fontWeight: '700' },
  selectChevron: { width: 10, height: 10, borderRightWidth: 2, borderBottomWidth: 2, borderColor: '#D4AF37', transform: [{ rotate: '45deg' }] },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#2A2A2A' },
  chipActive: { backgroundColor: 'rgba(212,175,55,0.15)', borderColor: '#D4AF37' },
  chipText: { color: '#9AA0A6', fontWeight: '700' },
  chipTextActive: { color: '#FFD700' },
  pctRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6, marginTop: 8 },
  pctBtn: { backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#2A2A2A', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  pctBtnActive: { borderColor: '#FFD700', backgroundColor: 'rgba(212,175,55,0.15)' },
  pctText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  pctTextActive: { color: '#FFD700' },
  inputField: { backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, position: 'relative' },
  inputPlaceholder: { color: '#666' },
  numericInput: { color: '#FFFFFF', paddingVertical: 12, fontSize: 14 },
  numericInputAmount: { color: '#FFD700', paddingVertical: 12, fontSize: 18, fontWeight: '700' },
  suffix: { position: 'absolute', right: 20, top: 8, backgroundColor: '#2A2A2A', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  unitText: { color: '#FFFFFF', fontWeight: '700' },
  suffixText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  availableText: { color: '#FFD700', fontSize: 12, marginTop: 6, fontWeight: '700' },
  availableTextRight: { color: '#FFD700', fontSize: 12, marginTop: 6, fontWeight: '700', textAlign: 'right' },
  dropdown: { position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 6, backgroundColor: '#0F0F0F', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 10, zIndex: 30, elevation: 10, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  dropdownItem: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1C1C1C' },
  dropdownText: { color: '#FFFFFF', fontWeight: '700' },
  unitBadge: { minWidth: 38, height: 28, borderRadius: 6, backgroundColor: '#2A2A2A', alignItems: 'center', justifyContent: 'center' },
  unitBadgeText: { color: '#FFFFFF', fontWeight: '800' },
  toggleButton: { backgroundColor:'#2A2A2A', borderWidth:1, borderColor:'#3A3A3A', borderRadius:8, paddingHorizontal:12, paddingVertical:6 },
  toggleButtonActive: { backgroundColor:'#FFD700', borderColor:'#FFD700' },
  toggleButtonText: { color:'#999', fontSize:12, fontWeight:'600' },
  toggleButtonTextActive: { color:'#000', fontWeight:'700' },
  addrField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12 },
  addrPlaceholder: { color: '#666' },
  addrBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#1F2A20', borderWidth: 1, borderColor: '#294330' },
  addrIconBtn: { width: 36, height: 36, borderRadius: 8, alignItems:'center', justifyContent:'center', borderWidth:1 },
  addrIconText: { color:'#D5E7EC', fontSize:16, fontWeight:'700' },
  ctaRow: { flexDirection:'row', gap:12, marginTop:14, marginHorizontal:0, width:'100%' },
  ctaShare: { backgroundColor:'#FFD700', borderRadius:12, paddingVertical:12, alignItems:'center', shadowColor:'#000', shadowOpacity:0.3, shadowRadius:6, paddingHorizontal:4 },
  ctaShareText: { color:'#000', fontWeight:'900' },
  ctaCopy: { backgroundColor:'#1E2730', borderWidth:1, borderColor:'#314455', borderRadius:12, paddingVertical:12, alignItems:'center', paddingHorizontal:4 },
  ctaCopyText: { color:'#E3EEF5', fontWeight:'800' },
  primaryCta: { flex: 1, backgroundColor: '#FFD700', borderRadius: 10, alignItems: 'center', paddingVertical: 12 },
  primaryCtaText: { color: '#000000', fontWeight: '800' },
  primaryCtaError: { backgroundColor: '#FF3B30' },
  primaryCtaErrorText: { color: '#000000' },
  secondaryCta: { flex: 1, backgroundColor: '#2B2B2B', borderWidth: 1, borderColor: '#3A3A3A', borderRadius: 10, alignItems: 'center', paddingVertical: 12 },
  secondaryCtaText: { color: '#FFFFFF', fontWeight: '800' },
  scanFullBtn: { width: '100%', backgroundColor: '#2B2B2B', borderWidth: 1, borderColor: '#3A3A3A', borderRadius: 10, alignItems: 'center', paddingVertical: 14 },
  scanFullBtnText: { color: '#FFFFFF', fontWeight: '800' },

  // 주문 테이블 스타일
  orderFilterTabs: {
    flexDirection: 'row',
    marginBottom: 16,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    padding: 4,
  },
  orderFilterTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignItems: 'center',
  },
  orderFilterTabActive: {
    backgroundColor: '#FFD700',
  },
  orderFilterText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#CCCCCC',
  },
  orderFilterTextActive: {
    color: '#000000',
  },
  orderTable: {
    backgroundColor: '#0A0A0A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1A1A1A',
    overflow: 'hidden',
  },
  orderHeader: {
    flexDirection: 'row',
    backgroundColor: '#1A1A1A',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2A',
  },
  orderHeadText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#CCCCCC',
    textAlign: 'center',
  },
  orderRow: {
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
    alignItems: 'center',
  },
  orderCell: {
    fontSize: 12,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  cancelOrderBtn: {
    backgroundColor: '#F23645',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    alignItems: 'center',
  },
  cancelOrderBtnText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  // 주문 폼 스타일
  orderFormSection: {
    backgroundColor: '#1A1A1A',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#333',
  },
  orderTypeContainer: {
    flexDirection: 'row',
    backgroundColor: '#2A2A2A',
    borderRadius: 8,
    padding: 4,
    marginBottom: 16,
  },
  orderTypeButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 6,
  },
  orderTypeButtonActive: {
    backgroundColor: '#FFD700',
  },
  orderTypeText: {
    color: '#999',
    fontWeight: '600',
    fontSize: 14,
  },
  orderTypeTextActive: {
    color: '#000',
  },
  orderInputSection: {
    marginBottom: 16,
  },
  orderInputLabel: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  orderInputContainer: {
    backgroundColor: '#2A2A2A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#444',
  },
  orderInput: {
    color: '#FFF',
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  orderSubmitButton: {
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  buyOrderButton: {
    backgroundColor: '#00C851',
  },
  sellOrderButton: {
    backgroundColor: '#FF4444',
  },
  orderButtonDisabled: {
    opacity: 0.6,
  },
  orderSubmitButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // 주문 영수증 모달 스타일
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  receiptModal: {
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderColor: '#333',
  },
  receiptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  receiptTitle: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '700',
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '700',
  },
  receiptContent: {
    padding: 20,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2A',
  },
  receiptLabel: {
    color: '#999',
    fontSize: 14,
  },
  receiptValue: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
  buyText: {
    color: '#00C851',
  },
  sellText: {
    color: '#FF4444',
  },
  filledText: {
    color: '#00C851',
  },
  pendingText: {
    color: '#FFD700',
  },
  cancelledText: {
    color: '#FF6B6B',
  },
  receiptActions: {
    flexDirection: 'row',
    padding: 20,
    gap: 12,
  },
  cancelOrderButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FF6B6B',
    alignItems: 'center',
  },
  cancelOrderButtonText: {
    color: '#FF6B6B',
    fontSize: 14,
    fontWeight: '600',
  },
  confirmButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#FFD700',
    alignItems: 'center',
  },
  confirmButtonText: {
    color: '#000',
    fontSize: 14,
    fontWeight: '700',
  },
});


