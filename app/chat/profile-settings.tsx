import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { firebaseAuth } from '@/lib/firebase';
import { useChatProfileStore } from '@/src/features/chat/store/chat-profile.store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as EImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { getDownloadURL, getStorage, ref as storageRef, uploadBytes } from 'firebase/storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

export default function ChatProfileSettingsScreen() {
  const BLURHASH = 'L5H2EC=PM+yV0g-mq.wG9c010J}I';
  const { currentProfile, updateProfile, setStatus, setCustomStatus, setAvatar: setAvatarInStore, initialize } = useChatProfileStore();
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [customStatus, setCustomStatusText] = useState('');
  const [avatar, setAvatar] = useState<string | undefined>(undefined);
  const [selectedStatus, setSelectedStatus] = useState<'online' | 'idle' | 'dnd' | 'offline'>('online');
  const [isSaving, setIsSaving] = useState(false);
  type MediaItem = { uri: string; type: 'image' | 'video' | 'file'; public?: boolean };
  const [gallery, setGallery] = useState<MediaItem[]>([]);
  // v2 미리보기 상태 제거 (v3에서 재정의)
  // 갤러리 간소화: 옵션 제거
  const SHOW_GALLERY = true; // 갤러리 v3 활성화
  // New simple gallery v2
  // 갤러리 v3: 매우 단순한 4열 그리드 + 미리보기
  const [mediaV3, setMediaV3] = useState<string[]>([]);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [viewportH, setViewportH] = useState(0);
  const [canScroll, setCanScroll] = useState(false);

  const [authUid, setAuthUid] = useState<string | null>(firebaseAuth.currentUser?.uid ?? null);
  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth, (u) => setAuthUid(u?.uid ?? null));
    return () => unsub();
  }, []);
  const uid = useMemo(() => authUid || currentProfile?.userId || null, [authUid, currentProfile]);
  const galleryKey = useMemo(() => (uid ? `u:${uid}:chat.media.items` : 'chat.media.items'), [uid]);

  const detectType = (u: string): MediaItem['type'] => {
    if (!u) return 'file';
    const src = u.toLowerCase();
    if (src.startsWith('data:image/')) return 'image';
    if (src.startsWith('blob:')) return 'image';
    if (src.startsWith('file:')) {
      const base = src.split('?')[0];
      if (/\.(jpg|jpeg|png|gif|webp)$/.test(base)) return 'image';
      // 파일경로에 확장자 없으면 아바타/갤러리 선택일 가능성이 높으므로 이미지로 간주
      return 'image';
    }
    const lower = src.split('?')[0];
    if (/\.(jpg|jpeg|png|gif|webp)$/.test(lower)) return 'image';
    if (/\.(mp4|mov|avi|mkv|webm)$/.test(lower)) return 'video';
    return 'file';
  };

  useEffect(() => {
    // 스토어 초기화로 저장된 아바타/프로필 로드
    initialize();
    if (currentProfile) {
      setDisplayName(currentProfile.displayName);
      setBio(currentProfile.bio || '');
      setCustomStatusText(currentProfile.customStatus || '');
      setAvatar(currentProfile.avatar);
      setSelectedStatus(currentProfile.status);
      // 아바타가 있는데 갤러리에 항목이 없다면 미리보기 소스로 활용
      if (currentProfile.avatar && !currentProfile.avatar.startsWith('blob:')) {
        setMediaV3((prev) => {
          const set = new Set(prev);
          set.add(currentProfile.avatar!);
          return Array.from(set);
        });
      }
    }
  }, [currentProfile, initialize]);

  // 갤러리 로드 (이전 키 마이그레이션 포함)
  useEffect(() => {
    (async () => {
      try {
        const [rawNew, rawOld] = await Promise.all([
          AsyncStorage.getItem(galleryKey),
          AsyncStorage.getItem(uid ? `u:${uid}:chat.media.photos` : 'chat.media.photos'),
        ]);
        const acc: MediaItem[] = [];
        const loadArr = (raw?: string | null) => {
          if (!raw) return;
          try {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              arr.forEach((v: any) => {
                if (typeof v === 'string') acc.push({ uri: v, type: detectType(v), public: false });
                else if (v?.uri) acc.push({ uri: v.uri, type: v.type ?? detectType(v.uri), public: !!v.public });
              });
            }
          } catch {}
        };
        loadArr(rawNew); loadArr(rawOld);
        if (acc.length) {
          const uniq: Record<string, MediaItem> = {};
          acc.forEach(it => { uniq[it.uri] = it; });
        const items = Object.values(uniq);
          setGallery(items);
          setMediaV3(items.filter(x=>x.type==='image').map(x=>x.uri).filter(u => !u.startsWith('blob:')));
          // 저장 키 통일
          try { await AsyncStorage.setItem(galleryKey, JSON.stringify(items)); } catch {}
        }
      } catch {}
    })();
  }, [galleryKey]);

  // 원격 수집 제거: 완전 초기화 준비

  const handlePickAvatar = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        const uri = result.assets[0].uri;
        setAvatar(uri);
        try { setAvatarInStore(uri); } catch {}

        // 새 아바타를 Storage에 업로드하여 영구 URL 확보 후 갤러리에 반영
        try {
          const theUid = uid || firebaseAuth.currentUser?.uid || 'anonymous';
          const storage = getStorage();
          const path = `chatMedia/${theUid}/avatar_${Date.now()}.jpg`;
          const r = storageRef(storage, path);
          // 파일 바이트 로드
          const res = await fetch(uri);
          const buf = await res.arrayBuffer();
          await uploadBytes(r, new Uint8Array(buf));
          const dl = await getDownloadURL(r);

          // 갤러리/미리보기에 즉시 반영 (http URL)
          setMediaV3((prev) => {
            const set = new Set(prev);
            set.add(dl);
            return Array.from(set);
          });
          setGallery((prev) => {
            const items = [{ uri: dl, type: 'image', public: false }, ...prev];
            (async () => { try { await AsyncStorage.setItem(galleryKey, JSON.stringify(items)); } catch {} })();
            return items;
          });
        } catch {}
      }
    } catch (error) {
      Alert.alert('오류', '이미지 선택에 실패했습니다.');
    }
  };

  const handleSave = async () => {
    if (!displayName.trim()) {
      Alert.alert('오류', '채팅 대화명을 입력해주세요.');
      return;
    }

    if (isSaving) return; // 중복 저장 방지

    setIsSaving(true);

    try {
      // 프로필 업데이트
      updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        customStatus: customStatus.trim(),
        avatar,
      });

      // 상태 업데이트
      setStatus(selectedStatus);
      setCustomStatus(customStatus.trim());

      // 마지막 활동 시간 업데이트
      const { setLastActive } = useChatProfileStore.getState();
      setLastActive(Date.now());

      // 저장 후 채팅 메인으로 이동하며 설정창 닫기
      setTimeout(() => {
        router.replace('/chat/main');
      }, 150);
    } catch (error) {
      console.error('Profile save error:', error);
      Alert.alert('오류', '프로필 저장에 실패했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  const statusOptions = [
    { value: 'online', label: '온라인', color: '#4CAF50', icon: '🟢' },
    { value: 'idle', label: '자리비움', color: '#FF9800', icon: '🟡' },
    { value: 'dnd', label: '방해금지', color: '#F44336', icon: '🔴' },
    { value: 'offline', label: '오프라인', color: '#9E9E9E', icon: '⚫' },
  ] as const;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemedView style={styles.container}>
        <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <ThemedText style={styles.backButton}>←</ThemedText>
        </TouchableOpacity>
        <ThemedText style={styles.headerTitle}>채팅 프로필 설정</ThemedText>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={true}
        onLayout={(e) => setViewportH(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setCanScroll(h > viewportH + 2)}
      >
        {/* 프로필 사진 */}
        <View style={styles.avatarSection}>
          <TouchableOpacity style={styles.avatarContainer} onPress={handlePickAvatar}>
            {avatar ? (
              <Image 
                source={{ uri: avatar }} 
                style={styles.avatarImage}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <ThemedText style={styles.avatarText}>👤</ThemedText>
              </View>
            )}
            <View style={styles.avatarEdit}>
              <ThemedText style={styles.avatarEditText}>편집</ThemedText>
            </View>
          </TouchableOpacity>
        </View>

        {/* 채팅 대화명 */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>채팅 대화명</ThemedText>
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="채팅에서 사용할 대화명"
            placeholderTextColor="#666"
            maxLength={20}
          />
        </View>

        {/* 상태 */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>상태</ThemedText>
          <View style={styles.statusContainer}>
            {statusOptions.map((option) => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.statusOption,
                  selectedStatus === option.value && styles.activeStatusOption
                ]}
                onPress={() => setSelectedStatus(option.value)}
              >
                <ThemedText style={styles.statusIcon}>{option.icon}</ThemedText>
                <ThemedText style={[
                  styles.statusText,
                  selectedStatus === option.value && styles.activeStatusText
                ]}>
                  {option.label}
                </ThemedText>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* 커스텀 상태 */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>커스텀 상태</ThemedText>
          <TextInput
            style={styles.input}
            value={customStatus}
            onChangeText={setCustomStatusText}
            placeholder="상태 메시지를 입력하세요"
            placeholderTextColor="#666"
            maxLength={50}
          />
        </View>

        {/* 자기소개 */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>자기소개</ThemedText>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={bio}
            onChangeText={setBio}
            placeholder="자기소개를 입력하세요"
            placeholderTextColor="#666"
            multiline
            numberOfLines={3}
            maxLength={100}
          />
        </View>

        {/* 저장 버튼 */}
        <TouchableOpacity 
          style={[styles.saveButton, isSaving && styles.saveButtonDisabled]} 
          onPress={handleSave}
          disabled={isSaving}
        >
          <LinearGradient
            colors={isSaving ? ['#666', '#555'] : ['#D4AF37', '#B9972C']}
            style={styles.saveButtonGradient}
          >
            <ThemedText style={styles.saveButtonText}>
              {isSaving ? '저장 중...' : '저장'}
            </ThemedText>
          </LinearGradient>
        </TouchableOpacity>

        {/* 갤러리 옵션/메뉴 제거 */}

        {SHOW_GALLERY && (
        <View style={[styles.photoCard, { borderWidth: 0, paddingHorizontal: 0 }]}>
          {/* 제목 제거 */}
          <View style={[styles.gridWrap, { gap: 6 }]}>
            {mediaV3.map((u) => (
              <View key={u} style={[styles.gridItem, styles.gridItem4]}> 
                <TouchableOpacity onPress={() => { setPreviewUri(u); setPreviewOpen(true); }} disabled={!u || u.startsWith('blob:')}>
                  <EImage
                    source={{ uri: u }}
                    style={styles.gridImage}
                    contentFit="cover"
                    transition={200}
                    cachePolicy="memory-disk"
                  />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>
        )}

        {/* 상단 이동 버튼 */}
        {SHOW_GALLERY && canScroll && (
          <View style={styles.toTopWrap}>
            <TouchableOpacity style={styles.toTopBtn} onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}>
              <ThemedText style={styles.toTopText}>▲ GOLD TOP</ThemedText>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
      {/* 이미지 미리보기 모달 */}
          {SHOW_GALLERY && previewOpen && (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.9)', alignItems: 'center', justifyContent: 'center', zIndex: 9999, elevation: 9999 }} pointerEvents="auto">
          <TouchableOpacity style={{ position: 'absolute', top: 30, right: 20 }} onPress={() => setPreviewOpen(false)}>
            <ThemedText style={{ color: '#FFD700', fontSize: 18 }}>닫기</ThemedText>
          </TouchableOpacity>
          {previewUri && (
            <EImage source={{ uri: previewUri }} style={{ width: '100%', height: '90%' }} contentFit="contain" transition={200} />
          )}
        </View>
      )}
      </ThemedView>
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#D4AF37',
  },
  backButton: {
    fontSize: 24,
    color: '#D4AF37',
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#F6F6F6',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  contentContainer: {
    paddingBottom: 24,
  },
  avatarSection: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  avatarContainer: {
    alignItems: 'center',
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  avatarPlaceholder: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#D4AF37',
  },
  avatarText: {
    fontSize: 32,
  },
  avatarEdit: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: '#D4AF37',
    borderRadius: 12,
  },
  avatarEditText: {
    fontSize: 12,
    color: '#0C0C0C',
    fontWeight: '500',
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: '#F6F6F6',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#2A2A2A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    backgroundColor: '#1A1A1A',
    color: '#F6F6F6',
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    backgroundColor: '#1A1A1A',
  },
  activeStatusOption: {
    borderColor: '#D4AF37',
    backgroundColor: '#2A2A2A',
  },
  statusIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  statusText: {
    fontSize: 12,
    color: '#B8B8B8',
  },
  activeStatusText: {
    color: '#D4AF37',
    fontWeight: 'bold',
  },
  saveButton: {
    marginBottom: 32,
  },
  saveButtonGradient: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#0C0C0C',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  galleryHeader: { marginTop: 0 },
  galleryControlsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  controlGroup: { },
  groupLabel: { color: '#9BA1A6', fontSize: 12, marginBottom: 4 },
  segmentRow: { flexDirection: 'row', gap: 6 },
  sortBtn: { borderWidth: 1, borderColor: '#444', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  sortBtnActive: { borderColor: '#D4AF37', backgroundColor: 'rgba(212,175,55,0.12)' },
  sortBtnText: { color: '#9BA1A6', fontSize: 12 },
  sortBtnTextActive: { color: '#D4AF37', fontWeight: '700' },
  selectBtn: { borderWidth: 1, borderColor: '#444', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  selectBtnActive: { borderColor: '#D4AF37', backgroundColor: 'rgba(212,175,55,0.12)' },
  selectBtnText: { color: '#9BA1A6', fontSize: 12 },
  selectBtnTextActive: { color: '#D4AF37', fontWeight: '700' },
  bulkDeleteBtn: { borderWidth: 1, borderColor: '#D4AF37', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  bulkDeleteText: { color: '#D4AF37', fontWeight: '700' },
  photoCard: { borderWidth: 1, borderColor: '#D4AF37', borderRadius: 12, padding: 10, marginTop: 8 },
  photoCardTitle: { color: '#F6F6F6', fontWeight: '700', marginBottom: 8 },
  galleryWrap: { },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', width: '100%' },
  gridItem: { position: 'relative', borderRadius: 8, overflow: 'hidden' },
  gridItem2: { width: '50%', aspectRatio: 1 },
  gridItem3: { width: '33.333%', aspectRatio: 1 },
  gridItem4: { width: '25%', aspectRatio: 1 },
  galleryItem: { },
  galleryItemSelected: {
    borderColor: '#D4AF37',
  },
  galleryImage: { width: '100%', height: '100%' },
  gridImage: { width: '100%', height: '100%' },
  nonImageBox: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },
  nonImageIcon: { fontSize: 22, color: '#D4AF37' },
  deleteBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  deleteBadgeText: { color: '#FFD700', fontSize: 10, fontWeight: '700' },
  previewBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center' },
  previewBox: { width: '90%', height: '80%' },
  previewImage: { width: '100%', height: '100%' },
});
