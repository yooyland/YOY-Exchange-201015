import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

export default function AdminCEVInline() {
  const items = [
    { id: '1', symbol: 'YOY', name: 'YooY Land', status: 'Pending' },
  ];
  return (
    <ThemedView style={styles.wrap}>
      <ThemedText style={styles.title}>A-CEV - Review submissions</ThemedText>
      {items.map(it => (
        <View key={it.id} style={styles.row}>
          <ThemedText style={styles.symbol}>{it.symbol}</ThemedText>
          <ThemedText style={styles.name}>{it.name}</ThemedText>
          <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
            <TouchableOpacity style={styles.approve}><ThemedText style={styles.approveText}>Approve</ThemedText></TouchableOpacity>
            <TouchableOpacity style={styles.reject}><ThemedText style={styles.rejectText}>Reject</ThemedText></TouchableOpacity>
          </View>
        </View>
      ))}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16 },
  title: { color: '#FFF', fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1A1A1A' },
  symbol: { color: '#FFD700', fontWeight: '700', width: 60 },
  name: { color: '#FFF', flex: 1 },
  approve: { backgroundColor: '#1F7A1F', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, marginRight: 8 },
  approveText: { color: '#FFF', fontWeight: '700' },
  reject: { backgroundColor: '#7A1F1F', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  rejectText: { color: '#FFF', fontWeight: '700' },
});


