import { ThemedText } from '@/components/themed-text';
import { resolveExplorerBase } from '@/config/explorers';
import { Transaction } from '@/contexts/TransactionContext';
// Avoid dependency: use web clipboard where available; native can be added later
import React from 'react';
import { Alert, Linking, Modal, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

type Props = {
  visible: boolean;
  tx: Transaction | null;
  onClose: () => void;
  onSaveMemo?: (id: string, memo: string) => void;
  memoDraft: string;
  setMemoDraft: (v: string) => void;
};

export default function TransactionDetailModal({ visible, tx, onClose, onSaveMemo, memoDraft, setMemoDraft }: Props) {
  if (!tx) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}> 
          <View style={styles.header}>
            <ThemedText style={styles.title}>Transaction Detail</ThemedText>
            <TouchableOpacity onPress={onClose}><ThemedText style={styles.close}>×</ThemedText></TouchableOpacity>
          </View>
           <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator>
            <Row k="Type" v={tx.type} oneLine onOpen={undefined} />
            <Row k="Amount" v={`${tx.amount} ${tx.currency}`} oneLine onOpen={undefined} />
            <StatusRow k="Status" v={tx.status} />
            <Row k="Time" v={new Date(tx.timestamp).toLocaleString()} />
            {!!(tx.gasUsed || tx.gasPrice) && (
              <Row k="Gas Used / Gas Fee" v={`${tx.gasUsed?.toLocaleString?.() || '-'} / ${(tx.gasUsed && tx.gasPrice) ? (tx.gasUsed * tx.gasPrice).toString() : '-'}`} />
            )}
            {!!tx.hash && (
              <Row
                k="Hash"
                v={tx.hash}
                mono
                oneLine
                onCopy={() => copyToClipboard(tx.hash!)}
                onOpen={() => tryOpen(explorerUrl(tx, 'tx'), tx)}
              />
            )}
            {!!tx.blockNumber && (
              <Row
                k="Block"
                v={`${tx.blockNumber}`}
                oneLine
                onCopy={() => copyToClipboard(String(tx.blockNumber))}
                onOpen={() => tryOpen(explorerUrl(tx, 'block'), tx)}
              />
            )}
            {!!tx.network && <Row k="Network" v={tx.network} />}
            {!!tx.from && (
              <RowAddr
                k="From"
                addr={tx.from}
                hash={undefined}
                onCopyAddr={() => copyToClipboard(tx.from!)}
                onOpenAddr={() => tryOpen(explorerUrl(tx, 'address', 'from'), tx)}
              />
            )}
            {!!tx.to && (
              <RowAddr
                k="To"
                addr={tx.to}
                hash={undefined}
                onCopyAddr={() => copyToClipboard(tx.to!)}
                onOpenAddr={() => tryOpen(explorerUrl(tx, 'address', 'to'), tx)}
              />
            )}
            <View style={{ height: 8 }} />
            <ThemedText style={styles.label}>Memo</ThemedText>
            <View style={styles.memoRow}>
              {onSaveMemo ? (
                <View style={{ width:'100%' }}>
                  <TextInput
                    style={styles.memoInput}
                    placeholder="Add a memo"
                    placeholderTextColor="#666"
                    value={memoDraft}
                    onChangeText={setMemoDraft}
                    multiline
                  />
                  <View style={{ flexDirection:'row', justifyContent:'flex-end', gap:8, marginTop:8 }}>
                    <TouchableOpacity style={[styles.actionBtn,{ backgroundColor:'#1E1E1E', borderColor:'#444' }]} onPress={onClose}><ThemedText style={[styles.actionText,{ color:'#fff' }]}>Cancel</ThemedText></TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={()=> onSaveMemo?.(tx.id, memoDraft)}><ThemedText style={styles.actionText}>Save</ThemedText></TouchableOpacity>
                  </View>
                </View>
              ) : (
                <ThemedText style={[styles.mono,{ flex: 1 }]} numberOfLines={3}>{tx.memo || ''}</ThemedText>
              )}
            </View>

            {/* 추가 블록 정보 */}
            <View style={{ height: 12 }} />
            <ThemedText style={styles.label}>Blockchain</ThemedText>
            {!!tx.blockTimestamp && (
              <Row k="Block Time" v={new Date(tx.blockTimestamp).toLocaleString()} />
            )}
            {!!tx.gasUsed && <Row k="Gas Used" v={tx.gasUsed.toLocaleString()} />}
            {!!tx.gasPrice && <Row k="Gas Price" v={`${tx.gasPrice}`} />}
            {!!tx.network && <Row k="Network" v={tx.network} />}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Row({ k, v, mono, oneLine, onCopy, onOpen }: { k: string; v: string; mono?: boolean; oneLine?: boolean; onCopy?: () => void; onOpen?: () => void }) {
  return (
    <View style={styles.row}>
      <ThemedText style={styles.key}>{k}</ThemedText>
      <TouchableOpacity style={{ flex: 1 }} disabled={!onOpen} onPress={onOpen}>
        <ThemedText style={[styles.value, mono && styles.mono]} numberOfLines={oneLine ? 1 : undefined} ellipsizeMode={oneLine ? 'middle' : 'tail'}>{v}</ThemedText>
      </TouchableOpacity>
      {onCopy && (
        <View style={styles.actions}>
          <TouchableOpacity style={styles.actionBtn} onPress={onCopy}><ThemedText style={styles.actionText}>복사</ThemedText></TouchableOpacity>
        </View>
      )}
    </View>
  );
}

function StatusRow({ k, v }: { k: string; v: string }) {
  const color = v === 'completed' ? '#4CAF50' : v === 'pending' ? '#FFA500' : '#F44336';
  return (
    <View style={styles.row}>
      <ThemedText style={styles.key}>{k}</ThemedText>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ paddingHorizontal:8, paddingVertical:2, borderRadius:999, backgroundColor: color + '22', borderWidth:1, borderColor: color }}>
          <ThemedText style={{ color, fontSize: 12, fontWeight:'700' }}>{v}</ThemedText>
        </View>
      </View>
    </View>
  );
}

function explorerUrl(tx: any, kind: 'tx'|'block'|'address', addrField: 'from'|'to'='from') {
  const base = resolveExplorerBase(tx.network);
  if (!base) return '';
  if (kind==='tx') return `${base}/tx/${tx.hash}`;
  if (kind==='block') return `${base}/block/${tx.blockNumber}`;
  if (kind==='address') return `${base}/address/${addrField==='from'?tx.from:tx.to}`;
  return '';
}

function tryOpen(url: string, tx?: Transaction) {
  // YOY 네트워크의 경우 외부 링크를 열지 않음
  if (tx && (tx.network === 'yoy' || tx.currency === 'YOY')) {
    Alert.alert('알림', 'YOY 네트워크는 아직 공개 익스플로러가 없습니다.');
    return;
  }
  
  if (url) {
    Linking.openURL(url).catch(()=>{});
  }
}

function copyToClipboard(text: string) {
  try {
    if (typeof navigator !== 'undefined' && (navigator as any).clipboard) {
      (navigator as any).clipboard.writeText(text).catch(()=>{});
    }
  } catch {}
}

const GOLD = '#FFD700';

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 520, backgroundColor: '#0B0B0B', borderRadius: 16, borderWidth: 2, borderColor: GOLD, overflow: 'hidden' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: GOLD },
  title: { color: '#FFD700', fontWeight: '800' },
  close: { color: '#FFFFFF', fontWeight: '900', fontSize: 18 },
  scroll: { maxHeight: 440 },
  content: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#191919' },
  key: { color: '#AAAAAA', width: 100, fontWeight: '700', fontSize: 12 },
  value: { color: '#FFFFFF', flex: 1, fontSize: 12, textAlign: 'right' },
  actions: { flexDirection: 'row' },
  actionBtn: { borderWidth: 1, borderColor: GOLD, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, backgroundColor: GOLD, minWidth: 32, alignItems:'center' },
  actionText: { color: '#000', fontWeight: '800', fontSize: 9 },
  mono: { fontFamily: 'monospace' as any },
  label: { color: '#AAAAAA', fontWeight: '700' },
  memoRow: { backgroundColor: '#111', borderWidth: 1, borderColor: '#222', borderRadius: 8, padding: 10, marginTop: 4 },
  memoInput: { color:'#fff', minHeight: 72, textAlignVertical:'top', padding:10, backgroundColor:'#0E0E0E', borderWidth:1, borderColor:'#333', borderRadius:8, fontSize: 12 },
});

function RowAddr({ k, addr, hash, onCopyAddr, onOpenAddr, onCopyHash, onOpenHash }: { k: string; addr: string; hash?: string; onCopyAddr: () => void; onOpenAddr: () => void; onCopyHash?: () => void; onOpenHash?: () => void }) {
  return (
    <View style={styles.row}> 
      <ThemedText style={styles.key}>{k}</ThemedText>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection:'row', alignItems:'center', gap:6 }}>
          <TouchableOpacity style={{ flex:1 }} onPress={onOpenAddr}>
            <ThemedText style={[styles.value, styles.mono]} numberOfLines={1} ellipsizeMode='middle'>{addr}</ThemedText>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={onCopyAddr}><ThemedText style={styles.actionText}>복사</ThemedText></TouchableOpacity>
        </View>
      </View>
    </View>
  );
}


