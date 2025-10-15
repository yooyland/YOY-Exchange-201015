import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { Image, StyleSheet, View } from 'react-native';

import { HapticTab } from '@/components/haptic-tab';
// IconSymbol 제거: 탭 아이콘은 @expo/vector-icons 사용
import { useAuth } from '@/contexts/AuthContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const { isAuthenticated, isLoading } = useAuth();

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarStyle: {
          borderTopWidth: 2,
          borderTopColor: '#D4AF37',
          paddingBottom: 0,
          paddingTop: 5,
          height: 50,
          overflow: 'hidden',
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 9999,
          backgroundColor: '#0A0A0A',
        },
        tabBarLabelStyle: {
          display: 'none',
          height: 0,
        },
        tabBarItemStyle: {
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingBottom: 0,
          paddingTop: 0,
          marginBottom: 0,
        },
        tabBarActiveTintColor: '#D4AF37',
        tabBarInactiveTintColor: '#666666',
      }}>
      {/* Dashboard - Hidden from tab bar */}
      <Tabs.Screen 
        name="dashboard" 
        options={{ 
          title: '', 
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
        }} 
      />
      <Tabs.Screen
        name="exchange"
        options={{
          title: '',
          tabBarIcon: ({ color, focused }) => (
            <View style={{ width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderWidth: focused ? 0.5 : 0, borderColor: '#D4AF37', borderRadius: 5 }}>
              <MaterialIcons name="bar-chart" size={22.4} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="payments"
        options={{
          title: '',
          tabBarIcon: ({ color, focused }) => (
            <View style={{ width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderWidth: focused ? 0.5 : 0, borderColor: '#D4AF37', borderRadius: 5 }}>
              <Ionicons name="card" size={22.4} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="market"
        options={{
          title: '',
          tabBarIcon: ({ color, focused }) => (
            <View style={{ width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderWidth: focused ? 0.5 : 0, borderColor: '#D4AF37', borderRadius: 5 }}>
              <Ionicons name="trending-up" size={22.4} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: '',
          tabBarIcon: ({ color, focused }) => (
            <Image 
              source={focused 
                ? require('@/assets/images/YooY_simbol_1.png') 
                : require('@/assets/images/YooY_simbol_2.png')
              } 
              style={{ width: 34, height: 34 }} 
              resizeMode="contain" 
            />
          ),
        }}
      />
      <Tabs.Screen name="todo" options={{ title: '', tabBarIcon: ({ color, focused }) => (
        <View style={{ width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderWidth: focused ? 0.5 : 0, borderColor: '#D4AF37', borderRadius: 5 }}>
          <MaterialIcons name="checklist" size={22.4} color={color} />
        </View>
      ) }} />
      
      {/* chat */}
      <Tabs.Screen name="chat" options={{ title: '', tabBarIcon: ({ color, focused }) => (
        <View style={{ width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderWidth: focused ? 0.5 : 0, borderColor: '#D4AF37', borderRadius: 5 }}>
          <Ionicons name="chatbubble-ellipses" size={22.4} color={color} />
        </View>
      ) }} />
      
      {/* more */}
      <Tabs.Screen name="more" options={{ title: '', tabBarIcon: ({ color, focused }) => (
        <View style={{ width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderWidth: focused ? 0.5 : 0, borderColor: '#D4AF37', borderRadius: 5 }}>
          <Ionicons name="ellipsis-horizontal" size={22.4} color={color} />
        </View>
      ) }} />
      
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // Chat icon now uses the same style as other tabs
});
