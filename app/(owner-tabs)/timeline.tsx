import React, { useState, useCallback } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, TextInput, Platform, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQuery, useMutation } from '@tanstack/react-query';
import Colors from '@/constants/colors';
import { queryClient, apiRequest } from '@/lib/query-client';

interface BasicHome {
  id: string;
  address: string;
  lot_or_job_id: string;
  notes: string;
  entry_count: number;
  created_at: string;
}

interface BasicEntry {
  id: string;
  home_id: string;
  entry_date: string;
  note: string;
  created_at: string;
}

interface HomeDetail extends BasicHome {
  entries: BasicEntry[];
}

function HomeCard({ home, onPress, onDelete }: { home: BasicHome; onPress: () => void; onDelete: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.homeCard, pressed && styles.homeCardPressed]} testID="basic-home-card">
      <View style={styles.homeHeader}>
        <View style={styles.homeIconWrap}>
          <Ionicons name="home-outline" size={18} color={Colors.light.accent} />
        </View>
        <View style={styles.homeInfo}>
          <Text style={styles.homeName} numberOfLines={1}>{home.address}</Text>
          {home.lot_or_job_id ? <Text style={styles.homeLot} numberOfLines={1}>{home.lot_or_job_id}</Text> : null}
        </View>
        <View style={styles.entryBadge}>
          <Text style={styles.entryBadgeText}>{parseInt(String(home.entry_count)) || 0}</Text>
        </View>
        <Pressable onPress={onDelete} hitSlop={12} style={styles.deleteBtn}>
          <Ionicons name="trash-outline" size={16} color={Colors.light.textTertiary} />
        </Pressable>
      </View>
      {home.notes ? <Text style={styles.homeNotes} numberOfLines={2}>{home.notes}</Text> : null}
    </Pressable>
  );
}

function HomeDetailModal({ homeId, visible, onClose }: { homeId: string | null; visible: boolean; onClose: () => void }) {
  const [newNote, setNewNote] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [editingEntry, setEditingEntry] = useState<BasicEntry | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editDate, setEditDate] = useState('');

  const homeQuery = useQuery<HomeDetail>({
    queryKey: ['/api/basic-timeline/homes', homeId],
    enabled: !!homeId && visible,
  });

  const addEntryMutation = useMutation({
    mutationFn: async (data: { home_id: string; entry_date: string; note: string }) => {
      const res = await apiRequest('POST', '/api/basic-timeline/entries', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes', homeId] });
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes'] });
      setNewNote('');
      setNewDate(new Date().toISOString().split('T')[0]);
    },
  });

  const updateEntryMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { entry_date?: string; note?: string } }) => {
      const res = await apiRequest('PUT', `/api/basic-timeline/entries/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes', homeId] });
      setEditingEntry(null);
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest('DELETE', `/api/basic-timeline/entries/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes', homeId] });
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes'] });
    },
  });

  const handleAdd = () => {
    if (!newNote.trim() || !homeId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    addEntryMutation.mutate({ home_id: homeId, entry_date: newDate, note: newNote.trim() });
  };

  const handleDeleteEntry = (entry: BasicEntry) => {
    Alert.alert('Delete Entry', 'Remove this timeline entry?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteEntryMutation.mutate(entry.id) },
    ]);
  };

  const handleEditSave = () => {
    if (!editingEntry || !editNote.trim()) return;
    updateEntryMutation.mutate({ id: editingEntry.id, data: { entry_date: editDate, note: editNote.trim() } });
  };

  const home = homeQuery.data;
  const entries = home?.entries || [];
  const insets = useSafeAreaInsets();

  const formatDate = (d: string) => {
    const date = new Date(d + 'T12:00:00');
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.modalContainer, { paddingTop: Platform.OS === 'web' ? 67 : insets.top }]}>
        <View style={styles.modalHeader}>
          <Pressable onPress={onClose} style={styles.modalClose}>
            <Ionicons name="close" size={22} color={Colors.light.text} />
          </Pressable>
          <View style={styles.modalTitleWrap}>
            <Text style={styles.modalTitle} numberOfLines={1}>{home?.address || 'Loading...'}</Text>
            {home?.lot_or_job_id ? <Text style={styles.modalSubtitle}>{home.lot_or_job_id}</Text> : null}
          </View>
          <View style={{ width: 36 }} />
        </View>

        <View style={styles.addEntryRow}>
          <TextInput
            style={styles.dateInput}
            value={newDate}
            onChangeText={setNewDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={Colors.light.textTertiary}
            keyboardType="numbers-and-punctuation"
          />
          <TextInput
            style={styles.noteInput}
            value={newNote}
            onChangeText={setNewNote}
            placeholder="Add a note or task..."
            placeholderTextColor={Colors.light.textTertiary}
            multiline
          />
          <Pressable
            onPress={handleAdd}
            disabled={!newNote.trim() || addEntryMutation.isPending}
            style={[styles.addEntryBtn, !newNote.trim() && styles.addEntryBtnDisabled]}
          >
            {addEntryMutation.isPending ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Ionicons name="add" size={20} color="#FFF" />
            )}
          </Pressable>
        </View>

        {homeQuery.isLoading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={Colors.light.accent} />
          </View>
        ) : (
          <FlatList
            data={entries}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <View style={styles.entryCard}>
                {editingEntry?.id === item.id ? (
                  <View style={styles.editEntryWrap}>
                    <TextInput
                      style={styles.editDateInput}
                      value={editDate}
                      onChangeText={setEditDate}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={Colors.light.textTertiary}
                    />
                    <TextInput
                      style={styles.editNoteInput}
                      value={editNote}
                      onChangeText={setEditNote}
                      placeholder="Note..."
                      placeholderTextColor={Colors.light.textTertiary}
                      multiline
                    />
                    <View style={styles.editActions}>
                      <Pressable onPress={() => setEditingEntry(null)} style={styles.editCancelBtn}>
                        <Ionicons name="close" size={18} color={Colors.light.textSecondary} />
                      </Pressable>
                      <Pressable onPress={handleEditSave} style={styles.editSaveBtn}>
                        <Ionicons name="checkmark" size={18} color="#FFF" />
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <>
                    <View style={styles.entryDateRow}>
                      <View style={styles.entryDot} />
                      <Text style={styles.entryDate}>{formatDate(item.entry_date)}</Text>
                      <View style={styles.entryActions}>
                        <Pressable
                          onPress={() => { setEditingEntry(item); setEditNote(item.note); setEditDate(item.entry_date); }}
                          hitSlop={8}
                        >
                          <Ionicons name="pencil-outline" size={14} color={Colors.light.textTertiary} />
                        </Pressable>
                        <Pressable onPress={() => handleDeleteEntry(item)} hitSlop={8}>
                          <Ionicons name="trash-outline" size={14} color={Colors.light.textTertiary} />
                        </Pressable>
                      </View>
                    </View>
                    <Text style={styles.entryNote}>{item.note}</Text>
                  </>
                )}
              </View>
            )}
            ItemSeparatorComponent={() => <View style={styles.entryLine} />}
            ListEmptyComponent={
              <View style={styles.emptyEntries}>
                <Ionicons name="document-text-outline" size={28} color={Colors.light.textTertiary} />
                <Text style={styles.emptyEntriesText}>No timeline entries yet</Text>
                <Text style={styles.emptyEntriesSubtext}>Add dates and notes above to build this home's timeline</Text>
              </View>
            }
          />
        )}
      </View>
    </Modal>
  );
}

export default function BasicTimelineScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const [showAdd, setShowAdd] = useState(false);
  const [newAddress, setNewAddress] = useState('');
  const [newLot, setNewLot] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [selectedHomeId, setSelectedHomeId] = useState<string | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);

  const homesQuery = useQuery<BasicHome[]>({
    queryKey: ['/api/basic-timeline/homes'],
  });

  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes'] });
    }, [])
  );

  const createMutation = useMutation({
    mutationFn: async (data: { address: string; lot_or_job_id: string; notes: string }) => {
      const res = await apiRequest('POST', '/api/basic-timeline/homes', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes'] });
      setNewAddress('');
      setNewLot('');
      setNewNotes('');
      setShowAdd(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest('DELETE', `/api/basic-timeline/homes/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/basic-timeline/homes'] });
    },
  });

  const homes = homesQuery.data || [];

  const handleAdd = () => {
    if (!newAddress.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    createMutation.mutate({ address: newAddress.trim(), lot_or_job_id: newLot.trim(), notes: newNotes.trim() });
  };

  const handleDelete = (home: BasicHome) => {
    Alert.alert('Remove Home', `Remove "${home.address}" and all its entries?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => deleteMutation.mutate(home.id) },
    ]);
  };

  const handleHomePress = (home: BasicHome) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedHomeId(home.id);
    setDetailVisible(true);
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={homes}
        keyExtractor={item => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.headerSection}>
            <View style={styles.header}>
              <View>
                <Text style={styles.title}>Timeline</Text>
                <Text style={styles.subtitle}>{homes.length} homes</Text>
              </View>
              <Pressable
                onPress={() => { setShowAdd(!showAdd); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                style={styles.addButton}
                testID="add-basic-home-btn"
              >
                <Ionicons name={showAdd ? 'close' : 'add'} size={22} color="#FFF" />
              </Pressable>
            </View>

            {showAdd ? (
              <View style={styles.addForm}>
                <Text style={styles.addFormTitle}>Add Home</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Street address"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newAddress}
                  onChangeText={setNewAddress}
                  autoFocus
                />
                <TextInput
                  style={styles.input}
                  placeholder="Lot / Job ID (optional)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newLot}
                  onChangeText={setNewLot}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Notes (optional)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newNotes}
                  onChangeText={setNewNotes}
                  multiline
                />
                <Pressable
                  onPress={handleAdd}
                  disabled={!newAddress.trim() || createMutation.isPending}
                  style={[styles.confirmBtn, !newAddress.trim() && styles.confirmBtnDisabled]}
                >
                  {createMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <Text style={styles.confirmBtnText}>Add Home</Text>
                  )}
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <HomeCard home={item} onPress={() => handleHomePress(item)} onDelete={() => handleDelete(item)} />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={
          !showAdd && !homesQuery.isLoading ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="home-outline" size={36} color={Colors.light.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>No Homes Yet</Text>
              <Text style={styles.emptySubtitle}>Tap + to add your first home and start tracking its timeline</Text>
            </View>
          ) : homesQuery.isLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={Colors.light.accent} />
            </View>
          ) : null
        }
      />

      <HomeDetailModal homeId={selectedHomeId} visible={detailVisible} onClose={() => setDetailVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.light.background },
  listContent: { paddingHorizontal: 20 },
  headerSection: { gap: 16, marginBottom: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 26, fontFamily: 'Inter_700Bold', color: Colors.light.text },
  subtitle: { fontSize: 14, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, marginTop: 4 },
  addButton: {
    width: 42, height: 42, borderRadius: 12,
    backgroundColor: Colors.light.accent, alignItems: 'center', justifyContent: 'center',
  },
  addForm: {
    backgroundColor: Colors.light.surface, borderRadius: 14, padding: 16, gap: 12,
    borderWidth: 1, borderColor: Colors.light.border,
  },
  addFormTitle: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  input: {
    backgroundColor: Colors.light.borderLight, borderRadius: 10, padding: 14,
    fontSize: 15, fontFamily: 'Inter_400Regular', color: Colors.light.text,
  },
  confirmBtn: {
    backgroundColor: Colors.light.accent, borderRadius: 10, paddingVertical: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  confirmBtnDisabled: { opacity: 0.5 },
  confirmBtnText: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: '#FFF' },
  homeCard: {
    backgroundColor: Colors.light.surface, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: Colors.light.border, gap: 8,
  },
  homeCardPressed: { backgroundColor: Colors.light.borderLight, transform: [{ scale: 0.98 }] },
  homeHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  homeIconWrap: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: Colors.light.accentLight, alignItems: 'center', justifyContent: 'center',
  },
  homeInfo: { flex: 1, gap: 2 },
  homeName: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  homeLot: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },
  entryBadge: {
    backgroundColor: Colors.light.accentLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  entryBadgeText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: Colors.light.accent },
  deleteBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  homeNotes: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, paddingLeft: 46 },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 10 },
  emptyIcon: {
    width: 64, height: 64, borderRadius: 18,
    backgroundColor: Colors.light.borderLight, alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  emptyTitle: { fontSize: 18, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  emptySubtitle: { fontSize: 13, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, textAlign: 'center', paddingHorizontal: 20, lineHeight: 19 },
  loadingWrap: { paddingVertical: 48, alignItems: 'center' },

  modalContainer: { flex: 1, backgroundColor: Colors.light.background },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.light.border, gap: 12,
  },
  modalClose: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.light.borderLight, alignItems: 'center', justifyContent: 'center' },
  modalTitleWrap: { flex: 1, alignItems: 'center' },
  modalTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  modalSubtitle: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },

  addEntryRow: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 20, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.light.border,
  },
  dateInput: {
    width: 100, backgroundColor: Colors.light.borderLight, borderRadius: 8, padding: 10,
    fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.text,
  },
  noteInput: {
    flex: 1, backgroundColor: Colors.light.borderLight, borderRadius: 8, padding: 10,
    fontSize: 14, fontFamily: 'Inter_400Regular', color: Colors.light.text, maxHeight: 80,
  },
  addEntryBtn: {
    width: 38, height: 38, borderRadius: 10,
    backgroundColor: Colors.light.accent, alignItems: 'center', justifyContent: 'center',
  },
  addEntryBtnDisabled: { opacity: 0.5 },

  entryCard: { paddingVertical: 10 },
  entryDateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  entryDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.light.accent },
  entryDate: { flex: 1, fontSize: 12, fontFamily: 'Inter_600SemiBold', color: Colors.light.accent },
  entryActions: { flexDirection: 'row', gap: 12 },
  entryNote: { fontSize: 14, fontFamily: 'Inter_400Regular', color: Colors.light.text, marginTop: 4, marginLeft: 16, lineHeight: 20 },
  entryLine: { height: 1, backgroundColor: Colors.light.borderLight, marginLeft: 16 },
  emptyEntries: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyEntriesText: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: Colors.light.textSecondary },
  emptyEntriesSubtext: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textTertiary, textAlign: 'center', paddingHorizontal: 30 },

  editEntryWrap: { gap: 8 },
  editDateInput: {
    backgroundColor: Colors.light.borderLight, borderRadius: 8, padding: 10,
    fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.text,
  },
  editNoteInput: {
    backgroundColor: Colors.light.borderLight, borderRadius: 8, padding: 10,
    fontSize: 14, fontFamily: 'Inter_400Regular', color: Colors.light.text,
  },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  editCancelBtn: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: Colors.light.borderLight, alignItems: 'center', justifyContent: 'center',
  },
  editSaveBtn: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: Colors.light.accent, alignItems: 'center', justifyContent: 'center',
  },
});
