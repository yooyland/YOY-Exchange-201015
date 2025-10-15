import { AuthProvider } from '@/contexts/AuthContext';
import { MarketProvider } from '@/contexts/MarketContext';
import { QuickActionsProvider } from '@/contexts/QuickActionsContext';
import { TransactionProvider } from '@/contexts/TransactionContext';
import { WalletProvider } from '@/contexts/WalletContext';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import 'react-native-reanimated';
import '../app/global.css';

import { LoadingOverlay } from '@/components/loading-overlay';
import { REMOTE_EXPLORERS_URL } from '@/config/app';
import { loadExplorersFromRemote } from '@/config/explorers';
import { PreferencesProvider } from '@/contexts/PreferencesContext';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useFonts } from 'expo-font';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [fontsLoaded] = useFonts({});
  const isReady = fontsLoaded;
  useEffect(() => { void loadExplorersFromRemote(REMOTE_EXPLORERS_URL); }, []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <PreferencesProvider>
        <AuthProvider>
          <MarketProvider>
            <TransactionProvider>
              <WalletProvider>
                <QuickActionsProvider>
                  <LoadingOverlay visible={!isReady} message="Preparing a golden experience..." />
                  <Stack>
                    <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
                  </Stack>
                  <StatusBar style="auto" />
                </QuickActionsProvider>
              </WalletProvider>
            </TransactionProvider>
          </MarketProvider>
        </AuthProvider>
      </PreferencesProvider>
    </ThemeProvider>
  );
}
