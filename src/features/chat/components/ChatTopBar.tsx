import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useChatProfileStore } from '@/src/features/chat/store/chat-profile.store';
import { router } from 'expo-router';
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface ChatTopBarProps {
  showBack?: boolean;
}

export function ChatTopBar({ showBack = false }: ChatTopBarProps) {
  const { currentProfile } = useChatProfileStore();

  return (
    <ThemedView style={styles.header}>
      <View style={styles.leftGroup}>
        {showBack ? (
          <TouchableOpacity onPress={() => router.back()}>
            <ThemedText style={styles.backButton}>←</ThemedText>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity 
          style={styles.profileButton}
          onPress={() => router.push('/chat/profile-settings')}
        >
          <View style={styles.profileImage}>
            {currentProfile?.avatar ? (
              <Image source={{ uri: currentProfile.avatar }} style={styles.profileImageInner} resizeMode="cover" />
            ) : (
              <Text style={styles.profileEmoji}>👤</Text>
            )}
          </View>
        </TouchableOpacity>

        <View style={styles.profileMeta}>
          <ThemedText style={styles.profileName}>{currentProfile?.displayName || '사용자'}</ThemedText>
          <ThemedText style={styles.profileStatus}>
            {currentProfile?.customStatus ||
              (currentProfile?.status === 'online' && '온라인') ||
              (currentProfile?.status === 'idle' && '자리비움') ||
              (currentProfile?.status === 'dnd' && '방해금지') ||
              '오프라인'}
          </ThemedText>
        </View>
      </View>

      <TouchableOpacity style={styles.logoContainer} onPress={() => router.push('/chat/main')} activeOpacity={0.7}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logoImage} resizeMode="contain" />
      </TouchableOpacity>

      <View style={styles.headerIcons}>
        <TouchableOpacity style={styles.headerIcon} onPress={() => router.push('/chat/rooms')}>
          <IconSymbol size={22} name="message.fill" color="#B8B8B8" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerIcon} onPress={() => router.push('/chat/friends')}>
          <IconSymbol size={22} name="person.2.fill" color="#B8B8B8" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerIcon} onPress={() => router.push('/chat/settings')}>
          <IconSymbol size={22} name="gearshape.fill" color="#B8B8B8" />
        </TouchableOpacity>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6, // 세로 길이 최소화
    backgroundColor: '#0C0C0C', borderBottomWidth: 1, borderBottomColor: '#D4AF37',
  },
  leftGroup: { flexDirection: 'row', alignItems: 'center' },
  backButton: { fontSize: 18, color: '#D4AF37', fontWeight: 'bold', marginRight: 8 },
  profileButton: { width: 40, height: 40 },
  profileImage: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#D4AF37',
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFD700',
  },
  profileImageInner: { width: 36, height: 36, borderRadius: 18 },
  profileEmoji: { fontSize: 20 },
  profileMeta: { marginLeft: 6 }, // 간격 축소
  profileName: { fontSize: 15, fontWeight: 'bold', color: '#F6F6F6', lineHeight: 18 },
  profileStatus: { fontSize: 11, color: '#B8B8B8', marginTop: -2, lineHeight: 14 }, // 닉네임-상태 간격 축소
  logoContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }, // 로고 좌우 여백 축소
  logoImage: { width: 56, height: 56 }, // 세로 높이 줄이기
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerIcon: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#D4AF37',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#0C0C0C',
  },
});


