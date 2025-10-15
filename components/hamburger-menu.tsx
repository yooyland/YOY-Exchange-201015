import { ThemedText } from '@/components/themed-text';
import { getAdminRoleByEmail, isAdmin } from '@/constants/admins';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useMarket } from '@/contexts/MarketContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { formatCurrency, getExchangeRates } from '@/lib/currency';
import { getMockBalancesForUser } from '@/lib/userBalances';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
    Alert,
    Animated,
    Dimensions,
    Image,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View
} from 'react-native';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');
const BOTTOM_BAR_HEIGHT = 50; // matches tab bar height

interface HamburgerMenuProps {
  visible: boolean;
  onClose: () => void;
  avatarUri?: string | null;
}

export default function HamburgerMenu({ visible, onClose, avatarUri }: HamburgerMenuProps) {
  const { currentUser, signOut } = useAuth();
  const { yoyPriceKRW, yoyPriceUSD } = useMarket();
  const { language, currency, setLanguage, setCurrency } = usePreferences();
  const [rates, setRates] = useState<any>(null);
  const [slideAnim] = useState(new Animated.Value(screenWidth));
  const [selectedTab, setSelectedTab] = useState('APP');
  const [signingOut, setSigningOut] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // 총자산 계산: 대시보드와 동일한 방식으로 계산
  const total = (() => {
    const yoyUSD = yoyPriceUSD ?? 0;
    const userBalances = getMockBalancesForUser(currentUser?.email);
    const cryptoOnlyBalances = userBalances.filter(b => !['KRW', 'USD', 'JPY', 'CNY', 'EUR'].includes(b.symbol));
    const valued = cryptoOnlyBalances.map(b => b.symbol === 'YOY' && yoyUSD ? ({ ...b, valueUSD: b.amount * yoyUSD }) : b);
    return valued.reduce((s, b) => s + b.valueUSD, 0);
  })();
  const isUserAdmin = currentUser?.email ? isAdmin(currentUser.email) : false;
  const adminRole = currentUser?.email ? getAdminRoleByEmail(currentUser.email) : null;

  const tabs = [
    { id: 'APP', label: 'App' },
    { id: 'DEX', label: 'Dex' },
    { id: 'CHAT', label: 'Chat' },
    { id: 'TODO', label: 'To-Do' },
    { id: 'SHOP', label: 'Shop' }
  ];

  useEffect(() => {
    (async () => {
      const exchangeRates = await getExchangeRates();
      setRates(exchangeRates);
    })();
  }, [currency]);

  useEffect(() => {
    if (visible) {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: screenWidth,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [visible]);

  const handleSignOut = () => {
    if (signingOut || confirming) return;
    setConfirming(true);
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => setConfirming(false) },
        { 
          text: 'Log Out', 
          style: 'destructive',
          onPress: async () => {
            try {
              setSigningOut(true);
              await signOut();
              onClose();
              try { router.replace('/(auth)/login'); } catch {}
            } catch (error) {
              console.error('Sign out error:', error);
              Alert.alert('Error', 'Failed to sign out. Please try again.');
            } finally {
              setSigningOut(false);
              setConfirming(false);
            }
          }
        }
      ]
    );
  };

  type MenuItem = { title: string; icon: string; onPress: () => void; adminOnly?: boolean };
  type MenuSection = { title: string; items: MenuItem[] };

  const getMenuSections = (tab: string): MenuSection[] => {
    const filterAdmin = (items: MenuItem[]) => items.filter(i => !i.adminOnly || isUserAdmin);

    if (tab === 'APP') {
      return [
        { title: 'Account', items: [
          { title: 'Profile', icon: '👤', onPress: () => { onClose(); } },
          { title: 'Security', icon: '🔒', onPress: () => { onClose(); try { router.push('/(tabs)/security' as any); } catch {} } },
          { title: 'Notifications', icon: '🔔', onPress: () => { onClose(); try { router.push('/(tabs)/notifications' as any); } catch {} } },
        ]},
        { title: 'Preferences', items: [
          { title: 'Language', icon: '🌐', onPress: () => { setIsDirty(true); onClose(); try { router.push('/(tabs)/language' as any); } catch {} } },
          { title: 'Currency', icon: '💰', onPress: () => { setIsDirty(true); onClose(); try { router.push('/(tabs)/currency' as any); } catch {} } },
          { title: 'Theme', icon: '🎨', onPress: () => { setIsDirty(true); onClose(); try { router.push('/(tabs)/theme' as any); } catch {} } },
        ]},
      ];
    }

    if (tab === 'DEX') {
      return [
        { title: 'Trading', items: [
          { title: 'Exchange', icon: '📈', onPress: () => { onClose(); router.push('/(tabs)/exchange'); } },
          { title: 'Wallet', icon: '💼', onPress: () => { onClose(); router.push('/(tabs)/wallet'); } },
        ]},
        { title: 'Management', items: filterAdmin([
          { title: 'Notices (Manage)', icon: '📰', onPress: () => { onClose(); router.push('/exchange/notices'); }, adminOnly: true },
          { title: 'Favorites Backup', icon: '💾', onPress: () => { onClose(); try { router.push('/(tabs)/backup' as any); } catch {} }, adminOnly: true },
          { title: 'System', icon: '⚙️', onPress: () => { onClose(); router.push('/(admin)/system'); }, adminOnly: true },
        ])},
      ];
    }

    if (tab === 'CHAT') {
      return [
        { title: 'Chat', items: [
          { title: 'Open Chat', icon: '💬', onPress: () => { onClose(); router.push('/(tabs)/chat'); } },
        ]},
        { title: 'Settings', items: [
          { title: 'Presence/Typing', icon: '👀', onPress: () => { onClose(); try { router.push('/(tabs)/chat-settings' as any); } catch {} } },
        ]},
      ];
    }

    if (tab === 'TODO') {
      return [
        { title: 'Tasks', items: [
          { title: 'To-Do', icon: '✅', onPress: () => { onClose(); router.push('/(tabs)/todo'); } },
        ]},
        { title: 'Settings', items: [
          { title: 'Preferences', icon: '⚙️', onPress: () => { onClose(); try { router.push('/(tabs)/todo-settings' as any); } catch {} } },
        ]},
      ];
    }

    if (tab === 'SHOP') {
      return [
        { title: 'Shop', items: [
          { title: 'Coming Soon', icon: '🛍️', onPress: () => { onClose(); } },
        ]},
      ];
    }

    return [];
  };

  // Compute menu sections for current tab
  const sectionsForRender: MenuSection[] = (() => {
    const base = getMenuSections(selectedTab);
    if (!isUserAdmin) return base;
    return [
      ...base,
      {
        title: 'Admin',
        items: [
          { title: 'Dashboard', icon: '📊', onPress: () => { onClose(); try { router.push('/(admin)/dashboard' as any); } catch {} } },
          { title: 'Users', icon: '👥', onPress: () => { onClose(); try { router.push('/(admin)/users' as any); } catch {} } },
          { title: 'Transactions', icon: '💸', onPress: () => { onClose(); try { router.push('/(admin)/transactions' as any); } catch {} } },
          { title: 'Reports', icon: '📈', onPress: () => { onClose(); try { router.push('/(admin)/reports' as any); } catch {} } },
          ...(adminRole === 'super_admin' ? [
            { title: 'System', icon: '⚙️', onPress: () => { onClose(); try { router.push('/(admin)/system' as any); } catch {} } }
          ] : []),
        ]
      }
    ];
  })();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <BlurView style={styles.backdrop} intensity={20} tint="dark">
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </BlurView>
        <Animated.View 
          style={[
            styles.menu, 
            { transform: [{ translateX: slideAnim }] }
          ]}
        >
          <ScrollView style={styles.scrollView} showsVerticalScrollIndicator>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.userInfo}>
                 <View style={styles.avatar}>
                   {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
                   ) : (
                     <ThemedText style={styles.avatarText}>
                       {currentUser?.email?.charAt(0).toUpperCase() || 'A'}
                     </ThemedText>
                   )}
                 </View>
                 <View style={styles.userDetails}>
                   <ThemedText type="defaultSemiBold">{currentUser?.email ?? ''}</ThemedText>
                  <ThemedText style={styles.balance}>
                    {formatCurrency(total, currency, rates)}
                  </ThemedText>
                  {/* YOY 텍스트 노출 제거: 가격은 총자산 계산에만 사용 */}
                   {isUserAdmin && (
                     <ThemedText style={styles.adminBadge}>
                       {adminRole?.replace('_', ' ').toUpperCase()}
                     </ThemedText>
                   )}
                 </View>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                <ThemedText style={styles.closeIcon}>✕</ThemedText>
              </TouchableOpacity>
            </View>

            {/* Log Out button removed as per requirement */}

            {/* Tab Navigation */}
            <View style={styles.tabContainer}>
              {tabs.map((tab) => (
                <TouchableOpacity
                  key={tab.id}
                  style={[
                    styles.tab,
                    selectedTab === tab.id && styles.activeTab
                  ]}
                  onPress={() => setSelectedTab(tab.id)}
                >
                  <ThemedText style={[
                    styles.tabText,
                    selectedTab === tab.id && styles.activeTabText
                  ]}>
                    {tab.label}
                  </ThemedText>
                </TouchableOpacity>
              ))}
            </View>

            {/* Menu Sections (tab specific; admin-only 항목 포함) */}
            {sectionsForRender.map((section, sectionIndex) => (
              <View key={sectionIndex} style={styles.section}>
                <ThemedText style={styles.sectionTitle}>{section.title}</ThemedText>
                {section.items.map((item, itemIndex) => (
                  <View key={itemIndex}>
                    <TouchableOpacity
                      style={styles.menuItem}
                      onPress={item.onPress}
                    >
                      <ThemedText style={styles.menuIcon}>{item.icon}</ThemedText>
                      <ThemedText style={styles.menuText}>{item.title}</ThemedText>
                      <ThemedText style={styles.arrow}>›</ThemedText>
                    </TouchableOpacity>
                    {itemIndex < section.items.length - 1 && (
                      <View style={styles.separator} />
                    )}
                  </View>
                ))}
              </View>
            ))}

            {/* Save button (when settings changed) */}
            <View style={styles.saveSection}>
              <TouchableOpacity 
                style={[styles.saveButton, !isDirty && { opacity: 0.5 }]}
                disabled={!isDirty}
                onPress={() => {
                  // 향후 설정 페이지에서 변경사항이 컨텍스트에 반영되므로 여기서는 알림만
                  setIsDirty(false);
                  Alert.alert('Saved', 'Preferences have been saved.');
                }}
              >
                <ThemedText style={styles.saveText}>Save</ThemedText>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    paddingBottom: BOTTOM_BAR_HEIGHT,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  menu: {
    width: screenWidth * 0.85,
    height: screenHeight - BOTTOM_BAR_HEIGHT,
    backgroundColor: Colors.dark.background,
    borderRightWidth: 1,
    borderRightColor: '#FFD700',
  },
  scrollView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#FFD700',
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFD700',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarImage: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  avatarText: {
    color: Colors.dark.background,
    fontSize: 20,
    fontWeight: 'bold',
  },
  userDetails: {
    flex: 1,
  },
  balance: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFD700',
    marginTop: 2,
  },
  adminBadge: {
    fontSize: 12,
    color: '#FFD700',
    fontWeight: 'bold',
    marginTop: 2,
  },
  yoyPrice: {
    fontSize: 12,
    color: '#FFD700',
    fontWeight: '700',
    marginTop: 2,
  },
  closeButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: {
    fontSize: 18,
    color: Colors.dark.text,
  },
  // removed menu icon styles
  section: {
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFD700',
    marginBottom: 8,
    marginHorizontal: 20,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingLeft: 40,
    paddingRight: 20,
    marginLeft: 0,
    marginRight: 0,
  },
  menuIcon: {
    fontSize: 20,
    marginRight: 15,
    width: 25,
  },
  menuText: {
    flex: 1,
    fontSize: 16,
  },
  arrow: {
    fontSize: 18,
    color: Colors.dark.icon,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.dark.icon,
    marginLeft: 40,
    marginRight: 20,
  },
  tabContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.dark.icon,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    backgroundColor: '#1A1A1A',
    marginHorizontal: 2,
    borderRadius: 4,
  },
  activeTab: {
    backgroundColor: '#FFD700',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  activeTabText: {
    color: '#000000',
    fontWeight: 'bold',
  },
  signOutSection: {
    marginTop: 16,
    paddingHorizontal: 20,
  },
  signOutButton: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D4AF37',
    backgroundColor: '#2A2A2A',
  },
  signOutText: {
    color: '#FFD700',
    fontWeight: 'bold',
  },
  saveSection: {
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  saveButton: {
    paddingVertical: 14,
    backgroundColor: '#D4AF37',
    borderRadius: 10,
    alignItems: 'center',
  },
  saveText: {
    color: '#0C0C0C',
    fontWeight: 'bold',
  },
});
