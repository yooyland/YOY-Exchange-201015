import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useKakaoRoomsStore } from '@/src/features/chat/store/kakao-rooms.store';
import { router, Stack } from 'expo-router';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function CreateRoomScreen() {
  const rooms = useKakaoRoomsStore();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'dm'|'group'|'secret'|'ttl'|'notice'>('group');
  const [ttlMinutes, setTtlMinutes] = useState('');

  const onCreate = () => {
    const name = title.trim();
    if (!name) {
      Alert.alert('오류', '방 제목을 입력해 주세요.');
      return;
    }
    const expiresAt = type === 'ttl' && Number(ttlMinutes) > 0
      ? Date.now() + Number(ttlMinutes) * 60 * 1000
      : undefined;

    const room = rooms.createRoom(name, ['current-user'], type, expiresAt);
    router.replace({ pathname: '/chat/room/[id]', params: { id: room.id, type: room.type } });
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemedView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>←</Text></TouchableOpacity>
          <ThemedText style={styles.title}>방 만들기</ThemedText>
          <View style={{ width: 24 }} />
        </View>

        <View style={styles.form}>
          <ThemedText style={styles.label}>방 제목</ThemedText>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="제목" placeholderTextColor="#777" />

          <ThemedText style={[styles.label,{ marginTop: 12 }]}>방 타입</ThemedText>
          <View style={styles.pills}>
            {(['group','dm','secret','ttl','notice'] as const).map((t) => (
              <TouchableOpacity key={t} style={[styles.pill, type===t && styles.pillActive]} onPress={() => setType(t)}>
                <Text style={[styles.pillText, type===t && styles.pillTextActive]}>{
                  t==='group'?'그룹': t==='dm'?'1:1': t==='secret'?'비밀': t==='ttl'?'TTL':'공지'
                }</Text>
              </TouchableOpacity>
            ))}
          </View>

          {type==='ttl' && (
            <>
              <ThemedText style={styles.label}>TTL(분)</ThemedText>
              <TextInput style={styles.input} value={ttlMinutes} onChangeText={setTtlMinutes} placeholder="예: 60" placeholderTextColor="#777" keyboardType="number-pad" />
            </>
          )}

          <TouchableOpacity style={styles.createBtn} onPress={onCreate}>
            <Text style={styles.createText}>만들기</Text>
          </TouchableOpacity>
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
    borderBottomWidth: 1, borderBottomColor: '#D4AF37'
  },
  back: { fontSize: 20, color: '#D4AF37', fontWeight: 'bold' },
  title: { fontSize: 16, fontWeight: 'bold', color: '#F6F6F6' },
  form: { padding: 16 },
  label: { color: '#F6F6F6', marginBottom: 6, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: '#F6F6F6', backgroundColor: '#1A1A1A' },
  pills: { flexDirection: 'row', gap: 8, marginBottom: 8, marginTop: 4 },
  pill: { borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  pillActive: { borderColor: '#FFD700', backgroundColor: '#2A2A2A' },
  pillText: { color: '#B8B8B8' },
  pillTextActive: { color: '#FFD700', fontWeight: '700' },
  createBtn: { marginTop: 16, backgroundColor: '#D4AF37', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  createText: { color: '#0C0C0C', fontWeight: '800' },
});















