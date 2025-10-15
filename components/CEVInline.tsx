import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

export default function CEVInline() {
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [chain, setChain] = useState('');
  const [contract, setContract] = useState('');
  const [website, setWebsite] = useState('');
  const [whitepaper, setWhitepaper] = useState('');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState('');
  const [telegram, setTelegram] = useState('');
  const [twitter, setTwitter] = useState('');
  const [github, setGithub] = useState('');
  const [discord, setDiscord] = useState('');
  const [facebook, setFacebook] = useState('');
  const [instagram, setInstagram] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [reddit, setReddit] = useState('');
  const [medium, setMedium] = useState('');
  const [youtube, setYoutube] = useState('');
  const [totalSupply, setTotalSupply] = useState('');
  const [decimals, setDecimals] = useState('18');
  const [tokenStandard, setTokenStandard] = useState('ERC-20');
  const [isMintable, setIsMintable] = useState(false);
  const [isBurnable, setIsBurnable] = useState(false);
  const [logoUrl, setLogoUrl] = useState('');
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const fileInputRef = useRef<any>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('No file selected');
  const [teamName, setTeamName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [country, setCountry] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');

  const [agreeAccuracy, setAgreeAccuracy] = useState(false);
  const [agreeCompliance, setAgreeCompliance] = useState(false);
  const [agreeNoIllegal, setAgreeNoIllegal] = useState(false);
  const [agreeTrademark, setAgreeTrademark] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);

  const [submissions, setSubmissions] = useState<any[]>([]);
  const [dashboard, setDashboard] = useState({ notices: 0, receipts: 0, correspondence: 0, rejections: 0, pending: 0 });

  useEffect(() => {
    const load = async () => {
      const key = 'cev_submissions';
      const existing = await AsyncStorage.getItem(key);
      const list = existing ? JSON.parse(existing) : [];
      setSubmissions(list);
      const notices = list.filter((x: any) => x.status === 'Notice').length;
      const receipts = list.length;
      const correspondence = list.filter((x: any) => x.status === 'NeedInfo' || x.status === 'InReview').length;
      const rejections = list.filter((x: any) => x.status === 'Rejected').length;
      const pending = list.filter((x: any) => x.status === 'Pending').length;
      setDashboard({ notices, receipts, correspondence, rejections, pending });
    };
    load();
  }, []);

  const onPickLogoWeb = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setLogoBase64(result);
      setSelectedFileName(file.name || '1 file selected');
    };
    reader.readAsDataURL(file);
  };

  const validate = (): string | null => {
    if (!symbol.trim()) return 'Symbol is required';
    if (!name.trim()) return 'Name is required';
    if (!chain.trim()) return 'Chain is required';
    if (!email.trim()) return 'Contact email is required';
    if (!teamName.trim()) return 'Team/Project name is required';
    if (!contactPerson.trim()) return 'Real-name contact person is required';
    if (!country.trim()) return 'Country is required';
    if (!description.trim() || description.trim().length < 30) return 'Description must be at least 30 characters';
    if (!agreeAccuracy || !agreeCompliance || !agreeNoIllegal || !agreeTrademark || !agreePrivacy) return 'All compliance checkboxes must be agreed to';
    if (Platform.OS === 'web') {
      if (!logoBase64 && !logoUrl.trim()) return 'Upload a logo or provide a logo URL';
    } else {
      if (!logoUrl.trim()) return 'Logo URL is required on mobile';
    }
    return null;
  };

  const submit = async () => {
    const err = validate();
    if (err) {
      Alert.alert('Invalid submission', err);
      return;
    }

    const payload = {
      id: `${symbol.toUpperCase()}-${Date.now()}`,
      createdAt: Date.now(),
      status: 'Pending',
      symbol: symbol.trim().toUpperCase(),
      name: name.trim(),
      chain: chain.trim(),
      contract: contract.trim(),
      website: website.trim(),
      whitepaper: whitepaper.trim(),
      description: description.trim(),
      email: email.trim(),
      contacts: { telegram: telegram.trim(), twitter: twitter.trim(), github: github.trim() },
      org: { teamName: teamName.trim(), contactPerson: contactPerson.trim(), country: country.trim(), company: company.trim(), phone: phone.trim() },
      token: { totalSupply: totalSupply.trim(), decimals: decimals.trim(), standard: tokenStandard.trim(), mintable: isMintable, burnable: isBurnable },
      logo: { url: logoUrl.trim(), base64: logoBase64 },
      agreements: { agreeAccuracy, agreeCompliance, agreeNoIllegal, agreeTrademark, agreePrivacy },
    };

    try {
      const key = 'cev_submissions';
      const existing = await AsyncStorage.getItem(key);
      const list = existing ? JSON.parse(existing) : [];
      list.push(payload);
      await AsyncStorage.setItem(key, JSON.stringify(list));
      setSubmissions(list);
      const notices = list.filter((x: any) => x.status === 'Notice').length;
      const receipts = list.length;
      const correspondence = list.filter((x: any) => x.status === 'NeedInfo' || x.status === 'InReview').length;
      const rejections = list.filter((x: any) => x.status === 'Rejected').length;
      const pending = list.filter((x: any) => x.status === 'Pending').length;
      setDashboard({ notices, receipts, correspondence, rejections, pending });
      Alert.alert('Submitted', 'Your request has been submitted (Pending).');
      setLogoBase64(null);
    } catch (e) {
      Alert.alert('Error', 'Failed to save your submission.');
    }
  };

  return (
    <ThemedView style={styles.wrap}>
      <ThemedText style={styles.title}>CEV - Submit your coin</ThemedText>
      {/* 진행 현황 헤더 (블랙 & 골드) */}
      <View style={styles.dashboard}>
        <View style={styles.dbItem}><ThemedText style={styles.dbNum}>{dashboard.notices}</ThemedText><ThemedText style={styles.dbLabel}>Notices</ThemedText></View>
        <View style={styles.dbItem}><ThemedText style={styles.dbNum}>{dashboard.receipts}</ThemedText><ThemedText style={styles.dbLabel}>Receipts</ThemedText></View>
        <View style={styles.dbItem}><ThemedText style={styles.dbNum}>{dashboard.correspondence}</ThemedText><ThemedText style={styles.dbLabel}>Correspondence</ThemedText></View>
        <View style={styles.dbItem}><ThemedText style={styles.dbNum}>{dashboard.rejections}</ThemedText><ThemedText style={styles.dbLabel}>Rejections</ThemedText></View>
        <View style={styles.dbItem}><ThemedText style={styles.dbNum}>{dashboard.pending}</ThemedText><ThemedText style={styles.dbLabel}>Pending Filings</ThemedText></View>
      </View>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={true} persistentScrollbar={true} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Required Section */}
        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>Required</ThemedText>
          <View style={styles.row}><ThemedText style={styles.label}>Symbol <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={symbol} onChangeText={setSymbol} placeholder="YOY" placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Name <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={name} onChangeText={setName} placeholder="YooY Land" placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Chain <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={chain} onChangeText={setChain} placeholder="Ethereum, BSC, etc." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Team / Project <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={teamName} onChangeText={setTeamName} placeholder="Your Team or Project name" placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Contact Person (Real name) <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={contactPerson} onChangeText={setContactPerson} placeholder="John Doe" placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Country <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={country} onChangeText={setCountry} placeholder="Korea, USA, ..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Contact Email <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={email} onChangeText={setEmail} placeholder="admin@project.io" placeholderTextColor="#666" keyboardType="email-address" style={styles.input}/></View>

          {Platform.OS === 'web' ? (
            <View style={styles.row}>
              <ThemedText style={styles.label}>Logo Upload (PNG/JPG) <ThemedText style={styles.req}>*</ThemedText></ThemedText>
              {/* @ts-ignore */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg"
                aria-label="Choose file"
                onChange={(e) => {
                  const file = e.target?.files?.[0];
                  if (file) onPickLogoWeb(file);
                  else setSelectedFileName('No file selected');
                }}
                style={{ display: 'none' }}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity style={styles.fileButton} onPress={() => fileInputRef.current?.click()}>
                  <ThemedText style={styles.fileButtonText}>Choose File</ThemedText>
                </TouchableOpacity>
                <ThemedText style={styles.fileName}>{selectedFileName}</ThemedText>
              </View>
              <ThemedText style={styles.hint}>{logoBase64 ? 'Logo selected' : 'Or provide URL below'}</ThemedText>
            </View>
          ) : null}
          <View style={styles.row}><ThemedText style={styles.label}>Logo URL <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={logoUrl} onChangeText={setLogoUrl} placeholder="https://.../logo.png" placeholderTextColor="#666" style={styles.input}/></View>

          <View style={styles.row}><ThemedText style={styles.label}>Project Description <ThemedText style={styles.req}>*</ThemedText></ThemedText><TextInput selectTextOnFocus value={description} onChangeText={setDescription} placeholder="Describe purpose, utilities, roadmap, audits, risks..." placeholderTextColor="#666" style={[styles.input, { height: 120 }]} multiline/></View>

          <ThemedText style={[styles.label, { marginTop: 10 }]}>Compliance & Acknowledgements <ThemedText style={styles.req}>*</ThemedText></ThemedText>
          <View style={styles.rowInline}>
            <TouchableOpacity style={[styles.checkbox, agreeAccuracy && styles.checkboxOn]} onPress={() => setAgreeAccuracy(v => !v)}><ThemedText style={styles.checkboxText}>{agreeAccuracy ? '✓' : ''}</ThemedText></TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>Information is accurate and up-to-date</ThemedText>
          </View>
          <View style={styles.rowInline}>
            <TouchableOpacity style={[styles.checkbox, agreeCompliance && styles.checkboxOn]} onPress={() => setAgreeCompliance(v => !v)}><ThemedText style={styles.checkboxText}>{agreeCompliance ? '✓' : ''}</ThemedText></TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>Complies with applicable laws/regulations</ThemedText>
          </View>
          <View style={styles.rowInline}>
            <TouchableOpacity style={[styles.checkbox, agreeNoIllegal && styles.checkboxOn]} onPress={() => setAgreeNoIllegal(v => !v)}><ThemedText style={styles.checkboxText}>{agreeNoIllegal ? '✓' : ''}</ThemedText></TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>No illegal, fraudulent, or misleading activity</ThemedText>
          </View>
          <View style={styles.rowInline}>
            <TouchableOpacity style={[styles.checkbox, agreeTrademark && styles.checkboxOn]} onPress={() => setAgreeTrademark(v => !v)}><ThemedText style={styles.checkboxText}>{agreeTrademark ? '✓' : ''}</ThemedText></TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>Has rights to use name/logo and no trademark infringement</ThemedText>
          </View>
          <View style={styles.rowInline}>
            <TouchableOpacity style={[styles.checkbox, agreePrivacy && styles.checkboxOn]} onPress={() => setAgreePrivacy(v => !v)}><ThemedText style={styles.checkboxText}>{agreePrivacy ? '✓' : ''}</ThemedText></TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>Agree to privacy policy and data processing</ThemedText>
          </View>
        </View>

        {/* Optional Section */}
        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>Optional</ThemedText>
          <View style={styles.row}><ThemedText style={styles.label}>Company / Legal Entity</ThemedText><TextInput selectTextOnFocus value={company} onChangeText={setCompany} placeholder="Registered company name" placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Phone</ThemedText><TextInput selectTextOnFocus value={phone} onChangeText={setPhone} placeholder="+82 10-0000-0000" placeholderTextColor="#666" keyboardType="phone-pad" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Contract</ThemedText><TextInput selectTextOnFocus value={contract} onChangeText={setContract} placeholder="0x..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Website</ThemedText><TextInput selectTextOnFocus value={website} onChangeText={setWebsite} placeholder="https://" placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Whitepaper URL</ThemedText><TextInput selectTextOnFocus value={whitepaper} onChangeText={setWhitepaper} placeholder="https://" placeholderTextColor="#666" style={styles.input}/></View>

          <View style={styles.row}><ThemedText style={styles.label}>Total Supply</ThemedText><TextInput value={totalSupply} onChangeText={setTotalSupply} placeholder="1000000000" placeholderTextColor="#666" keyboardType="numeric" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Decimals</ThemedText><TextInput value={decimals} onChangeText={setDecimals} placeholder="18" placeholderTextColor="#666" keyboardType="numeric" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Token Standard</ThemedText><TextInput value={tokenStandard} onChangeText={setTokenStandard} placeholder="ERC-20 / BEP-20" placeholderTextColor="#666" style={styles.input}/></View>

          <View style={[styles.row, styles.rowInline]}>
            <TouchableOpacity style={[styles.checkbox, isMintable && styles.checkboxOn]} onPress={() => setIsMintable(v => !v)}>
              <ThemedText style={styles.checkboxText}>{isMintable ? '✓' : ''}</ThemedText>
            </TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>Mintable</ThemedText>
            <View style={{ width: 16 }} />
            <TouchableOpacity style={[styles.checkbox, isBurnable && styles.checkboxOn]} onPress={() => setIsBurnable(v => !v)}>
              <ThemedText style={styles.checkboxText}>{isBurnable ? '✓' : ''}</ThemedText>
            </TouchableOpacity>
            <ThemedText style={styles.checkboxLabel}>Burnable</ThemedText>
          </View>

          <View style={styles.row}><ThemedText style={styles.label}>Telegram</ThemedText><TextInput selectTextOnFocus value={telegram} onChangeText={setTelegram} placeholder="https://t.me/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Twitter/X</ThemedText><TextInput selectTextOnFocus value={twitter} onChangeText={setTwitter} placeholder="https://x.com/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>GitHub</ThemedText><TextInput selectTextOnFocus value={github} onChangeText={setGithub} placeholder="https://github.com/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Discord</ThemedText><TextInput selectTextOnFocus value={discord} onChangeText={setDiscord} placeholder="https://discord.gg/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Facebook</ThemedText><TextInput selectTextOnFocus value={facebook} onChangeText={setFacebook} placeholder="https://facebook.com/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Instagram</ThemedText><TextInput selectTextOnFocus value={instagram} onChangeText={setInstagram} placeholder="https://instagram.com/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>LinkedIn</ThemedText><TextInput selectTextOnFocus value={linkedin} onChangeText={setLinkedin} placeholder="https://linkedin.com/company/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Reddit</ThemedText><TextInput selectTextOnFocus value={reddit} onChangeText={setReddit} placeholder="https://reddit.com/r/..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>Medium</ThemedText><TextInput selectTextOnFocus value={medium} onChangeText={setMedium} placeholder="https://medium.com/@..." placeholderTextColor="#666" style={styles.input}/></View>
          <View style={styles.row}><ThemedText style={styles.label}>YouTube</ThemedText><TextInput selectTextOnFocus value={youtube} onChangeText={setYoutube} placeholder="https://youtube.com/@..." placeholderTextColor="#666" style={styles.input}/></View>
        </View>

        <TouchableOpacity style={styles.submit} onPress={submit}><ThemedText style={styles.submitText}>Submit</ThemedText></TouchableOpacity>

        {submissions.length > 0 && (
          <View style={{ marginTop: 16 }}>
            <ThemedText style={styles.subTitle}>Submissions</ThemedText>
            {submissions.map((s) => (
              <View key={s.id} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <ThemedText style={styles.itemTitle}>{s.symbol} · {s.name}</ThemedText>
                  <ThemedText style={styles.itemMeta}>{new Date(s.createdAt).toLocaleString()}</ThemedText>
                </View>
                <View style={[styles.badge, s.status === 'Pending' ? styles.badgePending : s.status === 'Rejected' ? styles.badgeRejected : styles.badgeDefault]}>
                  <ThemedText style={styles.badgeText}>{s.status}</ThemedText>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, width: '100%', padding: 16 },
  title: { color: '#FFF', fontWeight: '700', marginBottom: 8, fontSize: 12 },
  subTitle: { color: '#FFF', fontWeight: '700', marginBottom: 8, marginTop: 8 },
  row: { marginBottom: 10 },
  rowInline: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  label: { color: '#FFF', marginBottom: 6 },
  req: { color: '#FFD700', fontWeight: '700' },
  section: { borderWidth: 1, borderColor: '#1A1A1A', borderRadius: 8, padding: 12, marginBottom: 12, backgroundColor: '#0E0E0E' },
  sectionTitle: { color: '#FFD700', fontWeight: '800', marginBottom: 8, fontSize: 12 },
  input: { backgroundColor: '#1A1A1A', color: '#FFF', borderWidth: 1, borderColor: '#333', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  hint: { color: '#AAA', fontSize: 12, marginTop: 6 },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: '#555', borderRadius: 4, alignItems: 'center', justifyContent: 'center', marginRight: 8, backgroundColor: 'transparent' },
  checkboxOn: { backgroundColor: '#FFD700', borderColor: '#FFD700' },
  checkboxText: { color: '#000', fontWeight: '700' },
  checkboxLabel: { color: '#FFF' },
  submit: { backgroundColor: '#FFD700', paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 6 },
  submitText: { color: '#000', fontWeight: '700' },
  dashboard: { width: '100%', flexDirection: 'row', alignItems: 'center', backgroundColor: '#0A0A0A', borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, marginBottom: 10, justifyContent: 'space-between' },
  dbItem: { flex: 1, alignItems: 'center', minWidth: 56 },
  dbNum: { color: '#00E5FF', fontWeight: '800', fontSize: 16 },
  dbLabel: { color: '#EEE', fontSize: 9 },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1A1A1A' },
  itemTitle: { color: '#FFF', fontWeight: '700' },
  itemMeta: { color: '#888', fontSize: 12 },
  badge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, marginLeft: 10 },
  badgeText: { color: '#000', fontWeight: '700' },
  badgePending: { backgroundColor: '#FFD700' },
  badgeRejected: { backgroundColor: '#FF5C5C' },
  badgeDefault: { backgroundColor: '#AAA' },
});


