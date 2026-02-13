import React, { useState, useEffect, useCallback } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, TextInput, Platform, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQuery, useMutation } from '@tanstack/react-query';
import Colors from '@/constants/colors';
import { queryClient, apiRequest } from '@/lib/query-client';

interface House {
  id: string;
  address: string;
  lot_or_job_id: string;
  county: string;
  start_date: string;
  status: string;
  template_id: string;
  template_name: string;
  task_count: number;
  done_count: number;
  notes: string;
}

interface Template {
  id: string;
  name: string;
  step_count: number;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  ACTIVE: { label: 'Active', color: Colors.light.accent, bg: Colors.light.accentLight },
  ON_HOLD: { label: 'On Hold', color: Colors.light.warning, bg: Colors.light.warningLight },
  CLOSED: { label: 'Closed', color: Colors.light.success, bg: Colors.light.successLight },
};

function HouseCard({ house, onPress, onDelete }: { house: House; onPress: () => void; onDelete: () => void }) {
  const statusCfg = STATUS_CONFIG[house.status] || STATUS_CONFIG.ACTIVE;
  const totalTasks = parseInt(String(house.task_count)) || 0;
  const doneTasks = parseInt(String(house.done_count)) || 0;
  const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.propertyCard, pressed && styles.propertyCardPressed]}
      testID="house-card"
    >
      <View style={styles.propertyHeader}>
        <View style={styles.propertyIconContainer}>
          <Ionicons name="home-outline" size={20} color={Colors.light.accent} />
        </View>
        <View style={styles.propertyInfo}>
          <Text style={styles.propertyName} numberOfLines={1}>{house.address}</Text>
          <Text style={styles.propertyAddress} numberOfLines={1}>
            {house.lot_or_job_id ? `${house.lot_or_job_id} | ` : ''}{house.county || 'No county'}
          </Text>
        </View>
        <Pressable onPress={onDelete} hitSlop={12} style={styles.deleteBtn} testID="delete-house-btn">
          <Ionicons name="trash-outline" size={16} color={Colors.light.textTertiary} />
        </Pressable>
      </View>

      <View style={styles.propertyMeta}>
        <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
          <View style={[styles.statusDot, { backgroundColor: statusCfg.color }]} />
          <Text style={[styles.statusText, { color: statusCfg.color }]}>{statusCfg.label}</Text>
        </View>
        <View style={styles.eventCount}>
          <Ionicons name="construct-outline" size={14} color={Colors.light.textTertiary} />
          <Text style={styles.eventCountText}>{totalTasks} tasks</Text>
        </View>
        {house.template_name ? (
          <View style={styles.templateBadge}>
            <Text style={styles.templateBadgeText} numberOfLines={1}>{house.template_name}</Text>
          </View>
        ) : null}
      </View>

      {totalTasks > 0 ? (
        <View style={styles.miniProgress}>
          <View style={styles.miniProgressBar}>
            <View style={[styles.miniProgressFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.miniProgressText}>{progress}%</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function TimelineListScreen() {
  const insets = useSafeAreaInsets();
  const [showAdd, setShowAdd] = useState(false);
  const [newAddress, setNewAddress] = useState('');
  const [newLot, setNewLot] = useState('');
  const [newCounty, setNewCounty] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDailyView, setShowDailyView] = useState(false);

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const housesQuery = useQuery<House[]>({
    queryKey: ['/api/timeline/houses'],
  });

  const templatesQuery = useQuery<Template[]>({
    queryKey: ['/api/timeline/templates'],
  });

  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
    }, [])
  );

  const seedMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('POST', '/api/timeline/seed');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
    },
  });

  const createHouseMutation = useMutation({
    mutationFn: async (data: { address: string; lot_or_job_id: string; county: string; start_date: string; template_id: string }) => {
      const res = await apiRequest('POST', '/api/timeline/houses', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
      setNewAddress('');
      setNewLot('');
      setNewCounty('');
      setNewStartDate('');
      setSelectedTemplateId('');
      setShowAdd(false);
    },
  });

  const deleteHouseMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest('DELETE', `/api/timeline/houses/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
    },
  });

  useEffect(() => {
    if (templatesQuery.data && templatesQuery.data.length > 0 && !selectedTemplateId) {
      setSelectedTemplateId(templatesQuery.data[0].id);
    }
  }, [templatesQuery.data, selectedTemplateId]);

  const houses = housesQuery.data || [];
  const templates = templatesQuery.data || [];

  const filteredHouses = searchQuery.trim()
    ? houses.filter(h =>
        h.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.county?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.lot_or_job_id?.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : houses;

  const handleAdd = () => {
    if (!newAddress.trim() || !selectedTemplateId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    createHouseMutation.mutate({
      address: newAddress.trim(),
      lot_or_job_id: newLot.trim(),
      county: newCounty.trim(),
      start_date: newStartDate.trim() || new Date().toISOString().split('T')[0],
      template_id: selectedTemplateId,
    });
  };

  const handleDelete = (house: House) => {
    Alert.alert(
      'Remove Property',
      `Remove "${house.address}" and all its tasks?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            deleteHouseMutation.mutate(house.id);
          },
        },
      ]
    );
  };

  const handleHousePress = (house: House) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: '/property/[id]', params: { id: house.id } });
  };

  const activeCount = houses.filter(h => h.status === 'ACTIVE').length;
  const onHoldCount = houses.filter(h => h.status === 'ON_HOLD').length;
  const closedCount = houses.filter(h => h.status === 'CLOSED').length;

  if (housesQuery.isLoading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color={Colors.light.accent} />
        <Text style={styles.loadingText}>Loading properties...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredHouses}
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
                <Text style={styles.subtitle}>{houses.length} properties</Text>
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  onPress={() => { router.push('/daily-view' as any); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                  style={styles.dailyViewBtn}
                  testID="daily-view-btn"
                >
                  <Ionicons name="calendar-outline" size={20} color={Colors.light.accent} />
                </Pressable>
                <Pressable
                  onPress={() => { setShowAdd(!showAdd); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                  style={styles.addButton}
                  testID="add-property-btn"
                >
                  <Ionicons name={showAdd ? 'close' : 'add'} size={22} color="#FFF" />
                </Pressable>
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={[styles.miniStat, { backgroundColor: Colors.light.accentLight }]}>
                <Text style={[styles.miniStatValue, { color: Colors.light.accent }]}>{activeCount}</Text>
                <Text style={styles.miniStatLabel}>Active</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: Colors.light.warningLight }]}>
                <Text style={[styles.miniStatValue, { color: Colors.light.warning }]}>{onHoldCount}</Text>
                <Text style={styles.miniStatLabel}>On Hold</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: Colors.light.successLight }]}>
                <Text style={[styles.miniStatValue, { color: Colors.light.success }]}>{closedCount}</Text>
                <Text style={styles.miniStatLabel}>Closed</Text>
              </View>
            </View>

            {houses.length === 0 && !showAdd ? (
              <Pressable
                onPress={() => seedMutation.mutate()}
                disabled={seedMutation.isPending}
                style={styles.seedButton}
                testID="seed-data-btn"
              >
                {seedMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <>
                    <Ionicons name="sparkles-outline" size={18} color="#FFF" />
                    <Text style={styles.seedButtonText}>Load Sample Data</Text>
                  </>
                )}
              </Pressable>
            ) : null}

            {showAdd ? (
              <View style={styles.addForm}>
                <Text style={styles.addFormTitle}>Add New Property</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Street address"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newAddress}
                  onChangeText={setNewAddress}
                  autoFocus
                  testID="address-input"
                />
                <View style={styles.inputRow}>
                  <TextInput
                    style={[styles.input, styles.inputHalf]}
                    placeholder="Lot/Job ID"
                    placeholderTextColor={Colors.light.textTertiary}
                    value={newLot}
                    onChangeText={setNewLot}
                  />
                  <TextInput
                    style={[styles.input, styles.inputHalf]}
                    placeholder="County"
                    placeholderTextColor={Colors.light.textTertiary}
                    value={newCounty}
                    onChangeText={setNewCounty}
                  />
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Start date (YYYY-MM-DD)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newStartDate}
                  onChangeText={setNewStartDate}
                  keyboardType="numbers-and-punctuation"
                />
                {templates.length > 0 ? (
                  <View style={styles.templatePicker}>
                    <Text style={styles.templatePickerLabel}>Template</Text>
                    {templates.map(t => (
                      <Pressable
                        key={t.id}
                        onPress={() => setSelectedTemplateId(t.id)}
                        style={[styles.templateOption, selectedTemplateId === t.id && styles.templateOptionSelected]}
                      >
                        <View style={[styles.radioOuter, selectedTemplateId === t.id && styles.radioOuterActive]}>
                          {selectedTemplateId === t.id ? <View style={styles.radioInner} /> : null}
                        </View>
                        <View style={styles.templateOptionInfo}>
                          <Text style={[styles.templateOptionText, selectedTemplateId === t.id && styles.templateOptionTextSelected]}>{t.name}</Text>
                          <Text style={styles.templateStepCount}>{t.step_count} steps</Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.noTemplatesText}>No templates available. Load sample data first.</Text>
                )}
                <Pressable
                  onPress={handleAdd}
                  disabled={!newAddress.trim() || !selectedTemplateId || createHouseMutation.isPending}
                  style={[styles.addConfirmButton, (!newAddress.trim() || !selectedTemplateId) && styles.addConfirmDisabled]}
                  testID="confirm-add-btn"
                >
                  {createHouseMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <>
                      <Ionicons name="add-circle" size={18} color="#FFF" />
                      <Text style={styles.addConfirmText}>Create Property</Text>
                    </>
                  )}
                </Pressable>
              </View>
            ) : null}

            {houses.length > 3 ? (
              <View style={styles.searchContainer}>
                <Ionicons name="search-outline" size={18} color={Colors.light.textTertiary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search properties..."
                  placeholderTextColor={Colors.light.textTertiary}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.trim() ? (
                  <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={Colors.light.textTertiary} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <HouseCard
            house={item}
            onPress={() => handleHousePress(item)}
            onDelete={() => handleDelete(item)}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          !showAdd ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="home-outline" size={36} color={Colors.light.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>No Properties Yet</Text>
              <Text style={styles.emptySubtitle}>
                Add your first property or load sample data to get started with construction tracking
              </Text>
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  listContent: {
    paddingHorizontal: 20,
  },
  headerSection: {
    gap: 16,
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontSize: 26,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    marginTop: 4,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  dailyViewBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.light.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  miniStat: {
    flex: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  miniStatValue: {
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
  },
  miniStatLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  seedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.light.primary,
    borderRadius: 12,
    paddingVertical: 14,
  },
  seedButtonText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  addForm: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  addFormTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  input: {
    backgroundColor: Colors.light.borderLight,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
  },
  inputHalf: {
    flex: 1,
  },
  templatePicker: {
    gap: 8,
  },
  templatePickerLabel: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  templateOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: Colors.light.borderLight,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  templateOptionSelected: {
    borderColor: Colors.light.accent,
    backgroundColor: Colors.light.accentLight,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.light.textTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterActive: {
    borderColor: Colors.light.accent,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.light.accent,
  },
  templateOptionInfo: {
    flex: 1,
    gap: 2,
  },
  templateOptionText: {
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.text,
  },
  templateOptionTextSelected: {
    color: Colors.light.accent,
    fontFamily: 'Inter_600SemiBold',
  },
  templateStepCount: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  noTemplatesText: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
    textAlign: 'center',
    paddingVertical: 8,
  },
  addConfirmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.light.accent,
    borderRadius: 10,
    paddingVertical: 13,
  },
  addConfirmDisabled: {
    opacity: 0.5,
  },
  addConfirmText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.light.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  propertyCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    gap: 12,
  },
  propertyCardPressed: {
    backgroundColor: Colors.light.borderLight,
    transform: [{ scale: 0.98 }],
  },
  propertyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  propertyIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyInfo: {
    flex: 1,
    gap: 2,
  },
  propertyName: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  propertyAddress: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
  },
  eventCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  eventCountText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  templateBadge: {
    backgroundColor: Colors.light.borderLight,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
    maxWidth: 140,
  },
  templateBadgeText: {
    fontSize: 10,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  miniProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniProgressBar: {
    flex: 1,
    height: 4,
    backgroundColor: Colors.light.borderLight,
    borderRadius: 2,
    overflow: 'hidden',
  },
  miniProgressFill: {
    height: '100%',
    backgroundColor: Colors.light.success,
    borderRadius: 2,
  },
  miniProgressText: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
    width: 32,
    textAlign: 'right' as const,
  },
  separator: {
    height: 10,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 10,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 19,
  },
});
