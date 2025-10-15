import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { firebaseAuth } from '@/lib/firebase';
import { useChatProfileStore } from '@/src/features/chat/store/chat-profile.store';
import { useKakaoRoomsStore } from '@/src/features/chat/store/kakao-rooms.store';
import { Image as EImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Image, Linking, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function KakaoStyleRoomScreen() {
  const { id, type } = useLocalSearchParams<{ id: string; type?: string }>();
  const [messageText, setMessageText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; preview: string } | null>(null);
  const roomsStore = useKakaoRoomsStore();
  const { currentProfile, initialize } = useChatProfileStore();
  const currentRoom = roomsStore.getRoomById(String(id));
  const messages = roomsStore.getMessages(String(id));
  const roomTitle = useMemo(() => `대화방 ${id}`, [id]);
  const participants: string[] = useMemo(() => (currentRoom?.participants || currentRoom?.memberIds || []), [currentRoom?.participants, currentRoom?.memberIds]);
  const [showParticipants, setShowParticipants] = useState(false);
  // TTL 시계용 남은 시간 (ms). 실제론 방 설정에서 만료시간을 받아 계산.
  const [ttlRemainingMs, setTtlRemainingMs] = useState<number | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  // Ensure chat profile exists (same behavior as main)
  useEffect(() => {
    initialize();
  }, [initialize]);


  // TTL 방이면 스토어의 expiresAt 기반으로 남은 시간 계산
  useEffect(() => {
    if (type === 'ttl') {
      const expiresAt = currentRoom?.expiresAt;
      if (expiresAt) {
        setTtlRemainingMs(Math.max(expiresAt - Date.now(), 0));
      } else {
        setTtlRemainingMs(null);
      }
    } else {
      setTtlRemainingMs(null);
    }
  }, [type, currentRoom?.expiresAt]);

  // 1초마다 감소
  useEffect(() => {
    if (ttlRemainingMs == null) return;
    intervalRef.current && clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      setTtlRemainingMs((prev) => {
        if (prev == null) return prev;
        const next = Math.max(prev - 1000, 0);
        return next;
      });
    }, 1000);
    return () => {
      intervalRef.current && clearInterval(intervalRef.current);
    };
  }, [ttlRemainingMs]);

  const formatTtl = (ms: number) => {
    const totalSeconds = Math.max(Math.floor(ms / 1000), 0);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const dd = String(days).padStart(2, '0');
    const hh = String(hours).padStart(2, '0');
    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');
    return `${dd}:${hh}:${mm}:${ss}`;
  };

  const getSenderName = (uid: string) => {
    const p = useChatProfileStore.getState().profiles[uid];
    return p?.displayName || uid;
  };

  const formatTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const handleSaveImage = async (uri?: string) => {
    if (!uri) return;
    try {
      if (Platform.OS === 'web') {
        const a = document.createElement('a');
        a.href = uri;
        a.download = uri.split('/').pop() || 'image.jpg';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        Alert.alert('안내', '디바이스 저장은 추후 네이티브 모듈로 연결됩니다.');
      }
    } catch (e) {
      Alert.alert('오류', '이미지 저장에 실패했습니다.');
    }
  };

  const handleShareImage = async (uri?: string) => {
    if (!uri) return;
    try {
      await Share.share({ url: uri, message: uri });
    } catch (e) {
      // 공유 취소/오류 무시
    }
  };

  const handleDeleteImage = (msg: any) => {
    Alert.alert('삭제', '이 이미지를 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => roomsStore.deleteMessage(String(id), msg.id) },
    ]);
    setImageViewerMsg(null);
  };

  const handleMoreInfo = (msg: any) => {
    const info = `보낸이: ${getSenderName(msg.senderId)}\n시간: ${formatTime(msg.createdAt)}\n유형: 이미지`;
    Alert.alert('사진 정보', info);
  };

  const handleSend = () => {
    const text = messageText.trim();
    if (!text) return;
    const uid = firebaseAuth.currentUser?.uid || 'anonymous-user';
    roomsStore.sendMessage(String(id), uid, text, 'text', undefined, replyTo?.id);
    setMessageText('');
    setReplyTo(null);
    scrollToBottom();
  };

  const handlePlus = async () => {
    const pickImage = async () => {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85, allowsEditing: false });
      if (!res.canceled && res.assets?.length) {
        const uri = res.assets[0].uri;
        // 말풍선 텍스트 없이 이미지 전용 메시지 전송
        const uid = firebaseAuth.currentUser?.uid || 'current-user';
        roomsStore.sendMessage(String(id), uid, '', 'image', uri);
        scrollToBottom();
      }
    };

    const sendFile = async () => {
      const uid = firebaseAuth.currentUser?.uid || 'anonymous-user';
      roomsStore.sendMessage(String(id), uid, '[파일 전송]');
      scrollToBottom();
    };

    const sendEmoji = () => {
      const uid = firebaseAuth.currentUser?.uid || 'anonymous-user';
      roomsStore.sendMessage(String(id), uid, '😊');
      scrollToBottom();
    };

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['사진 선택', '파일 전송', '이모지', '취소'],
          cancelButtonIndex: 3,
          userInterfaceStyle: 'dark',
        },
        (buttonIndex) => {
          if (buttonIndex === 0) pickImage();
          else if (buttonIndex === 1) sendFile();
          else if (buttonIndex === 2) sendEmoji();
        }
      );
    } else {
      pickImage();
    }
  };

  const scrollRef = useRef<ScrollView | null>(null);
  const [menuOpenFor, setMenuOpenFor] = useState<string | null>(null);
  const [viewReactionsFor, setViewReactionsFor] = useState<string | null>(null);
  const [imageViewerMsg, setImageViewerMsg] = useState<any | null>(null);
  const [returnToReply, setReturnToReply] = useState<{ id: string; preview: string } | null>(null);
  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  };

  useEffect(() => {
    // 최신 메시지가 입력창 바로 위에 보이도록 하단으로 스크롤
    scrollToBottom();
  }, [messages.length]);

  const groupByDate = (items: ReturnType<typeof roomsStore.getMessages>) => {
    const fmt = (d: Date) => `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일`;
    const map: Record<string, typeof items> = {} as any;
    items.forEach((m) => {
      const key = fmt(new Date(m.createdAt));
      (map[key] = map[key] || []).push(m);
    });
    return Object.keys(map).map((date) => ({ date, items: map[date] }));
  };

  type BubbleAction = 'reply'|'like'|'forward'|'toMe'|'notice'|'delete'|'hide';

  const handleMessageAction = (action: BubbleAction, msgId: string) => {
    const isModerator = false; // TODO: 방장/관리자 권한 연결
    switch (action) {
      case 'reply':
        // 원본 미리보기 설정
        const origin = roomsStore.getMessages(String(id)).find(m => m.id === msgId);
        if (origin) {
          const prev = origin.content || (origin.imageUrl ? '[이미지]' : '');
          setReplyTo({ id: origin.id, preview: prev.slice(0, 50) });
        }
        break;
      case 'like':
        roomsStore.toggleReaction(String(id), msgId, '❤️', (firebaseAuth.currentUser?.uid || 'anonymous-user'));
        break;
      case 'forward':
        Alert.alert('안내', '전달 기능은 추후 방 선택 후 공유로 연결됩니다.');
        break;
      case 'toMe':
        roomsStore.sendMessage(String(id), 'system', '[나에게 저장됨]');
        break;
      case 'notice':
        if (!isModerator) { Alert.alert('권한 없음', '공지로 올리기 권한이 없습니다.'); break; }
        roomsStore.updateMessage(String(id), msgId, { type: 'system', content: '[공지로 고정됨]' });
        break;
      case 'delete':
        roomsStore.deleteMessage(String(id), msgId);
        break;
      case 'hide':
        if (!isModerator) { Alert.alert('권한 없음', '가리기 권한이 없습니다.'); break; }
        roomsStore.updateMessage(String(id), msgId, { content: '[가려진 메시지]' });
        break;
    }
  };

  const MessageBubble = memo(function MessageBubble({ message, isMe, onAction }: { message: any; isMe: boolean; onAction: (a: BubbleAction, id: string) => void }) {
    const [expanded, setExpanded] = useState(false);
    const content = message.content as string;
    const isLong = content.length > 50;
    const display = expanded || !isLong ? content : `${content.slice(0, 50)}…`;
    const isImage = !!message.imageUrl || message.type === 'image';
    // 상대 프로필 표시용
    const profilesMap = useChatProfileStore.getState().profiles as Record<string, any>;
    const senderProfile = profilesMap[message.senderId];
    // Web에서도 확실하게 동작하도록 커스텀 롱프레스 타이머 추가
    const longPressTimer = useRef<NodeJS.Timeout | null>(null);
    const startCustomLongPress = () => {
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = setTimeout(() => onLongPress(), 350);
    };
    const cancelCustomLongPress = () => {
      if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; }
    };

    const onLongPress = () => {
      setMenuOpenFor(message.id);
      const options = ['취소','답장','공감','전달','나에게','공지','삭제','가리기'];
      const map: Record<number, BubbleAction> = {1:'reply',2:'like',3:'forward',4:'toMe',5:'notice',6:'delete',7:'hide'};
      if (Platform.OS === 'ios') {
        ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: 0 }, (idx) => {
          const act = map[idx!];
          if (act) onAction(act, message.id);
        });
      } else {
        // 웹/안드로이드: 화면 내 커스텀 메뉴를 사용 (아래 렌더링)
      }
    };

    // 간단한 링크 탐지 및 미리보기(텍스트만)
    const linkMatch = display.match(/https?:\/\/\S+/);
    const [meta, setMeta] = useState<{ title?: string; url?: string } | null>(null);
    React.useEffect(() => {
      const url = linkMatch?.[0];
      if (!url) return;
      let cancelled = false;
      (async () => {
        try {
          const res = await fetch(url, { method: 'GET' });
          const html = await res.text();
          const title = /<title>(.*?)<\/title>/i.exec(html)?.[1];
          if (!cancelled) setMeta({ title: title || url, url });
        } catch {
          if (!cancelled) setMeta({ title: url, url });
        }
      })();
      return () => { cancelled = true; };
    }, [display]);
    const openLink = async () => {
      if (!linkMatch) return;
      const url = linkMatch[0];
      try { await Linking.openURL(url); } catch {}
    };

    const [showQuick, setShowQuick] = useState(false);
    const touchX = useRef<number | null>(null);
    const handleTouchStart = (e: any) => {
      touchX.current = e.nativeEvent.pageX;
    };
    const handleTouchMove = (e: any) => {
      const start = touchX.current;
      if (start == null) return;
      const dx = e.nativeEvent.pageX - start;
      if (dx < -40) setShowQuick(true);
    };
    const handleTouchEnd = () => { touchX.current = null; };

    return (
      <View style={[styles.msgRow, isMe ? styles.meRow : styles.otherRow]} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}>
        {/* 상대방일 때 상단에 아바타+대화명 표시 */}
        {!isMe && (
          <View style={styles.peerHeader}>
            <View style={styles.peerAvatarWrap}>
              {senderProfile?.avatar ? (
                <Image source={{ uri: senderProfile.avatar }} style={styles.peerAvatar} />
              ) : (
                <Text style={{ fontSize: 14 }}>🧑</Text>
              )}
            </View>
            <Text style={styles.peerName}>{senderProfile?.displayName || '상대방'}</Text>
          </View>
        )}
        {isImage ? (
          <TouchableOpacity
            onLongPress={onLongPress}
            onContextMenu={(e) => { e.preventDefault(); onLongPress(); }}
            delayLongPress={300}
            onPressIn={startCustomLongPress}
            onPressOut={cancelCustomLongPress}
            onPress={() => setImageViewerMsg(message)}
            activeOpacity={0.9}
            style={{ borderRadius: 8, overflow: 'hidden' }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <EImage
              source={{ uri: message.imageUrl }}
              style={styles.imageMessage}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
            />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onLongPress={onLongPress}
            onContextMenu={(e) => { e.preventDefault(); onLongPress(); }}
            delayLongPress={300}
            onPressIn={startCustomLongPress}
            onPressOut={cancelCustomLongPress}
            onPress={() => { cancelCustomLongPress(); if (linkMatch) openLink(); else if (isLong) setExpanded((e) => !e); }}
            activeOpacity={0.8}
            style={[styles.bubble, isMe ? styles.meBubble : styles.otherBubble]}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            {message.replyToId && (
              <TouchableOpacity onPress={() => {
                const yIndex = messages.findIndex(m => m.id === message.replyToId);
                if (yIndex >= 0) {
                  // 원본으로 스크롤 이동하고, 입력창 위에 되돌아가기 배너 노출
                  scrollRef.current?.scrollTo({ y: Math.max(0, yIndex * 60), animated: true });
                  const prev = display;
                  setReturnToReply({ id: message.id, preview: prev.slice(0, 50) });
                }
              }} style={{ marginBottom: 4 }}>
                <Text style={{ fontSize: 11, color: '#555' }} numberOfLines={1}>↩ {(() => {
                  const o = messages.find(m => m.id === message.replyToId);
                  if (!o) return '[사진]';
                  if (o.imageUrl) return '[사진]';
                  return o.content || '[사진]';
                })()}</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.bubbleText}>{display}</Text>
            {linkMatch && (
              <View style={styles.linkPreviewBox}>
                <Text style={styles.linkPreviewTitle}>{meta?.title || '링크 미리보기'}</Text>
                <Text style={styles.linkPreviewUrl} numberOfLines={1}>{meta?.url || linkMatch[0]}</Text>
              </View>
            )}
            {/* 수동 메뉴 버튼 제거 */}
          </TouchableOpacity>
        )}
        {showQuick && (
          <View style={[styles.quickRow, isMe ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
            <TouchableOpacity style={styles.quickBtn} onPress={() => { roomsStore.toggleReaction(String(id), message.id, '❤️', (firebaseAuth.currentUser?.uid || 'anonymous-user')); setShowQuick(false); }}>
              <Text style={styles.quickText}>❤️ 공감</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickBtn} onPress={() => { const origin = message; setReplyTo({ id: origin.id, preview: (origin.content || (origin.imageUrl ? '[이미지]' : '')).slice(0,50) }); setShowQuick(false); }}>
              <Text style={styles.quickText}>↩ 답장</Text>
            </TouchableOpacity>
          </View>
        )}
        {/* 아래 메타 정보: 시간 / 공감 */}
        {/* 말풍선 아래 한 줄: 내 메시지(오른쪽 정렬, 시간 맨오른쪽), 상대 메시지(왼쪽 정렬, 시간 먼저) */}
        <View style={[styles.metaRow, isMe ? styles.metaRight : styles.metaLeft]}>
          {isMe ? (
            <>
              {/* 내 메시지: 공감 → 시간(맨오른쪽) */}
              {message.reactionsCount && Object.keys(message.reactionsCount).length > 0 && (
                <View style={styles.reactionsRow}>
                  {Object.entries(message.reactionsCount).filter(([,cnt]) => (cnt as number) > 0).map(([emoji, cnt]) => (
                    <View key={emoji} style={styles.reactionPill}>
                      <Text style={styles.reactionEmoji}>{emoji}</Text>
                      <Text style={styles.reactionCount}>{String(cnt)}</Text>
                    </View>
                  ))}
                  <TouchableOpacity style={styles.viewerBtn} onPress={() => setViewReactionsFor(message.id)}>
                    <View style={styles.viewerBtnIcon}>
                      <Text style={styles.viewerBtnGlyph}>🧑</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              )}
              <Text style={[styles.timeText, { marginLeft: 6 }]}>{new Date(message.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</Text>
            </>
          ) : (
            <>
              {/* 상대 메시지: 시간 → 공감 */}
              <Text style={styles.timeText}>{new Date(message.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</Text>
              {message.reactionsCount && Object.keys(message.reactionsCount).length > 0 && (
                <View style={[styles.reactionsRow, { marginLeft: 6 }]}>
                  {Object.entries(message.reactionsCount).filter(([,cnt]) => (cnt as number) > 0).map(([emoji, cnt]) => (
                    <View key={emoji} style={styles.reactionPill}>
                      <Text style={styles.reactionEmoji}>{emoji}</Text>
                      <Text style={styles.reactionCount}>{String(cnt)}</Text>
                    </View>
                  ))}
                  <TouchableOpacity style={styles.viewerBtn} onPress={() => setViewReactionsFor(message.id)}>
                    <View style={styles.viewerBtnIcon}>
                      <Text style={styles.viewerBtnGlyph}>🧑</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </View>
      </View>
    );
  });

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemedView style={styles.container}>
        {/* 방 제목 탭 */}
        <View style={styles.roomTitleBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.roomTitleText} numberOfLines={1}>
              {currentRoom?.title || roomTitle}
            </Text>
          </View>
          <TouchableOpacity style={styles.participantsBadge} onPress={() => setShowParticipants(true)}>
            <Text style={styles.participantsText}>{participants?.length || 1}</Text>
          </TouchableOpacity>
          <View style={styles.roomTitleRight}>
            <TouchableOpacity style={styles.roomIconBtn} onPress={() => Alert.alert('공지', '공지글 보기/작성은 추후 연결됩니다.') }>
              <Text style={{ color: '#FFD700' }}>📢</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.roomIconBtn} onPress={() => Alert.alert('방 설정', '이 대화방 전용 설정 화면은 추후 연결됩니다.') }>
              <Text style={{ color: '#FFD700' }}>⚙️</Text>
            </TouchableOpacity>
            <View style={styles.roomMeAvatar}>
              {currentProfile?.avatar ? (
                <Image source={{ uri: currentProfile.avatar }} style={{ width: 22, height: 22, borderRadius: 11 }} />
              ) : (
                <Text style={{ color: '#EEE', fontSize: 12 }}>👤</Text>
              )}
            </View>
          </View>
        </View>

        {/* TTL 디지털 시계 (TTL 방일 때만) */}
        {type === 'ttl' && ttlRemainingMs != null && (
          <View style={styles.ttlClockContainer}>
            <Text style={[styles.ttlClockText, ttlRemainingMs <= 24*60*60*1000 ? styles.ttlRed : styles.ttlBlue]}>
              {formatTtl(ttlRemainingMs)}
            </Text>
          </View>
        )}

        {/* 본문: 메시지 영역 (좌/우 버블은 추후 스토어 연결 시 반영) */}
        <ScrollView style={styles.messages} contentContainerStyle={styles.messagesContent} ref={scrollRef}>
          {messages.length === 0 ? (
            <View style={styles.placeholderBox}>
              <ThemedText style={styles.placeholderText}>메시지를 입력해 대화를 시작하세요</ThemedText>
            </View>
          ) : (
            groupByDate(messages).map((group) => (
              <View key={group.date}>
                <View style={styles.dateDividerWrap}>
                  <Text style={styles.dateDividerText}>{group.date}</Text>
                </View>
                {group.items.map((m) => (
                  <MessageBubble key={m.id} message={m} isMe={m.senderId === (firebaseAuth.currentUser?.uid || 'anonymous-user')} onAction={handleMessageAction} />
                ))}
              </View>
            ))
          )}
        </ScrollView>

        {/* 커스텀 컨텍스트 메뉴 (웹/안드로이드 공용) */}
        {menuOpenFor && (
          <View style={styles.contextMenuOverlay} pointerEvents="auto">
            <View style={styles.contextMenu}>
              {/* 반응 라인 */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10 }}>
                {[
                  { label: '하트', emoji: '❤️' },
                  { label: '공감', emoji: '✅' },
                  { label: '체크', emoji: '✔️' },
                  { label: '반대', emoji: '❌' },
                  { label: '우울', emoji: '😔' },
                  { label: '화남', emoji: '😠' },
                ].map((r) => (
                  <TouchableOpacity key={r.emoji} onPress={() => { roomsStore.toggleReaction(String(id), menuOpenFor!, r.emoji, 'current-user'); setMenuOpenFor(null); }}>
                    <Text style={{ fontSize: 20 }}>{r.emoji}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {([
                { label: '답장', act: 'reply' },
                { label: '전달', act: 'forward' },
                { label: '나에게', act: 'toMe' },
                { label: '공지', act: 'notice' },
                { label: '삭제', act: 'delete' },
                { label: '가리기', act: 'hide' },
              ] as { label: string; act: BubbleAction }[]).map((item) => (
                <TouchableOpacity key={item.act} style={styles.contextMenuItem} onPress={() => { handleMessageAction(item.act, menuOpenFor!); setMenuOpenFor(null); }}>
                  <Text style={styles.contextMenuText}>{item.label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.contextMenuItem, { borderTopWidth: 1, borderTopColor: '#222' }]} onPress={() => setMenuOpenFor(null)}>
                <Text style={[styles.contextMenuText, { color: '#999' }]}>닫기</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* 이미지 전체보기 뷰어 */}
        {imageViewerMsg && (
          <View style={styles.imageViewerOverlay} pointerEvents="auto">
            <View style={styles.ivTopBar}>
              <TouchableOpacity onPress={() => setImageViewerMsg(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={styles.ivTopBack}>←</Text>
              </TouchableOpacity>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.ivSender}>{getSenderName(imageViewerMsg.senderId)}</Text>
                <Text style={styles.ivTime}>{formatTime(imageViewerMsg.createdAt)}</Text>
              </View>
              <TouchableOpacity onPress={() => setImageViewerMsg(null)}>
                <Text style={styles.ivClose}>닫기</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }} maximumZoomScale={3} minimumZoomScale={1} contentContainerStyle={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <EImage source={{ uri: imageViewerMsg.imageUrl }} style={{ width: '100%', height: '100%' }} contentFit="contain" transition={200} />
            </ScrollView>
            <View style={styles.ivBottomBar}>
              <TouchableOpacity style={styles.ivAction} onPress={() => handleSaveImage(imageViewerMsg.imageUrl)}>
                <Text style={styles.ivIcon}>⬇️</Text>
                <Text style={styles.ivLabel}>저장</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ivAction} onPress={() => handleShareImage(imageViewerMsg.imageUrl)}>
                <Text style={styles.ivIcon}>⤴️</Text>
                <Text style={styles.ivLabel}>보내기</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ivAction} onPress={() => handleDeleteImage(imageViewerMsg)}>
                <Text style={styles.ivIcon}>🗑️</Text>
                <Text style={styles.ivLabel}>삭제</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ivAction} onPress={() => Alert.alert('알림', '사진 꾸미기는 추후 제공됩니다.') }>
                <Text style={styles.ivIcon}>✨</Text>
                <Text style={styles.ivLabel}>꾸미기</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ivAction} onPress={() => handleMoreInfo(imageViewerMsg)}>
                <Text style={styles.ivIcon}>⋯</Text>
                <Text style={styles.ivLabel}>더보기</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* 참가자 리스트 모달 */}
        {showParticipants && (() => {
          const profilesMap = useChatProfileStore.getState().profiles as Record<string, any>;
          const list = (participants && participants.length > 0 ? participants : [firebaseAuth.currentUser?.uid || 'me']).map((uid) => ({ uid, p: profilesMap[uid] }));
          return (
            <View style={styles.contextMenuOverlay} pointerEvents="auto">
              <View style={styles.participantsCard}>
                <Text style={styles.viewerTitle}>참가자 ({list.length})</Text>
                {list.map(({ uid, p }) => (
                  <View key={uid} style={styles.viewerUserRow}>
                    <View style={styles.viewerAvatarWrap}>
                      {p?.avatar ? (
                        <Image source={{ uri: p.avatar }} style={styles.viewerAvatar} />
                      ) : (
                        <Text style={{ fontSize: 16 }}>👤</Text>
                      )}
                    </View>
                    <Text style={styles.viewerName}>{p?.displayName || uid}</Text>
                  </View>
                ))}
                <TouchableOpacity style={[styles.contextMenuItem, { borderTopWidth: 1, borderTopColor: '#222' }]} onPress={() => setShowParticipants(false)}>
                  <Text style={[styles.contextMenuText, { color: '#999', textAlign: 'center' }]}>닫기</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })()}

        {/* 공감자 보기 모달 */}
        {viewReactionsFor && (() => {
          const msg = messages.find(m => m.id === viewReactionsFor);
          const byUser = (msg?.reactionsByUser || {}) as Record<string,string>;
          const emojiToUsers: Record<string, string[]> = {};
          Object.entries(byUser).forEach(([user, e]) => {
            (emojiToUsers[e] = emojiToUsers[e] || []).push(user);
          });
          const entries = Object.entries(emojiToUsers);
          const profilesMap = useChatProfileStore.getState().profiles as Record<string, any>;
          return (
            <View style={styles.contextMenuOverlay} pointerEvents="auto">
              <View style={styles.viewerCard}>
                <Text style={styles.viewerTitle}>공감한 사람</Text>
                {entries.length === 0 ? (
                  <Text style={styles.viewerEmpty}>표시할 공감이 없습니다.</Text>
                ) : (
                  entries.map(([emoji, users]) => (
                    <View key={emoji} style={{ paddingVertical: 6 }}>
                      <View style={styles.viewerRow}>
                        <Text style={styles.viewerEmoji}>{emoji}</Text>
                        <Text style={[styles.viewerUsers, { fontWeight: '700' }]}>{`x ${users.length}`}</Text>
                      </View>
                      {users.map((uid) => {
                        const p = profilesMap[uid];
                        return (
                          <View key={uid} style={styles.viewerUserRow}>
                            <View style={styles.viewerAvatarWrap}>
                              {p?.avatar ? (
                                <Image source={{ uri: p.avatar }} style={styles.viewerAvatar} />
                              ) : (
                                <Text style={{ fontSize: 16 }}>👤</Text>
                              )}
                            </View>
                            <Text style={styles.viewerName}>{p?.displayName || uid}</Text>
                          </View>
                        );
                      })}
                    </View>
                  ))
                )}
                <TouchableOpacity style={[styles.contextMenuItem, { borderTopWidth: 1, borderTopColor: '#222' }]} onPress={() => setViewReactionsFor(null)}>
                  <Text style={[styles.contextMenuText, { color: '#999', textAlign: 'center' }]}>닫기</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })()}

        {/* 하단: 입력창 (채팅 메인과 동일 컨벤션) */}
        <View style={styles.inputContainer}>
          <View style={styles.inputInner}>
            {/* 답장으로 돌아가기 배너 */}
            {returnToReply && (
              <View style={styles.backBanner}>
                <TouchableOpacity onPress={() => {
                  const idx = messages.findIndex(m => m.id === returnToReply.id);
                  if (idx >= 0) scrollRef.current?.scrollTo({ y: Math.max(0, idx * 60), animated: true });
                  setReturnToReply(null);
                }}>
                  <Text style={styles.backBannerText}>↩ 답장으로 돌아가기</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setReturnToReply(null)} style={styles.backBannerClose}>
                  <Text style={styles.replyClose}>✕</Text>
                </TouchableOpacity>
              </View>
            )}
            {/* 답장 프리뷰 */}
            {replyTo && (
              <View style={styles.replyPreview}>
                <Text style={styles.replyLabel}>답장 대상</Text>
                <Text style={styles.replyText} numberOfLines={1}>{replyTo.preview}</Text>
                <TouchableOpacity onPress={() => setReplyTo(null)}>
                  <Text style={styles.replyClose}>✕</Text>
                </TouchableOpacity>
              </View>
            )}
            {/* 좌측 + 버튼 (원형, 골드) */}
            <TouchableOpacity style={styles.addButton} onPress={handlePlus}>
              <Text style={styles.addButtonText}>＋</Text>
            </TouchableOpacity>

            {/* 입력 필드 */}
            <TextInput
              style={styles.inputField}
              value={messageText}
              onChangeText={setMessageText}
              placeholder="메시지를 입력하세요..."
              placeholderTextColor="#666"
              multiline={false}
              numberOfLines={1}
              maxLength={1000}
              onSubmitEditing={handleSend}
              blurOnSubmit
              returnKeyType="send"
            />

            {/* 우측 전송 아이콘 (골드, -45도 회전, 배경없음) */}
            <TouchableOpacity onPress={handleSend} style={styles.sendButton} disabled={!messageText.trim()}>
              <IconSymbol
                size={20}
                name="paperplane.fill"
                color={messageText.trim() ? '#FFD700' : '#666666'}
                style={{ transform: [{ rotate: '-45deg' }] }}
              />
            </TouchableOpacity>
          </View>
        </View>
      </ThemedView>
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
  profileText: { fontSize: 20 },
  profileImagePlaceholder: { width: 36, height: 36, borderRadius: 18 },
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
  ttlClockContainer: { paddingHorizontal: 12, paddingTop: 8 },
  ttlClockText: { fontSize: 28, fontWeight: '800', letterSpacing: 2 },
  ttlRed: { color: '#FF3B30' },
  ttlBlue: { color: '#00A3FF' },
  messages: { flex: 1 },
  messagesContent: { padding: 12, flexGrow: 1, justifyContent: 'flex-end' },
  placeholderBox: { paddingVertical: 32, alignItems: 'center' },
  placeholderText: { color: '#B8B8B8' },
  dateDividerWrap: { alignItems: 'center', marginVertical: 8 },
  dateDividerText: { fontSize: 12, color: '#B8B8B8', backgroundColor: '#1A1A1A', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  msgRow: { flexDirection: 'column', alignItems: 'flex-start', marginVertical: 4 },
  meRow: { alignItems: 'flex-end' },
  otherRow: { alignItems: 'flex-start' },
  bubble: { maxWidth: '75%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14 },
  meBubble: { backgroundColor: '#D4AF37', borderTopRightRadius: 4, marginLeft: 12 },
  otherBubble: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 4, marginRight: 12 },
  bubbleText: { color: '#0C0C0C', fontSize: 14 },
  linkPreviewBox: { marginTop: 6, backgroundColor: '#F5F5F5', padding: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E0E0E0' },
  linkPreviewTitle: { color: '#333', fontSize: 11, fontWeight: '700', marginBottom: 2 },
  linkPreviewUrl: { color: '#007AFF', fontSize: 11 },
  imageMessage: { width: 200, height: 150, borderRadius: 8, marginTop: 6 },
  timeText: { color: '#666', fontSize: 10, marginHorizontal: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  metaLeft: { marginLeft: 12, alignSelf: 'flex-start' },
  metaRight: { marginRight: 12, alignSelf: 'flex-end' },
  timeRow: { marginTop: 2 },
  reactionsRow: { flexDirection: 'row', gap: 6 },
  reactionPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'transparent', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: '#4B2A7A' },
  reactionEmoji: { fontSize: 12, marginRight: 4 },
  reactionCount: { color: '#EDE7F6', fontSize: 12, fontWeight: '700' },
  metaDivider: { color: '#777', fontSize: 10 },
  viewerBtn: { backgroundColor: '#C9C6D9', width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  viewerBtnIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  viewerBtnGlyph: { fontSize: 12, color: '#111' },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  quickBtn: { backgroundColor: '#2A2A2A', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  quickText: { color: '#EEE', fontSize: 12 },
  viewerCard: { width: 260, backgroundColor: '#111', borderRadius: 12, borderWidth: 1, borderColor: '#333', overflow: 'hidden' },
  viewerTitle: { color: '#FFF', fontWeight: '700', padding: 12, borderBottomWidth: 1, borderBottomColor: '#222' },
  viewerEmpty: { color: '#AAA', padding: 12 },
  viewerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 10 },
  viewerEmoji: { fontSize: 16 },
  viewerUsers: { color: '#EEE', flexShrink: 1 },
  viewerUserRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 28, paddingVertical: 4 },
  viewerAvatarWrap: { width: 22, height: 22, borderRadius: 11, overflow: 'hidden', backgroundColor: '#333', alignItems: 'center', justifyContent: 'center' },
  viewerAvatar: { width: 22, height: 22, borderRadius: 11 },
  viewerName: { color: '#FFF' },
  inputContainer: { paddingHorizontal: 12, paddingBottom: 4, paddingTop: 2 },
  inputInner: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'transparent',
  },
  replyPreview: { position: 'absolute', left: 12, right: 12, bottom: 44, backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 },
  replyLabel: { color: '#D4AF37', fontSize: 10 },
  replyText: { color: '#EEE', flex: 1, fontSize: 12 },
  replyClose: { color: '#999', fontSize: 12 },
  backBanner: { position: 'absolute', left: 12, right: 12, bottom: 80, backgroundColor: '#111', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  backBannerText: { color: '#D4AF37', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  backBannerClose: { position: 'absolute', right: 8 },
  addButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  addButtonText: {
    color: '#0C0C0C',
    fontWeight: 'bold',
    fontSize: 16,
    lineHeight: 16,
  },
  inputField: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 13,
    color: '#F6F6F6',
    backgroundColor: '#1A1A1A',
    height: 36,
    marginRight: 6,
  },
  sendButton: { paddingHorizontal: 4, paddingVertical: 4 },
  moreBtn: { position: 'absolute', right: 6, top: 6, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  contextMenuOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  contextMenu: { width: 220, backgroundColor: '#111', borderRadius: 12, borderWidth: 1, borderColor: '#333', overflow: 'hidden' },
  contextMenuItem: { paddingVertical: 12, paddingHorizontal: 14 },
  contextMenuText: { color: '#EEE', fontSize: 14 },
  imageViewerOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.95)' },
  imageViewerClose: { position: 'absolute', top: 18, right: 18, zIndex: 2 },
  roomTitleBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#1F1F1F' },
  roomTitleText: { color: '#F6F6F6', fontSize: 16, fontWeight: '700' },
  participantsBadge: { marginLeft: 8, backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  participantsText: { color: '#FFD700', fontSize: 12, fontWeight: '700' },
  roomTitleRight: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', gap: 8 },
  roomIconBtn: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#2A2A2A', alignItems: 'center', justifyContent: 'center' },
  roomMeAvatar: { width: 24, height: 24, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#2A2A2A' },
  participantsCard: { width: 280, backgroundColor: '#111', borderRadius: 12, borderWidth: 1, borderColor: '#333', overflow: 'hidden' },
  ivTopBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 14, paddingBottom: 8 },
  ivTopBack: { color: '#FFD700', fontSize: 18 },
  ivSender: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  ivTime: { color: '#AAA', fontSize: 11, marginTop: 2 },
  ivClose: { color: '#FFD700', fontSize: 14, paddingHorizontal: 8, paddingVertical: 4 },
  ivBottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#222' },
  ivAction: { alignItems: 'center', gap: 4 },
  ivIcon: { color: '#FFD700', fontSize: 16 },
  ivLabel: { color: '#EEE', fontSize: 12 },
});


