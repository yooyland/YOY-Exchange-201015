import HamburgerMenu from '@/components/hamburger-menu';
import ProfileSheet from '@/components/profile-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import TopBar from '@/components/top-bar';
import { useAuth } from '@/contexts/AuthContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { UpbitTicker } from '@/lib/upbit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

// Uniswap 모듈 import
import { useUniswap } from '@/lib/hooks/useUniswap';

// 사용자 자산 import
import { mockBalances } from '@/data/balances';

// 전역 거래 스토어 import
import { useTransactionStore } from '@/src/stores/transaction.store';

export default function PaymentsScreen() {
  const { currentUser } = useAuth();
  const { language } = usePreferences();
  const [menuOpen, setMenuOpen] = useState(false);
  
  // 전역 거래 스토어 사용
  const { recordSwap, recordReward, recordStaking, recordManualAdjustment, getTransactions } = useTransactionStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [profileUpdated, setProfileUpdated] = useState(false);
  const [username, setUsername] = useState<string>('');
  const [loading, setLoading] = useState(false);
  
  // Load username and avatar on component mount
  useEffect(() => {
    (async () => {
      if (currentUser?.uid) {
        const info = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.info`);
        const photo = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.photoUri`);
        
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
        
        setAvatarUri(photo);
      }
    })();
  }, [currentUser?.uid, profileUpdated]);
  const [markets, setMarkets] = useState<{ KRW: UpbitTicker[]; USDT: UpbitTicker[]; BTC: UpbitTicker[]; ETH: any[] }>({ KRW: [], USDT: [], BTC: [], ETH: [] });
  const [tab, setTab] = useState<'KRW'|'USDT'|'BTC'|'ETH'>('KRW');
  const [topTab, setTopTab] = useState<'uniswap'|'payments'|'staking'>('payments');
  
  // Mock provider 생성 (실제로는 Web3 provider 사용)
  const mockProvider = {
    call: async (transaction: any) => {
      // Mock provider implementation
      return '0x0';
    }
  };

  // Uniswap 훅 사용
  const uniswap = useUniswap(mockProvider);
  
  // 스테이킹 관련 state
  const [stakingAmount, setStakingAmount] = useState('');
  const [stakingPeriod, setStakingPeriod] = useState(30); // 일 단위
  const [stakingReward, setStakingReward] = useState(0);
  const [activeStakings, setActiveStakings] = useState<any[]>([]);
  
  // 토큰 선택 관련 state
  const [showTokenSelector, setShowTokenSelector] = useState(false);
  const [selectingToken, setSelectingToken] = useState<'from' | 'to'>('from');
  
  // 사용자 잔액 관리 (실제 wallet 자산에서 가져오기)
  const [userBalances, setUserBalances] = useState<Record<string, number>>({});

  // 거래 내역을 기반으로 최종 잔액 계산
  const calculateFinalBalances = (initialBalances: Record<string, number>) => {
    const transactions = getTransactions();
    const finalBalances = { ...initialBalances };
    
    transactions.forEach(transaction => {
      if (transaction.type === 'swap') {
        // 스왑 거래: fromToken 차감, toToken 증가
        if (transaction.fromToken && transaction.fromAmount) {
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

  // wallet 자산을 userBalances로 변환 (영구 저장)
  useEffect(() => {
    const loadUserBalances = async () => {
      if (!currentUser?.email) return;
      
      const storageKey = `user_balances_${currentUser.email}`;
      
      try {
        // 저장된 잔액이 있는지 확인
        const savedBalances = await AsyncStorage.getItem(storageKey);
        
        if (savedBalances) {
          // 저장된 잔액이 있으면 불러오기
          const initialBalances = JSON.parse(savedBalances);
          // 거래 내역을 기반으로 최종 잔액 계산
          const finalBalances = calculateFinalBalances(initialBalances);
          console.log('Initial balances:', initialBalances);
          console.log('Final balances after transactions:', finalBalances);
          setUserBalances(finalBalances);
        } else {
          // 저장된 잔액이 없으면 초기값 설정
          const balances: Record<string, number> = {};
          
          // 관리자 3개 계정만 자산을 가지고, 나머지 사용자는 0
          const adminEmails = ['admin@yooyland.com', 'jch4389@gmail.com', 'landyooy@gmail.com'];
          const isAdmin = currentUser?.email && adminEmails.includes(currentUser.email);
          
          mockBalances.forEach(balance => {
            balances[balance.symbol] = isAdmin ? balance.amount : 0;
          });

          // Uniswap에서 지원하는 토큰들에 대한 기본값 설정 (wallet에 없는 경우)
          const uniswapTokens = ['YOY', 'WETH', 'USDT', 'USDC', 'WBTC', 'DAI', 'LINK', 'UNI', 'AAVE', 'CRV', 'SUSHI', 'COMP', 'MKR', 'SNX', 'YFI', 'BAL', 'LRC', 'ZRX', 'BAT', 'KNC'];
          
          uniswapTokens.forEach(token => {
            if (!balances[token]) {
              // wallet에 없는 토큰은 0으로 설정
              balances[token] = 0;
            }
          });

          setUserBalances(balances);
          // 초기 잔액 저장
          await AsyncStorage.setItem(storageKey, JSON.stringify(balances));
        }
      } catch (error) {
        console.error('Error loading user balances:', error);
      }
    };

    loadUserBalances();
  }, [currentUser?.email]); // currentUser 전체가 아닌 email만 의존성으로 설정

  // userBalances 변경 시 AsyncStorage에 저장
  useEffect(() => {
    const saveUserBalances = async () => {
      if (!currentUser?.email || Object.keys(userBalances).length === 0) return;
      
      const storageKey = `user_balances_${currentUser.email}`;
      try {
        await AsyncStorage.setItem(storageKey, JSON.stringify(userBalances));
      } catch (error) {
        console.error('Error saving user balances:', error);
      }
    };

    saveUserBalances();
  }, [userBalances, currentUser]);

  // 스왑 결과 상태
  const [swapResult, setSwapResult] = useState<{
    success: boolean;
    fromAmount: number;
    toAmount: number;
    fromToken: string;
    toToken: string;
    transactionHash: string;
    timestamp: string;
  } | null>(null);

  // 스테이킹 기간 변경 핸들러
  const handleStakingPeriodChange = (period: number) => {
    setStakingPeriod(period);
    if (stakingAmount) {
      const amount = parseFloat(stakingAmount);
      const reward = amount * (period / 365) * 0.1; // 10% 연간 수익률
      setStakingReward(reward);
    }
  };

  const startStaking = () => {
    if (!stakingAmount || parseFloat(stakingAmount) <= 0) {
      Alert.alert('알림', '올바른 수량을 입력해주세요.');
      return;
    }

    const amount = parseFloat(stakingAmount);
    
    // YOY 잔액 확인
    if (userBalances['YOY'] < amount) {
      Alert.alert('잔액 부족', `YOY 잔액이 부족합니다.\n보유: ${userBalances['YOY']} YOY\n요청: ${amount} YOY`);
      return;
    }

    // 전역 거래 스토어에 스테이킹 기록
    recordStaking({
      symbol: 'YOY',
      amount,
      description: `${stakingPeriod}일 스테이킹 출금`,
      duration: stakingPeriod
    });
    
    // YOY 잔액 차감
    const newBalances = {
      ...userBalances,
      YOY: (userBalances.YOY || 0) - amount
    };
    setUserBalances(newBalances);

    const newStaking = {
      id: Date.now().toString(),
      amount,
      period: stakingPeriod,
      startDate: new Date(),
      endDate: new Date(Date.now() + stakingPeriod * 24 * 60 * 60 * 1000),
      reward: stakingReward,
      status: 'active'
    };

    setActiveStakings(prev => [...prev, newStaking]);
    setStakingAmount('');
    setStakingReward(0);
    Alert.alert('성공', '스테이킹이 시작되었습니다.');
  };

  // 토큰 선택 관련 함수들
  const openTokenSelector = (type: 'from' | 'to') => {
    setSelectingToken(type);
    setShowTokenSelector(true);
  };

  const selectToken = (tokenSymbol: string) => {
    if (selectingToken === 'from') {
      uniswap.setFromToken(tokenSymbol);
    } else {
      uniswap.setToToken(tokenSymbol);
    }
    setShowTokenSelector(false);
  };

  // 스왑 실행 함수
  const executeSwap = async () => {
    if (!uniswap.isValidSwap) {
      Alert.alert('오류', '올바른 스왑 정보를 입력해주세요.');
      return;
    }

    const fromAmount = parseFloat(uniswap.swapState.amountIn);
    const fromToken = uniswap.swapState.fromToken;
    const toToken = uniswap.swapState.toToken;

    // 잔액 확인
    if (userBalances[fromToken] < fromAmount) {
      Alert.alert('잔액 부족', `${fromToken} 잔액이 부족합니다.`);
      return;
    }

    try {
      // 스왑 실행 (Mock)
      const mockResult = {
        success: true,
        transactionHash: `0x${Math.random().toString(16).substr(2, 64)}`
      };
      
      if (mockResult.success) {
        // 잔액 업데이트
        const newBalances = {
          ...userBalances,
          [fromToken]: (userBalances[fromToken] || 0) - fromAmount,
          [toToken]: (userBalances[toToken] || 0) + parseFloat(uniswap.swapState.amountOut)
        };
        setUserBalances(newBalances);
        
        // 즉시 AsyncStorage에 저장
        const storageKey = `user_balances_${currentUser?.email}`;
        try {
          await AsyncStorage.setItem(storageKey, JSON.stringify(newBalances));
          console.log('Swap balances saved to AsyncStorage:', newBalances);
        } catch (error) {
          console.error('Error saving swap balances:', error);
        }

        // 전역 거래 스토어에 스왑 기록 (2개 거래로 분리)
        const swapResult = recordSwap({
          fromToken,
          toToken,
          fromAmount: fromAmount,
          toAmount: parseFloat(uniswap.swapState.amountOut),
          transactionHash: mockResult.transactionHash,
          fee: 0.003 // 0.3% 수수료
        });
        
        console.log('Swap recorded:', swapResult);

        // 스왑 결과 저장
        setSwapResult({
          success: true,
          fromAmount,
          toAmount: parseFloat(uniswap.swapState.amountOut),
          fromToken,
          toToken,
          transactionHash: mockResult.transactionHash,
          timestamp: new Date().toLocaleString('ko-KR')
        });

        Alert.alert('성공', '스왑이 완료되었습니다!');
      } else {
        Alert.alert('실패', '스왑에 실패했습니다.');
      }
    } catch (error) {
      console.error('Swap error:', error);
      Alert.alert('오류', '스왑 중 오류가 발생했습니다.');
    }
  };

  // 사용 가능한 토큰 목록
  const availableTokens = [
    { symbol: 'YOY', name: 'YooY Land', decimals: 18 },
    { symbol: 'WETH', name: 'Wrapped Ethereum', decimals: 18 },
    { symbol: 'USDT', name: 'Tether USD', decimals: 6 },
    { symbol: 'USDC', name: 'USD Coin', decimals: 6 },
    { symbol: 'WBTC', name: 'Wrapped Bitcoin', decimals: 8 },
    { symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
    { symbol: 'LINK', name: 'Chainlink', decimals: 18 },
    { symbol: 'UNI', name: 'Uniswap', decimals: 18 },
    { symbol: 'AAVE', name: 'Aave', decimals: 18 },
    { symbol: 'CRV', name: 'Curve DAO Token', decimals: 18 },
    { symbol: 'SUSHI', name: 'SushiSwap', decimals: 18 },
    { symbol: 'COMP', name: 'Compound', decimals: 18 },
    { symbol: 'MKR', name: 'Maker', decimals: 18 },
    { symbol: 'SNX', name: 'Synthetix', decimals: 18 },
    { symbol: 'YFI', name: 'Yearn Finance', decimals: 18 },
    { symbol: 'BAL', name: 'Balancer', decimals: 18 },
    { symbol: 'LRC', name: 'Loopring', decimals: 18 },
    { symbol: 'ZRX', name: '0x Protocol', decimals: 18 },
    { symbol: 'BAT', name: 'Basic Attention Token', decimals: 18 },
    { symbol: 'KNC', name: 'Kyber Network', decimals: 18 }
  ];

  return (
    <ThemedView style={styles.container}>
      <TopBar 
        title={username} 
        onMenuPress={() => setMenuOpen(true)}
        onProfilePress={() => setProfileOpen(true)}
        profileUpdated={profileUpdated}
      />
      
      <ScrollView 
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => {}} />
        }
      >
        {/* 상단 3탭: Uniswap / 입출금 / 스테이킹 */}
        <View style={styles.topTabContainer}>
          <TouchableOpacity
            style={[styles.topTab, topTab === 'uniswap' && styles.topTabActive]}
            onPress={() => setTopTab('uniswap')}
          >
            <ThemedText style={[styles.topTabText, topTab === 'uniswap' && styles.topTabTextActive]}>
              {language === 'en' ? 'Uniswap' : 'Uniswap'}
            </ThemedText>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.topTab, topTab === 'payments' && styles.topTabActive]}
            onPress={() => setTopTab('payments')}
          >
            <ThemedText style={[styles.topTabText, topTab === 'payments' && styles.topTabTextActive]}>
              {language === 'en' ? 'Payments' : '입출금'}
            </ThemedText>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.topTab, topTab === 'staking' && styles.topTabActive]}
            onPress={() => setTopTab('staking')}
          >
            <ThemedText style={[styles.topTabText, topTab === 'staking' && styles.topTabTextActive]}>
              {language === 'en' ? 'Staking' : '스테이킹'}
            </ThemedText>
          </TouchableOpacity>
        </View>

        {/* Uniswap 탭 */}
        {topTab === 'uniswap' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionTitle}>
                {language === 'en' ? 'Token Swap' : '토큰 스왑'}
              </ThemedText>
              <ThemedText style={styles.sectionSubtitle}>
                {language === 'en' ? 'Swap tokens using Uniswap v3' : 'Uniswap v3를 사용하여 토큰을 교환하세요'}
              </ThemedText>
            </View>

            {/* 스왑 입력 영역 */}
            <View style={styles.swapContainer}>
              {/* From 토큰 */}
              <View style={styles.swapInputContainer}>
                <View style={styles.swapInputHeader}>
                  <ThemedText style={styles.swapInputLabel}>
                    {language === 'en' ? 'From' : 'From'}
                  </ThemedText>
                  <TouchableOpacity onPress={() => {
                    const maxAmount = userBalances[uniswap.swapState.fromToken] || 0;
                    uniswap.setAmountIn(maxAmount.toString());
                  }}>
                    <ThemedText style={styles.maxButton}>
                      {language === 'en' ? 'MAX' : '최대'}
                    </ThemedText>
                  </TouchableOpacity>
                </View>
                
                <View style={styles.swapInputRow}>
                  <View style={styles.amountInputContainer}>
                    <TextInput
                      style={styles.swapAmountInput}
                      placeholder="0.0"
                      placeholderTextColor="#666"
                      value={uniswap.formattedAmountIn}
                      onChangeText={uniswap.setAmountIn}
                      keyboardType="numeric"
                    />
                    <ThemedText style={styles.usdValue}>
                      ≈ ${(parseFloat(uniswap.formattedAmountIn || '0') * 0.035).toFixed(2)}
                    </ThemedText>
                  </View>
                  
                  <TouchableOpacity
                    style={styles.tokenButton}
                    onPress={() => openTokenSelector('from')}
                  >
                    <View style={styles.tokenButtonContent}>
                      <View style={styles.tokenIcon}>
                        <ThemedText style={styles.tokenIconText}>
                          {uniswap.swapState.fromToken.charAt(0)}
                        </ThemedText>
                      </View>
                      <ThemedText style={styles.tokenButtonText}>
                        {uniswap.swapState.fromToken}
                      </ThemedText>
                      <ThemedText style={styles.tokenArrow}>▼</ThemedText>
                    </View>
                  </TouchableOpacity>
                </View>
                
                <ThemedText style={styles.swapBalance}>
                  {language === 'en' ? 'Balance' : '잔액'}: {userBalances[uniswap.swapState.fromToken]?.toLocaleString() || 0} {uniswap.swapState.fromToken}
                </ThemedText>
              </View>

              {/* 스왑 화살표 */}
              <View style={styles.swapArrowContainer}>
                <TouchableOpacity
                  style={styles.swapArrow}
                  onPress={uniswap.swapTokens}
                >
                  <ThemedText style={styles.swapArrowText}>⇅</ThemedText>
                </TouchableOpacity>
              </View>

              {/* To 토큰 */}
              <View style={styles.swapInputContainer}>
                <View style={styles.swapInputHeader}>
                  <ThemedText style={styles.swapInputLabel}>
                    {language === 'en' ? 'To' : 'To'}
                  </ThemedText>
                  <ThemedText style={styles.swapRate}>
                    1 {uniswap.swapState.fromToken} = {uniswap.swapState.amountOut ? (parseFloat(uniswap.swapState.amountOut) / parseFloat(uniswap.swapState.amountIn || '1')).toFixed(6) : '0'} {uniswap.swapState.toToken}
                  </ThemedText>
                </View>
                
                <View style={styles.swapInputRow}>
                  <View style={styles.amountInputContainer}>
                    <TextInput
                      style={styles.swapAmountInput}
                      placeholder="0.0"
                      placeholderTextColor="#666"
                      value={uniswap.formattedAmountOut}
                      onChangeText={uniswap.setAmountOut}
                      keyboardType="numeric"
                    />
                    <ThemedText style={styles.usdValue}>
                      ≈ ${(parseFloat(uniswap.formattedAmountOut || '0') * 1).toFixed(2)}
                    </ThemedText>
                  </View>
                  
                  <TouchableOpacity
                    style={styles.tokenButton}
                    onPress={() => openTokenSelector('to')}
                  >
                    <View style={styles.tokenButtonContent}>
                      <View style={styles.tokenIcon}>
                        <ThemedText style={styles.tokenIconText}>
                          {uniswap.swapState.toToken.charAt(0)}
                        </ThemedText>
                      </View>
                      <ThemedText style={styles.tokenButtonText}>
                        {uniswap.swapState.toToken}
                      </ThemedText>
                      <ThemedText style={styles.tokenArrow}>▼</ThemedText>
                    </View>
                  </TouchableOpacity>
                </View>
                
                <ThemedText style={styles.swapBalance}>
                  {language === 'en' ? 'Balance' : '잔액'}: {userBalances[uniswap.swapState.toToken]?.toLocaleString() || 0} {uniswap.swapState.toToken}
                </ThemedText>
              </View>

              {/* 가스비 및 수수료 정보 */}
              <View style={styles.swapInfoContainer}>
                <View style={styles.swapInfoRow}>
                  <ThemedText style={styles.swapInfoLabel}>
                    {language === 'en' ? 'Network Fee' : '네트워크 수수료'}
                  </ThemedText>
                  <ThemedText style={styles.swapInfoValue}>
                    ~$12.50
                  </ThemedText>
                </View>
                <View style={styles.swapInfoRow}>
                  <ThemedText style={styles.swapInfoLabel}>
                    {language === 'en' ? 'Price Impact' : '가격 영향'}
                  </ThemedText>
                  <ThemedText style={styles.swapInfoValue}>
                    &lt;0.01%
                  </ThemedText>
                </View>
                <View style={styles.swapInfoRow}>
                  <ThemedText style={styles.swapInfoLabel}>
                    {language === 'en' ? 'Minimum Received' : '최소 수령량'}
                  </ThemedText>
                  <ThemedText style={styles.swapInfoValue}>
                    {uniswap.swapState.amountOut ? (parseFloat(uniswap.swapState.amountOut) * 0.995).toFixed(6) : '0'} {uniswap.swapState.toToken}
                  </ThemedText>
                </View>
              </View>

              {/* 스왑 버튼 */}
              <TouchableOpacity
                style={[styles.swapButton, !uniswap.isValidSwap && styles.swapButtonDisabled]}
                onPress={executeSwap}
                disabled={!uniswap.isValidSwap || uniswap.swapState.isSwapping}
              >
                <ThemedText style={styles.swapButtonText}>
                  {uniswap.swapState.isSwapping ? 'Swapping...' : 
                   !uniswap.isValidSwap ? 'Enter an amount' : 
                   `Swap ${uniswap.swapState.fromToken} for ${uniswap.swapState.toToken}`}
                </ThemedText>
              </TouchableOpacity>
            </View>

            {/* 스왑 결과 표시 */}
            {swapResult && (
              <View style={styles.swapResultCard}>
                <ThemedText style={styles.swapResultTitle}>
                  {swapResult.success ? '✅ 스왑 완료!' : '❌ 스왑 실패'}
                </ThemedText>
                <View style={styles.swapResultContent}>
                  <ThemedText style={styles.swapResultText}>
                    {swapResult.fromAmount} {swapResult.fromToken} → {swapResult.toAmount} {swapResult.toToken}
                  </ThemedText>
                  <ThemedText style={styles.swapResultHash}>
                    트랜잭션: {swapResult.transactionHash}
                  </ThemedText>
                  <ThemedText style={styles.swapResultTime}>
                    완료 시간: {swapResult.timestamp}
                  </ThemedText>
                </View>
                <TouchableOpacity 
                  style={styles.closeResultButton}
                  onPress={() => setSwapResult(null)}
                >
                  <ThemedText style={styles.closeResultButtonText}>닫기</ThemedText>
                </TouchableOpacity>
              </View>
            )}

            {/* 스왑 거래 기록만 표시 */}
            {(() => {
              const swapTransactions = getTransactions({ type: 'swap', limit: 10 });
              return swapTransactions.length > 0 && (
                <View style={styles.swapHistoryCard}>
                  <ThemedText style={styles.swapHistoryTitle}>🔄 스왑 거래 기록</ThemedText>
                  <ScrollView style={styles.swapHistoryList} showsVerticalScrollIndicator={false}>
                    {swapTransactions.map((transaction) => (
                      <View key={transaction.id} style={styles.swapHistoryItem}>
                        <View style={styles.swapHistoryHeader}>
                          <ThemedText style={styles.swapHistoryStatus}>
                            🔄 {transaction.description}
                          </ThemedText>
                          <ThemedText style={styles.swapHistoryTime}>
                            {transaction.timestamp}
                          </ThemedText>
                        </View>
                        
                        <ThemedText style={styles.swapHistoryText}>
                          {transaction.fromAmount} {transaction.fromToken} → {transaction.toAmount} {transaction.toToken}
                        </ThemedText>
                        <ThemedText style={styles.swapHistoryHash}>
                          {transaction.transactionHash}
                        </ThemedText>
                        {transaction.fee && (
                          <ThemedText style={styles.swapHistoryFee}>
                            수수료: {(transaction.fee * 100).toFixed(2)}%
                          </ThemedText>
                        )}
                      </View>
                    ))}
                  </ScrollView>
                </View>
              );
            })()}

            <View style={styles.swapInfoCard}>
              <ThemedText style={styles.swapInfoTitle}>Uniswap v3 Information</ThemedText>
              <ThemedText style={styles.swapInfoText}>
                • Uniswap v3를 통한 실시간 토큰 교환{'\n'}
                • YOY ↔ WETH 풀 (0.3% 수수료){'\n'}
                • 자동 라우팅으로 최적 경로 탐색{'\n'}
                • 슬리피지: 0.5% (기본값){'\n'}
                • 가스비 및 네트워크 수수료 발생{'\n'}
                • Ethereum Mainnet에서만 지원
              </ThemedText>
            </View>
          </View>
        )}

        {/* 입출금 탭 */}
        {topTab === 'payments' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionTitle}>
                {language === 'en' ? 'Deposit & Withdraw' : '입출금'}
              </ThemedText>
              <ThemedText style={styles.sectionSubtitle}>
                {language === 'en' ? 'Manage your crypto assets' : '암호화폐 자산을 관리하세요'}
              </ThemedText>
            </View>

            {/* 자산 목록 */}
            <View style={styles.assetsContainer}>
              <ThemedText style={styles.assetsTitle}>
                {language === 'en' ? 'Your Assets' : '보유 자산'}
              </ThemedText>
              
              <ScrollView style={styles.assetsList} showsVerticalScrollIndicator={false}>
                {Object.entries(userBalances).map(([symbol, amount]) => {
                  if (amount === 0) return null;
                  
                  return (
                    <View key={symbol} style={styles.assetItem}>
                      <View style={styles.assetInfo}>
                        <View style={styles.assetIcon}>
                          <ThemedText style={styles.assetIconText}>
                            {symbol.charAt(0)}
                          </ThemedText>
                        </View>
                        <View style={styles.assetDetails}>
                          <ThemedText style={styles.assetSymbol}>{symbol}</ThemedText>
                          <ThemedText style={styles.assetName}>
                            {availableTokens.find(t => t.symbol === symbol)?.name || symbol}
                          </ThemedText>
                        </View>
                      </View>
                      
                      <View style={styles.assetAmount}>
                        <ThemedText style={styles.assetBalance}>
                          {amount.toLocaleString()}
                        </ThemedText>
                        <ThemedText style={styles.assetValue}>
                          ≈ ${(amount * (symbol === 'YOY' ? 0.035 : 1)).toFixed(2)}
                        </ThemedText>
                      </View>
                      
                      <View style={styles.assetActions}>
                        <TouchableOpacity style={styles.actionButton}>
                          <ThemedText style={styles.actionButtonText}>
                            {language === 'en' ? 'Send' : '보내기'}
                          </ThemedText>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.actionButton, styles.actionButtonSecondary]}>
                          <ThemedText style={[styles.actionButtonText, styles.actionButtonTextSecondary]}>
                            {language === 'en' ? 'Receive' : '받기'}
                          </ThemedText>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            </View>

            {/* 빠른 액션 */}
            <View style={styles.quickActionsContainer}>
              <ThemedText style={styles.quickActionsTitle}>
                {language === 'en' ? 'Quick Actions' : '빠른 액션'}
              </ThemedText>
              
              <View style={styles.quickActionsGrid}>
                <TouchableOpacity style={styles.quickActionItem}>
                  <View style={styles.quickActionIcon}>
                    <ThemedText style={styles.quickActionIconText}>📤</ThemedText>
                  </View>
                  <ThemedText style={styles.quickActionLabel}>
                    {language === 'en' ? 'Send' : '보내기'}
                  </ThemedText>
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.quickActionItem}>
                  <View style={styles.quickActionIcon}>
                    <ThemedText style={styles.quickActionIconText}>📥</ThemedText>
                  </View>
                  <ThemedText style={styles.quickActionLabel}>
                    {language === 'en' ? 'Receive' : '받기'}
                  </ThemedText>
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.quickActionItem}>
                  <View style={styles.quickActionIcon}>
                    <ThemedText style={styles.quickActionIconText}>🔄</ThemedText>
                  </View>
                  <ThemedText style={styles.quickActionLabel}>
                    {language === 'en' ? 'Swap' : '스왑'}
                  </ThemedText>
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.quickActionItem}>
                  <View style={styles.quickActionIcon}>
                    <ThemedText style={styles.quickActionIconText}>📊</ThemedText>
                  </View>
                  <ThemedText style={styles.quickActionLabel}>
                    {language === 'en' ? 'Stake' : '스테이킹'}
                  </ThemedText>
                </TouchableOpacity>
              </View>
            </View>

            {/* 최근 거래 */}
            <View style={styles.recentTransactionsContainer}>
              <View style={styles.recentTransactionsHeader}>
                <ThemedText style={styles.recentTransactionsTitle}>
                  {language === 'en' ? 'Recent Transactions' : '최근 거래'}
                </ThemedText>
                <TouchableOpacity>
                  <ThemedText style={styles.viewAllButton}>
                    {language === 'en' ? 'View All' : '전체 보기'}
                  </ThemedText>
                </TouchableOpacity>
              </View>
              
              <ScrollView style={styles.recentTransactionsList} showsVerticalScrollIndicator={false}>
                {getTransactions({ limit: 5 }).map((transaction) => (
                  <View key={transaction.id} style={styles.transactionItem}>
                    <View style={styles.transactionIcon}>
                      <ThemedText style={styles.transactionIconText}>
                        {transaction.type === 'swap' ? '🔄' : 
                         transaction.type === 'reward' ? '🎁' : 
                         transaction.type === 'staking' ? '📊' : '💸'}
                      </ThemedText>
                    </View>
                    
                    <View style={styles.transactionDetails}>
                      <ThemedText style={styles.transactionDescription}>
                        {transaction.description}
                      </ThemedText>
                      <ThemedText style={styles.transactionTime}>
                        {transaction.timestamp}
                      </ThemedText>
                    </View>
                    
                    <View style={styles.transactionAmount}>
                      <ThemedText style={[
                        styles.transactionAmountText,
                        transaction.change && transaction.change > 0 ? styles.transactionAmountPositive : styles.transactionAmountNegative
                      ]}>
                        {transaction.change && transaction.change > 0 ? '+' : ''}
                        {transaction.amount} {transaction.symbol}
                      </ThemedText>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>

            {/* 네트워크 정보 */}
            <View style={styles.networkInfoContainer}>
              <ThemedText style={styles.networkInfoTitle}>
                {language === 'en' ? 'Network Information' : '네트워크 정보'}
              </ThemedText>
              
              <View style={styles.networkInfoCard}>
                <View style={styles.networkInfoRow}>
                  <ThemedText style={styles.networkInfoLabel}>
                    {language === 'en' ? 'Network' : '네트워크'}
                  </ThemedText>
                  <ThemedText style={styles.networkInfoValue}>
                    Ethereum Mainnet
                  </ThemedText>
                </View>
                <View style={styles.networkInfoRow}>
                  <ThemedText style={styles.networkInfoLabel}>
                    {language === 'en' ? 'Gas Price' : '가스 가격'}
                  </ThemedText>
                  <ThemedText style={styles.networkInfoValue}>
                    20 Gwei
                  </ThemedText>
                </View>
                <View style={styles.networkInfoRow}>
                  <ThemedText style={styles.networkInfoLabel}>
                    {language === 'en' ? 'Block Height' : '블록 높이'}
                  </ThemedText>
                  <ThemedText style={styles.networkInfoValue}>
                    18,234,567
                  </ThemedText>
                </View>
              </View>
            </View>
          </View>
        )}

        {/* 스테이킹 탭 */}
        {topTab === 'staking' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionTitle}>
                {language === 'en' ? 'Staking' : '스테이킹'}
              </ThemedText>
              <ThemedText style={styles.sectionSubtitle}>
                {language === 'en' ? 'Stake YOY tokens to earn rewards' : 'YOY 토큰을 스테이킹하여 보상을 받으세요'}
              </ThemedText>
            </View>

            {/* 스테이킹 입력 영역 */}
            <View style={styles.stakingContainer}>
              <View style={styles.stakingInputGroup}>
                <ThemedText style={styles.stakingLabel}>
                  {language === 'en' ? 'Amount to Stake' : '스테이킹 수량'}
                </ThemedText>
                <View style={styles.stakingInputRow}>
                  <TextInput
                    style={styles.stakingAmountInput}
                    placeholder="0"
                    placeholderTextColor="#666"
                    value={stakingAmount}
                    onChangeText={(text) => {
                      setStakingAmount(text);
                      if (text) {
                        const amount = parseFloat(text);
                        const reward = amount * (stakingPeriod / 365) * 0.1; // 10% 연간 수익률
                        setStakingReward(reward);
                      }
                    }}
                    keyboardType="numeric"
                  />
                  <ThemedText style={styles.stakingTokenLabel}>YOY</ThemedText>
                </View>
                <ThemedText style={styles.stakingBalance}>
                  {language === 'en' ? 'Available' : '사용 가능'}: {userBalances['YOY']?.toLocaleString() || 0} YOY
                </ThemedText>
              </View>

              <View style={styles.stakingInputGroup}>
                <ThemedText style={styles.stakingLabel}>
                  {language === 'en' ? 'Staking Period' : '스테이킹 기간'}
                </ThemedText>
                <View style={styles.stakingPeriodContainer}>
                  {[7, 30, 90, 180, 365].map((period) => (
                    <TouchableOpacity
                      key={period}
                      style={[
                        styles.stakingPeriodButton,
                        stakingPeriod === period && styles.stakingPeriodButtonActive
                      ]}
                      onPress={() => handleStakingPeriodChange(period)}
                    >
                      <ThemedText style={[
                        styles.stakingPeriodButtonText,
                        stakingPeriod === period && styles.stakingPeriodButtonTextActive
                      ]}>
                        {period}일
                      </ThemedText>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {stakingReward > 0 && (
                <View style={styles.stakingRewardContainer}>
                  <ThemedText style={styles.stakingRewardLabel}>
                    {language === 'en' ? 'Expected Reward' : '예상 보상'}
                  </ThemedText>
                  <ThemedText style={styles.stakingRewardAmount}>
                    {stakingReward.toFixed(6)} YOY
                  </ThemedText>
                </View>
              )}

              <TouchableOpacity style={styles.stakingButton} onPress={startStaking}>
                <ThemedText style={styles.stakingButtonText}>
                  {language === 'en' ? 'Start Staking' : '스테이킹 시작'}
                </ThemedText>
              </TouchableOpacity>
            </View>

            {/* 활성 스테이킹 목록 */}
            {activeStakings.length > 0 && (
              <View style={styles.activeStakingsContainer}>
                <ThemedText style={styles.activeStakingsTitle}>
                  {language === 'en' ? 'Active Stakings' : '활성 스테이킹'}
                </ThemedText>
                {activeStakings.map((staking) => (
                  <View key={staking.id} style={styles.stakingItem}>
                    <View style={styles.stakingItemHeader}>
                      <ThemedText style={styles.stakingItemAmount}>
                        {staking.amount.toLocaleString()} YOY
                      </ThemedText>
                      <ThemedText style={styles.stakingItemStatus}>
                        {staking.status === 'active' ? '활성' : '완료'}
                      </ThemedText>
                    </View>
                    <ThemedText style={styles.stakingItemPeriod}>
                      {staking.period}일 스테이킹
                    </ThemedText>
                    <ThemedText style={styles.stakingItemDate}>
                      시작: {staking.startDate.toLocaleDateString('ko-KR')}
                    </ThemedText>
                    <ThemedText style={styles.stakingItemDate}>
                      종료: {staking.endDate.toLocaleDateString('ko-KR')}
                    </ThemedText>
                    <ThemedText style={styles.stakingItemReward}>
                      예상 보상: {staking.reward.toFixed(6)} YOY
                    </ThemedText>
                  </View>
                ))}
              </View>
            )}

            {/* 스테이킹 정보 */}
            <View style={styles.stakingInfoCard}>
              <ThemedText style={styles.stakingInfoTitle}>스테이킹 정보</ThemedText>
              <ThemedText style={styles.stakingInfoText}>
                • 연간 수익률: 10%{'\n'}
                • 최소 스테이킹 기간: 7일{'\n'}
                • 최대 스테이킹 기간: 365일{'\n'}
                • 스테이킹 중에는 토큰을 사용할 수 없습니다{'\n'}
                • 보상은 스테이킹 종료 시 지급됩니다
              </ThemedText>
            </View>
          </View>
        )}

        {/* 토큰 선택 모달 */}
        {showTokenSelector && (
          <View style={styles.tokenSelectorModal}>
            <View style={styles.tokenSelectorContent}>
              <View style={styles.tokenSelectorHeader}>
                <ThemedText style={styles.tokenSelectorTitle}>
                  {language === 'en' ? 'Select Token' : '토큰 선택'}
                </ThemedText>
                <TouchableOpacity 
                  style={styles.tokenSelectorClose}
                  onPress={() => setShowTokenSelector(false)}
                >
                  <ThemedText style={styles.tokenSelectorCloseText}>✕</ThemedText>
                </TouchableOpacity>
              </View>
              
              <View style={styles.tokenSelectorInfo}>
                <ThemedText style={styles.tokenSelectorInfoText}>
                  {language === 'en' ? 'YOY must be included in Uniswap swap' : 'Uniswap 스왑에는 YOY 토큰이 포함되어야 합니다'}
                </ThemedText>
              </View>
              
              <ScrollView style={styles.tokenList} showsVerticalScrollIndicator={false}>
                {availableTokens.map((token) => (
                  <TouchableOpacity
                    key={token.symbol}
                    style={[
                      styles.tokenItem,
                      (selectingToken === 'from' ? uniswap.swapState.fromToken : uniswap.swapState.toToken) === token.symbol && styles.tokenItemSelected
                    ]}
                    onPress={() => selectToken(token.symbol)}
                  >
                    <View style={styles.tokenItemContent}>
                      <ThemedText style={styles.tokenSymbol}>{token.symbol}</ThemedText>
                      <ThemedText style={styles.tokenName}>{token.name}</ThemedText>
                    </View>
                    <ThemedText style={styles.tokenBalance}>
                      {userBalances[token.symbol]?.toLocaleString() || 0}
                    </ThemedText>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>
        )}

        <View style={{ height: 28 }} />
      </ScrollView>
      
      <HamburgerMenu visible={menuOpen} onClose={() => setMenuOpen(false)} avatarUri={avatarUri} />
      <ProfileSheet 
        visible={profileOpen} 
        onClose={() => setProfileOpen(false)} 
        onSaved={async (uri) => {
          setAvatarUri(uri);
          setProfileUpdated(prev => !prev); // 프로필 업데이트 상태 토글
          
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
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 0,
    paddingBottom: 66, // 16 + 50 (하단바 높이)
    paddingTop: 0,
  },
  scrollView: {
    flex: 1,
  },
  topTabContainer: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 12,
    padding: 4,
  },
  topTab: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  topTabActive: {
    backgroundColor: '#FFD700',
  },
  topTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  topTabTextActive: {
    color: '#000',
  },
  tabContent: {
    paddingHorizontal: 16,
  },
  sectionHeader: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#A8A8A8',
  },
  swapContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  swapInputContainer: {
    marginBottom: 16,
  },
  swapInputHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  swapInputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  maxButton: {
    fontSize: 12,
    color: '#FFD700',
    fontWeight: '600',
  },
  swapRate: {
    fontSize: 12,
    color: '#A8A8A8',
  },
  swapBalance: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 8,
  },
  amountInputContainer: {
    flex: 1,
    marginRight: 12,
  },
  usdValue: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 4,
  },
  tokenButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tokenIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFD700',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  tokenIconText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#000',
  },
  tokenArrow: {
    fontSize: 10,
    color: '#A8A8A8',
    marginLeft: 4,
  },
  swapInfoContainer: {
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  swapInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  swapInfoLabel: {
    fontSize: 14,
    color: '#A8A8A8',
  },
  swapInfoValue: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  swapInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
  },
  swapAmountInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginRight: 12,
  },
  tokenButton: {
    backgroundColor: '#3a3a3a',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minWidth: 80,
    alignItems: 'center',
  },
  tokenButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  swapArrowContainer: {
    alignItems: 'center',
    marginVertical: 8,
  },
  swapArrow: {
    backgroundColor: '#3a3a3a',
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swapArrowText: {
    fontSize: 20,
    color: '#FFFFFF',
  },
  swapButton: {
    backgroundColor: '#FFD700',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  swapButtonDisabled: {
    backgroundColor: '#3a3a3a',
  },
  swapButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
  },
  swapResultCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  swapResultTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  swapResultContent: {
    marginBottom: 16,
  },
  swapResultText: {
    fontSize: 16,
    color: '#FFFFFF',
    marginBottom: 8,
  },
  swapResultHash: {
    fontSize: 12,
    color: '#A8A8A8',
    marginBottom: 4,
  },
  swapResultTime: {
    fontSize: 12,
    color: '#A8A8A8',
  },
  closeResultButton: {
    backgroundColor: '#3a3a3a',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  closeResultButtonText: {
    fontSize: 14,
    color: '#FFFFFF',
  },
  swapHistoryCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  swapHistoryTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  swapHistoryList: {
    maxHeight: 200,
  },
  swapHistoryItem: {
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  swapHistoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  swapHistoryStatus: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  swapHistoryTime: {
    fontSize: 12,
    color: '#A8A8A8',
  },
  swapHistoryText: {
    fontSize: 14,
    color: '#FFFFFF',
    marginBottom: 4,
  },
  swapHistoryHash: {
    fontSize: 12,
    color: '#A8A8A8',
    marginBottom: 4,
  },
  swapHistoryFee: {
    fontSize: 12,
    color: '#FFD700',
  },
  swapInfoCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  swapInfoTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  swapInfoText: {
    fontSize: 14,
    color: '#A8A8A8',
    lineHeight: 20,
  },
  assetsContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  assetsTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  assetsList: {
    maxHeight: 300,
  },
  assetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  assetInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  assetIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFD700',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  assetIconText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
  },
  assetDetails: {
    flex: 1,
  },
  assetSymbol: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  assetName: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 2,
  },
  assetAmount: {
    alignItems: 'flex-end',
    marginRight: 16,
  },
  assetBalance: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  assetValue: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 2,
  },
  assetActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    backgroundColor: '#FFD700',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  actionButtonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#000',
  },
  actionButtonTextSecondary: {
    color: '#FFD700',
  },
  quickActionsContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  quickActionsTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  quickActionItem: {
    width: '22%',
    alignItems: 'center',
  },
  quickActionIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#2a2a2a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  quickActionIconText: {
    fontSize: 20,
  },
  quickActionLabel: {
    fontSize: 12,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  recentTransactionsContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  recentTransactionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  recentTransactionsTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  viewAllButton: {
    fontSize: 14,
    color: '#FFD700',
    fontWeight: '600',
  },
  recentTransactionsList: {
    maxHeight: 200,
  },
  transactionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  transactionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#3a3a3a',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  transactionIconText: {
    fontSize: 16,
  },
  transactionDetails: {
    flex: 1,
  },
  transactionDescription: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  transactionTime: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 2,
  },
  transactionAmount: {
    alignItems: 'flex-end',
  },
  transactionAmountText: {
    fontSize: 14,
    fontWeight: '600',
  },
  transactionAmountPositive: {
    color: '#4CD964',
  },
  transactionAmountNegative: {
    color: '#FF3B30',
  },
  networkInfoContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  networkInfoTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  networkInfoCard: {
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
  },
  networkInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  networkInfoLabel: {
    fontSize: 14,
    color: '#A8A8A8',
  },
  networkInfoValue: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  stakingContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  stakingInputGroup: {
    marginBottom: 20,
  },
  stakingLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  stakingInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
  },
  stakingAmountInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginRight: 12,
  },
  stakingTokenLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#A8A8A8',
  },
  stakingBalance: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 8,
  },
  stakingPeriodContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  stakingPeriodButton: {
    backgroundColor: '#2a2a2a',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  stakingPeriodButtonActive: {
    backgroundColor: '#FFD700',
  },
  stakingPeriodButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  stakingPeriodButtonTextActive: {
    color: '#000',
  },
  stakingRewardContainer: {
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  stakingRewardLabel: {
    fontSize: 14,
    color: '#A8A8A8',
    marginBottom: 4,
  },
  stakingRewardAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFD700',
  },
  stakingButton: {
    backgroundColor: '#FFD700',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  stakingButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
  },
  activeStakingsContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  activeStakingsTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  stakingItem: {
    backgroundColor: '#2a2a2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  stakingItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  stakingItemAmount: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  stakingItemStatus: {
    fontSize: 12,
    color: '#4CD964',
    backgroundColor: '#1a3a1a',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  stakingItemPeriod: {
    fontSize: 14,
    color: '#A8A8A8',
    marginBottom: 4,
  },
  stakingItemDate: {
    fontSize: 12,
    color: '#A8A8A8',
    marginBottom: 2,
  },
  stakingItemReward: {
    fontSize: 14,
    color: '#FFD700',
    marginTop: 8,
  },
  stakingInfoCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  stakingInfoTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  stakingInfoText: {
    fontSize: 14,
    color: '#A8A8A8',
    lineHeight: 20,
  },
  tokenSelectorModal: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  tokenSelectorContent: {
    backgroundColor: '#1a1a1a',
    borderRadius: 20,
    padding: 20,
    width: '90%',
    maxHeight: '80%',
  },
  tokenSelectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  tokenSelectorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tokenSelectorClose: {
    backgroundColor: '#3a3a3a',
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenSelectorCloseText: {
    fontSize: 18,
    color: '#FFFFFF',
  },
  tokenSelectorInfo: {
    backgroundColor: '#2a2a2a',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  tokenSelectorInfoText: {
    fontSize: 12,
    color: '#A8A8A8',
    textAlign: 'center',
  },
  tokenList: {
    maxHeight: 300,
  },
  tokenItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 4,
  },
  tokenItemSelected: {
    backgroundColor: '#3a3a3a',
  },
  tokenItemContent: {
    flex: 1,
  },
  tokenSymbol: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  tokenName: {
    fontSize: 12,
    color: '#A8A8A8',
    marginTop: 2,
  },
  tokenBalance: {
    fontSize: 14,
    color: '#A8A8A8',
  },
});