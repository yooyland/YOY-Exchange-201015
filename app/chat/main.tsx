import AppBottomBar from '@/components/app-bottom-bar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import NotificationModal from '@/src/features/chat/components/NotificationModal';
import { useChatProfileStore } from '@/src/features/chat/store/chat-profile.store';
import { useChatStore } from '@/src/features/chat/store/chat.store';
import { useNotificationStore } from '@/src/features/chat/store/notification.store';
import { useSecurityStore } from '@/src/features/chat/store/security.store';
import { router, Stack } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function ChatMainScreen() {
  const { 
    servers = [], 
    currentServer, 
    setCurrentServer,
    channels = [],
    currentChannel,
    setCurrentChannel,
    sidebarOpen,
    toggleSidebar,
    directMessages = []
  } = useChatStore();
  
  const { secretChats = [], activeSecretChat } = useSecurityStore();
  const { currentProfile, initialize } = useChatProfileStore();
  const { unreadCount, addNotification } = useNotificationStore();
  const [selectedTab, setSelectedTab] = useState<'servers' | 'direct' | 'secret'>('servers');
  const [messageText, setMessageText] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [sidebarMode, setSidebarMode] = useState<'min' | 'basic' | 'mid' | 'max'>('basic');
  const [showCollapsedMenu, setShowCollapsedMenu] = useState(false);

  const modeToFlex = {
    min: { sidebar: 1, main: 9 },
    basic: { sidebar: 3, main: 7 },
    mid: { sidebar: 5, main: 5 },
    max: { sidebar: 8, main: 2 },
  } as const;
  const { sidebar: sidebarFlex, main: mainFlex } = modeToFlex[sidebarMode];

  useEffect(() => {
    initialize();
  }, [initialize]);

  const handleSendMessage = () => {
    if (!messageText.trim() || !currentChannel) return;
    
    const newMessage = {
      id: Date.now().toString(),
      content: messageText.trim(),
      senderId: currentProfile?.userId || 'current-user',
      senderName: currentProfile?.displayName || '사용자',
      timestamp: Date.now(),
      type: 'text'
    };
    
    setMessages(prev => [...prev, newMessage]);
    
    // 새 메시지 알림 생성
    addNotification({
      type: 'message',
      title: `#${currentChannel.name}`,
      content: messageText.trim(),
      channelId: currentChannel.id,
      senderId: currentProfile?.userId || 'current-user',
      senderName: currentProfile?.displayName || '사용자',
      serverId: currentServer?.id,
    });
    
    setMessageText('');
  };

  const renderServerList = () => (
    <ScrollView style={styles.serverList}>
      {servers.map((server) => (
        <TouchableOpacity
          key={server.id}
          style={[
            styles.serverItem,
            currentServer?.id === server.id && styles.activeServerItem
          ]}
          onPress={() => setCurrentServer(server)}
        >
          <View style={styles.serverIcon}>
            <Text style={styles.serverIconText}>
              {server.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <ThemedText style={styles.serverName} numberOfLines={1} ellipsizeMode="tail">{server.name}</ThemedText>
        </TouchableOpacity>
      ))}
      
      {/* 서버 추가 버튼 */}
      <TouchableOpacity 
        style={styles.addServerButton}
        onPress={() => router.push('/chat/create-server')}
      >
        <Text style={styles.addServerText}>+</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  const renderChannelList = () => {
    if (!currentServer) return null;
    
    const serverChannels = channels.filter(ch => ch.serverId === currentServer.id);
    
    return (
      <ScrollView style={styles.channelList}>
        <View style={styles.channelSection}>
          <ThemedText style={styles.sectionTitle}>텍스트 채널</ThemedText>
          {serverChannels.filter(ch => ch.type === 'text').map((channel) => (
            <TouchableOpacity
              key={channel.id}
              style={[
                styles.channelItem,
                currentChannel?.id === channel.id && styles.activeChannelItem
              ]}
              onPress={() => setCurrentChannel(channel)}
            >
              <Text style={styles.channelIcon}>#</Text>
              <ThemedText style={styles.channelName} numberOfLines={1} ellipsizeMode="tail">{channel.name}</ThemedText>
            </TouchableOpacity>
          ))}
        </View>
        
        <View style={styles.channelSection}>
          <ThemedText style={styles.sectionTitle}>음성 채널</ThemedText>
          {serverChannels.filter(ch => ch.type === 'voice').map((channel) => (
            <TouchableOpacity
              key={channel.id}
              style={styles.channelItem}
            >
              <Text style={styles.voiceIcon}>🔊</Text>
              <ThemedText style={styles.channelName} numberOfLines={1} ellipsizeMode="tail">{channel.name}</ThemedText>
            </TouchableOpacity>
          ))}
        </View>
        
        <View style={styles.channelSection}>
          <ThemedText style={styles.sectionTitle}>보안 채널</ThemedText>
          {serverChannels.filter(ch => ch.type === 'secret').map((channel) => (
            <TouchableOpacity
              key={channel.id}
              style={styles.channelItem}
            >
              <Text style={styles.secretIcon}>🔒</Text>
              <ThemedText style={styles.channelName} numberOfLines={1} ellipsizeMode="tail">{channel.name}</ThemedText>
            </TouchableOpacity>
          ))}
          
        </View>
      </ScrollView>
    );
  };

  const renderDirectMessages = () => (
    <ScrollView style={styles.directList}>
      <ThemedText style={styles.sectionTitle}>다이렉트 메시지</ThemedText>
      {directMessages.map((dm) => (
        <TouchableOpacity
          key={dm.id}
          style={[styles.dmItem, currentChannel?.id === dm.id && styles.activeDmItem]}
          onPress={() => setCurrentChannel(dm)}
        >
          <View style={styles.dmAvatar}>
            <Text style={styles.dmAvatarText}>👤</Text>
          </View>
          <View style={styles.dmInfo}>
            <ThemedText style={styles.dmName}>
              {dm.participants.join(', ')}
            </ThemedText>
            <ThemedText style={styles.dmPreview}>
              {dm.lastMessagePreview || '메시지가 없습니다.'}
            </ThemedText>
          </View>
        </TouchableOpacity>
      ))}
      
      {/* DM 추가 버튼 */}
      <TouchableOpacity 
        style={styles.addDmButton}
        onPress={() => router.push('/chat/create-dm')}
      >
        <Text style={styles.addDmText}>+ DM 시작</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  const renderSecretChats = () => (
    <ScrollView style={styles.secretList}>
      <ThemedText style={styles.sectionTitle}>비밀 채팅</ThemedText>
      {secretChats.map((chat) => (
        <TouchableOpacity
          key={chat.id}
          style={[
            styles.secretItem,
            activeSecretChat?.id === chat.id && styles.activeSecretItem
          ]}
        >
          <Text style={styles.secretIcon}>🔒</Text>
          <ThemedText style={styles.secretName}>
            비밀 채팅 {chat.participants.length}명
          </ThemedText>
        </TouchableOpacity>
      ))}
      
      {/* 비밀 채팅 추가 버튼 */}
      <TouchableOpacity 
        style={styles.addSecretButton}
        onPress={() => router.push('/chat/create-secret')}
      >
        <Text style={styles.addSecretText}>+ 비밀 채팅</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  const renderMainContent = () => {
    if (!currentChannel) {
      return (
        <View style={styles.emptyState}>
          <ThemedText style={styles.emptyTitle}>YooY Chat에 오신 것을 환영합니다!</ThemedText>
          <ThemedText style={styles.emptySubtitle}>
            서버를 선택하거나 채널을 만들어 대화를 시작하세요.
          </ThemedText>
        </View>
      );
    }

    return (
      <View style={styles.chatArea}>
        <View style={styles.chatHeader}>
          <ThemedText style={styles.channelTitle}>#{currentChannel.name}</ThemedText>
          <ThemedText style={styles.channelTopic}>{currentChannel.topic}</ThemedText>
        </View>
        
        <ScrollView style={styles.messagesArea}>
          {messages.length === 0 ? (
            <ThemedText style={styles.placeholderText}>
              메시지를 입력하여 대화를 시작하세요...
            </ThemedText>
          ) : (
            messages.map((message) => (
              <View key={message.id} style={styles.messageItem}>
                <View style={styles.messageHeader}>
                  <ThemedText style={styles.messageSender}>{message.senderName}</ThemedText>
                  <ThemedText style={styles.messageTime}>
                    {new Date(message.timestamp).toLocaleTimeString('ko-KR', { 
                      hour: '2-digit', 
                      minute: '2-digit' 
                    })}
                  </ThemedText>
                </View>
                <ThemedText style={styles.messageContent}>{message.content}</ThemedText>
              </View>
            ))
          )}
        </ScrollView>
        
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemedView style={styles.container}>
      {/* 통합 헤더 */}
      <View style={styles.header}>
        {/* 프로필 사진 */}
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
        
        {/* 채팅 대화명 표시 */}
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

        {/* 로고 (중앙) */}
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
                        onPress={() => setShowNotificationModal(true)}
                      >
                        <Text style={styles.iconText}>🔔</Text>
                        {unreadCount > 0 && (
                          <View style={styles.notificationBadge}>
                            <Text style={styles.badgeText}>
                              {unreadCount > 99 ? '99+' : unreadCount}
                            </Text>
                          </View>
                        )}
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

      {/* 메인 콘텐츠 영역 */}
      <View style={styles.contentArea}>
        {/* 사이드바 */}
        {sidebarOpen && (
          sidebarMode === 'min' ? (
            <View style={styles.sidebarCollapsed}>
              <TouchableOpacity style={styles.expandBtnBig} onPress={() => setShowCollapsedMenu(prev => !prev)}>
                <Text style={styles.expandBtnText}>{'>>'}</Text>
              </TouchableOpacity>
              {showCollapsedMenu && (
                <View style={styles.collapsedMenu}>
                  <TouchableOpacity style={[styles.modeBtn, styles.modeBtnCollapsed]} onPress={() => { setSidebarMode('min'); setShowCollapsedMenu(false); }}>
                    <Text style={styles.modeBtnText}>—</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.modeBtn, styles.modeBtnCollapsed]} onPress={() => { setSidebarMode('basic'); setShowCollapsedMenu(false); }}>
                    <Text style={styles.modeBtnText}>◧</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.modeBtn, styles.modeBtnCollapsed]} onPress={() => { setSidebarMode('mid'); setShowCollapsedMenu(false); }}>
                    <Text style={styles.modeBtnText}>⧉</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.modeBtn, styles.modeBtnCollapsed]} onPress={() => { setSidebarMode('max'); setShowCollapsedMenu(false); }}>
                    <Text style={styles.modeBtnText}>▣</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : (
            <View style={[styles.sidebar, { flex: sidebarFlex }]}>
              {/* 사이드바 모드 컨트롤 */}
              <View style={[styles.sidebarControls, sidebarMode==='basic' && styles.sidebarControlsSmall]}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Min"
                  style={[styles.modeBtn, sidebarMode==='min' && styles.modeBtnActive, sidebarMode==='basic' && styles.modeBtnSmall]}
                  onPress={() => setSidebarMode('min')}
                >
                  <Text style={[styles.modeBtnText, sidebarMode==='basic' && styles.modeBtnTextSmall]}>—</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Basic"
                  style={[styles.modeBtn, sidebarMode==='basic' && styles.modeBtnActive, sidebarMode==='basic' && styles.modeBtnSmall]}
                  onPress={() => setSidebarMode('basic')}
                >
                  <Text style={[styles.modeBtnText, sidebarMode==='basic' && styles.modeBtnTextSmall]}>◧</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Mid"
                  style={[styles.modeBtn, sidebarMode==='mid' && styles.modeBtnActive, sidebarMode==='basic' && styles.modeBtnSmall]}
                  onPress={() => setSidebarMode('mid')}
                >
                  <Text style={[styles.modeBtnText, sidebarMode==='basic' && styles.modeBtnTextSmall]}>⧉</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Max"
                  style={[styles.modeBtn, sidebarMode==='max' && styles.modeBtnActive, sidebarMode==='basic' && styles.modeBtnSmall]}
                  onPress={() => setSidebarMode('max')}
                >
                  <Text style={[styles.modeBtnText, sidebarMode==='basic' && styles.modeBtnTextSmall]}>▣</Text>
                </TouchableOpacity>
              </View>
              {sidebarMode === 'basic' ? (
                <>
                  {/* 기본 모드에서도 내용 노출 + 컨트롤 상단 유지 */}
                  <View style={styles.tabContainer}>
                    <TouchableOpacity
                      style={[styles.tab, selectedTab === 'servers' && styles.activeTab]}
                      onPress={() => setSelectedTab('servers')}
                    >
                      <ThemedText style={[styles.tabText, selectedTab === 'servers' && styles.activeTabText]}>서버</ThemedText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.tab, selectedTab === 'direct' && styles.activeTab]}
                      onPress={() => setSelectedTab('direct')}
                    >
                      <ThemedText style={[styles.tabText, selectedTab === 'direct' && styles.activeTabText]}>DM</ThemedText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.tab, selectedTab === 'secret' && styles.activeTab]}
                      onPress={() => setSelectedTab('secret')}
                    >
                      <ThemedText style={[styles.tabText, selectedTab === 'secret' && styles.activeTabText]}>비밀</ThemedText>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.sidebarContent}>
                    {selectedTab === 'servers' && (
                      <>
                        {renderServerList()}
                        {renderChannelList()}
                      </>
                    )}
                    {selectedTab === 'direct' && renderDirectMessages()}
                    {selectedTab === 'secret' && renderSecretChats()}
                  </View>

                  {currentServer && selectedTab === 'servers' && (
                    <View style={styles.sidebarBottom}>
                      <TouchableOpacity 
                        style={styles.addChannelButton}
                        onPress={() => router.push(`/chat/create-channel?serverId=${currentServer.id}`)}
                      >
                        <Text style={styles.addChannelText}>+ 채널 추가</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              ) : (
                <>
                  {/* 탭 선택 */}
                  <View style={styles.tabContainer}>
                    <TouchableOpacity
                      style={[styles.tab, selectedTab === 'servers' && styles.activeTab]}
                      onPress={() => setSelectedTab('servers')}
                    >
                      <ThemedText style={[styles.tabText, selectedTab === 'servers' && styles.activeTabText]}>서버</ThemedText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.tab, selectedTab === 'direct' && styles.activeTab]}
                      onPress={() => setSelectedTab('direct')}
                    >
                      <ThemedText style={[styles.tabText, selectedTab === 'direct' && styles.activeTabText]}>DM</ThemedText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.tab, selectedTab === 'secret' && styles.activeTab]}
                      onPress={() => setSelectedTab('secret')}
                    >
                      <ThemedText style={[styles.tabText, selectedTab === 'secret' && styles.activeTabText]}>비밀</ThemedText>
                    </TouchableOpacity>
                  </View>

                  {/* 탭별 콘텐츠 */}
                  <View style={styles.sidebarContent}>
                    {selectedTab === 'servers' && (
                      <>
                        {renderServerList()}
                        {renderChannelList()}
                      </>
                    )}
                    {selectedTab === 'direct' && renderDirectMessages()}
                    {selectedTab === 'secret' && renderSecretChats()}
                  </View>

                  {/* 채널 추가 버튼 - 사이드바 맨 아래 */}
                  {currentServer && selectedTab === 'servers' && (
                    <View style={styles.sidebarBottom}>
                      <TouchableOpacity 
                        style={styles.addChannelButton}
                        onPress={() => router.push(`/chat/create-channel?serverId=${currentServer.id}`)}
                      >
                        <Text style={styles.addChannelText}>+ 채널 추가</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              )}
            </View>
          )
        )}

        {/* 메인 콘텐츠 */}
        <View style={[styles.mainContent, { flex: mainFlex }]}>
          {renderMainContent()}
          
          {/* 메시지 입력 영역 - 대화창 영역 내부 */}
          <View style={styles.messageInputContainer}>
            <View style={styles.messageInput}>
              <TextInput
                style={styles.messageInputField}
                value={messageText}
                onChangeText={setMessageText}
                placeholder="메시지를 입력하세요..."
                placeholderTextColor="#666"
                multiline
                maxLength={1000}
              />
              <TouchableOpacity 
                style={styles.sendButton}
                onPress={handleSendMessage}
                disabled={!messageText.trim()}
              >
                <IconSymbol 
                  size={24} 
                  name="paperplane.fill" 
                  color={messageText.trim() ? '#FFD700' : '#666666'}
                  style={{
                    transform: [{ rotate: '-45deg' }],
                  }}
                />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
      
      </ThemedView>
      <AppBottomBar active="chat" />
                  {/* 알림 모달 */}
                  <NotificationModal
                    visible={showNotificationModal}
                    onClose={() => setShowNotificationModal(false)}
                  />
                  
                </>
              );
            }

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0C0C0C',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: '#0C0C0C',
    borderBottomWidth: 1,
    borderBottomColor: '#D4AF37',
  },
  profileButton: {
    width: 40,
    height: 40,
  },
  profileImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFD700',
  },
  profileText: {
    fontSize: 20,
  },
  profileImagePlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  profileStatus: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#0C0C0C',
    borderWidth: 2,
    borderColor: '#0C0C0C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileStatusText: {
    fontSize: 8,
  },
  profilePreview: {
    marginLeft: 8,
    flex: 1,
    justifyContent: 'center',
  },
  profilePreviewName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#F6F6F6',
    marginBottom: 2,
  },
  profilePreviewStatus: {
    fontSize: 12,
    color: '#B8B8B8',
  },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingHorizontal: 20,
  },
  logoImage: {
    width: 62,
    height: 62,
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0C0C0C',
  },
  iconText: {
    fontSize: 12,
  },
  contentArea: {
    flex: 1,
    flexDirection: 'row',
    paddingBottom: 50, // 하단바 높이만큼 패딩 추가
  },
  sidebar: {
    flex: 3, // 기본값(렌더 직후 sidebarMode로 덮어씀)
    backgroundColor: '#1A1A1A',
    borderRightWidth: 1,
    borderRightColor: '#D4AF37',
    flexDirection: 'column',
  },
  sidebarBasic: {
    minWidth: 220, // 3:7에서 측면 내용이 깨지지 않도록 최소 너비 보장
  },
  sidebarCollapsed: {
    width: 36,
    backgroundColor: '#1A1A1A',
    borderRightWidth: 1,
    borderRightColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  collapsedMenu: {
    marginTop: 8,
    gap: 6,
    alignItems: 'center',
  },
  sidebarContent: {
    flex: 1,
  },
  sidebarBottom: {
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: '#2A2A2A',
  },
  mainContent: {
    flex: 7, // 기본값(렌더 직후 sidebarMode로 덮어씀)
    backgroundColor: '#0C0C0C',
    paddingBottom: 50, // 하단바 높이만큼 패딩 추가
  },
  sidebarSelectOnly: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  sidebarControls: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2A',
    backgroundColor: '#111',
  },
  sidebarControlsSmall: {
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  expandBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#2A2A2A',
    borderWidth: 1,
    borderColor: '#3A3A3A',
  },
  expandBtnBig: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#2A2A2A',
    borderWidth: 1,
    borderColor: '#3A3A3A',
  },
  expandBtnText: {
    color: '#D4AF37',
    fontSize: 12,
    fontWeight: '700',
  },
  modeBtn: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#151018', // Black & Purple base
    borderWidth: 1,
    borderColor: '#3A2A4A',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnSmall: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: {
    backgroundColor: '#4B2A7A', // Purple active
    borderColor: '#A47DE8',
  },
  modeBtnText: {
    color: '#EDE7F6',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  modeBtnTextSmall: {
    fontSize: 11,
    fontWeight: '700',
  },
  minIcon: {
    fontSize: 14,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#2A2A2A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderBottomWidth: 1,
    borderBottomColor: '#D4AF37',
  },
  tab: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: 4,
    marginHorizontal: 2,
  },
  activeTab: {
    backgroundColor: '#D4AF37',
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  tabText: {
    fontSize: 12,
    color: '#B8B8B8',
    fontWeight: '500',
  },
  activeTabText: {
    color: '#0C0C0C',
    fontWeight: 'bold',
  },
  serverList: {
    padding: 8,
  },
  serverItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 8,
    marginBottom: 2,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeServerItem: {
    backgroundColor: '#2A2A2A',
    borderColor: '#D4AF37',
  },
  serverIcon: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#D4AF37',
    marginRight: 8,
  },
  serverIconText: {
    display: 'none',
  },
  serverName: {
    fontSize: 13,
    color: '#F6F6F6',
    fontWeight: '500',
    flexShrink: 1,
    maxWidth: '85%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  addServerButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  addServerText: {
    color: '#D4AF37',
    fontSize: 18,
    fontWeight: 'bold',
  },
  addChannelButton: {
    backgroundColor: '#2A2A2A',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D4AF37',
  },
  addChannelText: {
    color: '#D4AF37',
    fontSize: 14,
    fontWeight: '500',
  },
  directList: {
    flex: 1,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  dmItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeDmItem: {
    backgroundColor: '#2A2A2A',
    borderColor: '#D4AF37',
  },
  dmAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  dmAvatarText: {
    fontSize: 16,
  },
  dmInfo: {
    flex: 1,
  },
  dmName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#F6F6F6',
    marginBottom: 2,
  },
  dmPreview: {
    fontSize: 12,
    color: '#B8B8B8',
  },
  addDmButton: {
    backgroundColor: '#2A2A2A',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D4AF37',
  },
  addDmText: {
    color: '#D4AF37',
    fontSize: 14,
    fontWeight: '500',
  },
  secretList: {
    flex: 1,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  secretItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeSecretItem: {
    backgroundColor: '#2A2A2A',
    borderColor: '#D4AF37',
  },
  secretIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  secretName: {
    fontSize: 14,
    color: '#F6F6F6',
  },
  addSecretButton: {
    backgroundColor: '#2A2A2A',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D4AF37',
  },
  addSecretText: {
    color: '#D4AF37',
    fontSize: 14,
    fontWeight: '500',
  },
  channelList: {
    flex: 1,
    padding: 8,
  },
  channelSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 10,
    color: '#B8B8B8',
    fontWeight: '600',
    marginBottom: 4,
    paddingHorizontal: 6,
  },
  channelItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 4,
    marginBottom: 2,
    minWidth: 0,
  },
  activeChannelItem: {
    backgroundColor: '#2A2A2A',
  },
  channelIcon: {
    fontSize: 16,
    color: '#B8B8B8',
    marginRight: 8,
  },
  voiceIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  secretIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  channelName: {
    fontSize: 11,
    color: '#B8B8B8',
    flexShrink: 1,
    maxWidth: '85%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  directList: {
    flex: 1,
    padding: 8,
  },
  secretList: {
    flex: 1,
    padding: 8,
  },
  secretItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 4,
    marginBottom: 4,
  },
  activeSecretItem: {
    backgroundColor: '#2A2A2A',
  },
  secretName: {
    fontSize: 14,
    color: '#B8B8B8',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    backgroundColor: '#0C0C0C',
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#D4AF37',
    textAlign: 'center',
    marginBottom: 16,
  },
  emptySubtitle: {
    fontSize: 16,
    color: '#B8B8B8',
    textAlign: 'center',
    lineHeight: 24,
  },
  chatArea: {
    flex: 1,
  },
  chatHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2A',
  },
  channelTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#F6F6F6',
  },
  channelTopic: {
    fontSize: 14,
    color: '#B8B8B8',
    marginTop: 4,
  },
  messagesArea: {
    flex: 1,
    padding: 16,
    paddingBottom: 60, // 하단바 높이 + 여유 공간
  },
  messageInputContainer: {
    position: 'absolute',
    bottom: 0, // 대화창 영역 맨 아래
    left: 0,
    right: 0,
    paddingLeft: 4, // 왼쪽 여백 4px
    paddingRight: 0, // 우측 여백 0px로 변경
    paddingBottom: 4, // 아래쪽 여백 4px (2px + 2px 추가)
    zIndex: 1000,
  },
  messageInput: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingVertical: 2, // 위아래 2px
    paddingHorizontal: 8, // 좌우 8px
    backgroundColor: 'transparent',
  },
  placeholderText: {
    color: '#B8B8B8',
    fontSize: 14,
    textAlign: 'center',
  },
  messageItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2A',
  },
  messageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  messageSender: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#D4AF37',
  },
  messageTime: {
    fontSize: 12,
    color: '#666',
  },
  messageContent: {
    fontSize: 14,
    color: '#F6F6F6',
    lineHeight: 20,
  },
  messageInputField: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D4AF37',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: '#F6F6F6',
    backgroundColor: '#1A1A1A',
    maxHeight: 100,
    marginRight: 8, // 보내기 버튼과의 간격만 유지
  },
  sendButton: {
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginLeft: 0, // 왼쪽 여백 0px
    marginRight: 0, // 우측 여백 0px
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 32,
    minHeight: 32,
  },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#FF4444',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#0C0C0C',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#0C0C0C',
    borderTopWidth: 2,
    borderTopColor: '#FFD700',
    paddingBottom: 0,
    paddingTop: 5,
    height: 50,
    overflow: 'hidden',
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
  },
  bottomBarItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 0,
    paddingTop: 0,
    marginBottom: 0,
  },
  activeBottomBarItem: {
    // 채팅 탭이 활성화된 상태
  },
  bottomBarChatIcon: {
    width: 28,
    height: 28,
    tintColor: '#FFD700',
    borderWidth: 0.5,
    borderColor: '#FFD700',
    borderRadius: 8,
    padding: 1,
  },
});
