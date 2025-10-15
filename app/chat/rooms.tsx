import AppBottomBar from '@/components/app-bottom-bar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useChatProfileStore } from '@/src/features/chat/store/chat-profile.store';
import { useKakaoRoomsStore } from '@/src/features/chat/store/kakao-rooms.store';
import { router, Stack } from 'expo-router';
import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export default function ChatRoomsScreen() {
  const { currentProfile } = useChatProfileStore();
  const roomsStore = useKakaoRoomsStore();
  const { rooms } = roomsStore;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemedView style={styles.container}>
        {/* 친구 페이지 상단바 이식 */}
        <View style={styles.header}>
          {/* 프로필 */}
          <TouchableOpacity 
            style={styles.profileButton}
            onPress={() => router.push('/chat/profile-settings')}
          >
            <View style={styles.profileImage}>
              {currentProfile?.avatar ? (
                <Image 
                  source={{ uri: currentProfile.avatar }} 
                  style={styles.profileImagePlaceholder}
                  resizeMode="cover"
                />
              ) : (
                <Text style={styles.profileText}>👤</Text>
              )}
            </View>
            {currentProfile && (
              <View style={styles.profileStatus}>
                <Text style={styles.profileStatusText}>
                  {currentProfile.status === 'online' && '🟢'}
                  {currentProfile.status === 'idle' && '🟡'}
                  {currentProfile.status === 'dnd' && '🔴'}
                  {currentProfile.status === 'offline' && '⚫'}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {/* 닉네임/상태 */}
          {currentProfile && (
            <View style={styles.profilePreview}>
              <ThemedText style={styles.profilePreviewName}>{currentProfile.displayName}</ThemedText>
              <ThemedText style={styles.profilePreviewStatus}>
                {currentProfile.customStatus || 
                 (currentProfile.status === 'online' && '온라인') ||
                 (currentProfile.status === 'idle' && '자리비움') ||
                 (currentProfile.status === 'dnd' && '방해금지') ||
                 (currentProfile.status === 'offline' && '오프라인')}
              </ThemedText>
            </View>
          )}

          {/* 로고 */}
          <TouchableOpacity 
            style={styles.logoContainer}
            onPress={() => router.push('/chat/main')}
            activeOpacity={0.7}
          >
            <Image 
              source={require('@/assets/images/logo.png')} 
              style={styles.logoImage}
              resizeMode="contain"
            />
          </TouchableOpacity>

          {/* 아이콘들 */}
          <View style={styles.headerIcons}>
            <TouchableOpacity 
              style={styles.headerIcon}
              onPress={() => router.push('/chat/notifications')}
            >
              <Text style={styles.iconText}>🔔</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.headerIcon}
              onPress={() => router.push('/chat/friends')}
            >
              <Text style={styles.iconText}>👥</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.headerIcon}
              onPress={() => router.push('/chat/rooms')}
            >
              <Text style={styles.iconText}>💬</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.headerIcon}
              onPress={() => router.push('/chat/settings')}
            >
              <Text style={styles.iconText}>⚙️</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 방 리스트 */}
        <ScrollView style={styles.list} contentContainerStyle={{ padding: 12 }}>
          {rooms.length === 0 ? (
            <View style={{ padding: 16, alignItems: 'center' }}>
              <ThemedText style={{ color: '#B8B8B8' }}>생성된 채팅방이 없습니다.</ThemedText>
            </View>
          ) : (
            rooms.map((room) => (
              <TouchableOpacity
                key={room.id}
                style={styles.roomItem}
                onPress={() => router.push({ pathname: '/chat/room/[id]', params: { id: room.id, type: room.type } })}
              >
                <View style={styles.roomAvatar}>
                  {room.avatarUrl ? (
                    <Image source={{ uri: room.avatarUrl }} style={styles.roomAvatarImg} />
                  ) : (
                    <View style={styles.roomAvatarFallback}>
                      <Text style={styles.roomAvatarText}>{room.title.charAt(0)}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.roomInfo}>
                  <View style={styles.roomHeaderRow}>
                    <ThemedText style={styles.roomName}>{room.title}</ThemedText>
                    <View style={[styles.typeBadge, room.type==='ttl'&&styles.typeTtl, room.type==='secret'&&styles.typeSecret, room.type==='group'&&styles.typeGroup, room.type==='dm'&&styles.typeDm]}>
                      <Text style={styles.typeBadgeText}>
                        {room.type==='ttl'?'TTL': room.type==='secret'?'비밀': room.type==='group'?'그룹': room.type==='dm'?'1:1':'공지'}
                      </Text>
                    </View>
                  </View>
                  <ThemedText style={styles.lastMessage} numberOfLines={1}>{room.lastMessage || '메시지가 없습니다.'}</ThemedText>
                </View>
                <View style={styles.metaCol}>
                  {!!room.lastMessageAt && (
                    <Text style={styles.timeText}>{new Date(room.lastMessageAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</Text>
                  )}
                  {room.unreadCount > 0 && (
                    <View style={styles.unreadBadge}><Text style={styles.unreadText}>{room.unreadCount > 99 ? '99+' : room.unreadCount}</Text></View>
                  )}
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>

        {/* 방 만들기 플로팅 버튼 */}
        <TouchableOpacity style={styles.fab} onPress={() => router.push('/chat/create-room')}>
          <Text style={styles.fabText}>＋</Text>
        </TouchableOpacity>
      </ThemedView>
      <AppBottomBar active="chat" />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0C0C0C' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8,
    backgroundColor: '#0C0C0C', borderBottomWidth: 1, borderBottomColor: '#D4AF37',
  },
  profileButton: { width: 40, height: 40 },
  profileImage: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#D4AF37',
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFD700',
  },
  profileImagePlaceholder: { width: 36, height: 36, borderRadius: 18 },
  profileText: { fontSize: 20 },
  profileStatus: {
    position: 'absolute', bottom: -2, right: -2, width: 12, height: 12, borderRadius: 6,
    backgroundColor: '#0C0C0C', borderWidth: 2, borderColor: '#0C0C0C', alignItems: 'center', justifyContent: 'center',
  },
  profileStatusText: { fontSize: 8 },
  profilePreview: { marginLeft: 8, flex: 1, justifyContent: 'center' },
  profilePreviewName: { fontSize: 16, fontWeight: 'bold', color: '#F6F6F6', marginBottom: 2 },
  profilePreviewStatus: { fontSize: 12, color: '#B8B8B8' },
  logoContainer: { alignItems: 'center', justifyContent: 'center', flex: 1, paddingHorizontal: 20 },
  logoImage: { width: 62, height: 62 },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerIcon: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#D4AF37',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#0C0C0C',
  },
  iconText: { fontSize: 12 },
  list: { flex: 1 },
  roomItem: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#2A2A2A'
  },
  roomAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 10, overflow: 'hidden', backgroundColor: '#2A2A2A', alignItems: 'center', justifyContent: 'center' },
  roomAvatarImg: { width: 44, height: 44 },
  roomAvatarFallback: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  roomAvatarText: { color: '#D4AF37', fontWeight: '700' },
  roomInfo: { flex: 1 },
  roomHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roomName: { color: '#F6F6F6', fontSize: 15, fontWeight: '700' },
  typeBadge: { marginLeft: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: '#555' },
  typeBadgeText: { color: '#B8B8B8', fontSize: 10 },
  typeTtl: { borderColor: '#FFD700' },
  typeSecret: { borderColor: '#9C27B0' },
  typeGroup: { borderColor: '#03A9F4' },
  typeDm: { borderColor: '#4CAF50' },
  lastMessage: { color: '#9BA1A6', fontSize: 12, marginTop: 2 },
  metaCol: { alignItems: 'flex-end', minWidth: 56 },
  timeText: { color: '#777', fontSize: 10, marginBottom: 6 },
  unreadBadge: { minWidth: 22, paddingHorizontal: 6, height: 22, borderRadius: 11, backgroundColor: '#FF5252', alignItems: 'center', justifyContent: 'center' },
  unreadText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  fab: {
    position: 'absolute', right: 16, bottom: 66,
    width: 54, height: 54, borderRadius: 27,
    backgroundColor: '#D4AF37', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#FFD700'
  },
  fabText: { color: '#0C0C0C', fontWeight: '900', fontSize: 28, lineHeight: 28 },
});


