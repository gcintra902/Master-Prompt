import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, TextInput, Platform, ActivityIndicator, ScrollView, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import Colors from '@/constants/colors';
import { getApiUrl } from '@/lib/query-client';
import * as Linking from 'expo-linking';

interface DailyTask {
  id: string;
  house_id: string;
  step_code: string;
  phase: string;
  title: string;
  step_type: string;
  trade: string;
  status: string;
  planned_start: string | null;
  planned_finish: string | null;
  house_address: string;
  lot_or_job_id: string;
  house_county: string;
}

const TASK_STATUS_COLORS: Record<string, { color: string; bg: string }> = {
  LOCKED: { color: '#94A3B8', bg: '#F1F5F9' },
  READY: { color: '#0EA5E9', bg: '#E0F2FE' },
  IN_PROGRESS: { color: '#F59E0B', bg: '#FEF3C7' },
  DONE: { color: '#10B981', bg: '#D1FAE5' },
  BLOCKED: { color: '#EF4444', bg: '#FEE2E2' },
  CANCELED: { color: '#64748B', bg: '#F1F5F9' },
};

function DailyTaskCard({ task }: { task: DailyTask }) {
  const cfg = TASK_STATUS_COLORS[task.status] || TASK_STATUS_COLORS.READY;

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: '/property/[id]', params: { id: task.house_id } });
  };

  return (
    <Pressable onPress={handlePress} style={({ pressed }) => [styles.taskCard, pressed && styles.taskCardPressed]}>
      <View style={styles.taskRow}>
        <View style={[styles.taskStatusBar, { backgroundColor: cfg.color }]} />
        <View style={styles.taskContent}>
          <Text style={styles.taskTitle} numberOfLines={1}>{task.title}</Text>
          <View style={styles.taskDetails}>
            <Text style={styles.taskAddress} numberOfLines={1}>{task.house_address}</Text>
            {task.trade ? (
              <View style={styles.tradeBadge}>
                <Text style={styles.tradeText}>{task.trade}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={[styles.statusDot, { backgroundColor: cfg.color }]} />
      </View>
    </Pressable>
  );
}

export default function DailyViewScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];
  const weekEnd = new Date(today);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const weekEndStr = weekEnd.toISOString().split('T')[0];

  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(weekEndStr);
  const [tradeFilter, setTradeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('READY,IN_PROGRESS');
  const [showFilters, setShowFilters] = useState(false);
  const [exporting, setExporting] = useState(false);

  const queryParams = new URLSearchParams();
  if (startDate) queryParams.set('start_date', startDate);
  if (endDate) queryParams.set('end_date', endDate);
  if (tradeFilter) queryParams.set('trade', tradeFilter);
  if (statusFilter) queryParams.set('status', statusFilter);

  const dailyQuery = useQuery<{ tasks: DailyTask[]; grouped: Record<string, DailyTask[]> }>({
    queryKey: ['/api/timeline/daily', `?${queryParams.toString()}`],
  });

  const tradesQuery = useQuery<string[]>({
    queryKey: ['/api/timeline/trades'],
  });

  const tasks = dailyQuery.data?.tasks || [];
  const grouped = dailyQuery.data?.grouped || {};
  const trades = tradesQuery.data || [];

  const dateKeys = useMemo(() => {
    return Object.keys(grouped).sort();
  }, [grouped]);

  const formatDateHeader = (dateStr: string) => {
    if (dateStr === 'Unscheduled') return dateStr;
    const d = new Date(dateStr + 'T12:00:00');
    const isToday = dateStr === todayStr;
    const label = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return isToday ? `Today - ${label}` : label;
  };

  const statusOptions = [
    { value: 'READY,IN_PROGRESS', label: 'Active' },
    { value: 'READY', label: 'Ready' },
    { value: 'IN_PROGRESS', label: 'In Progress' },
    { value: 'DONE', label: 'Done' },
    { value: 'LOCKED', label: 'Locked' },
    { value: '', label: 'All' },
  ];

  const handleExport = async () => {
    setExporting(true);
    try {
      const pdfParams = new URLSearchParams();
      if (startDate) pdfParams.set('start_date', startDate);
      if (endDate) pdfParams.set('end_date', endDate);
      if (tradeFilter) pdfParams.set('trade', tradeFilter);
      if (statusFilter) pdfParams.set('status', statusFilter);
      const pdfUrl = `${getApiUrl()}/api/timeline/daily/pdf?${pdfParams.toString()}`;
      await Linking.openURL(pdfUrl);
    } catch (e) {
      console.error('Export error:', e);
      let exportText = `DAILY SCHEDULE - ${startDate} to ${endDate}\n`;
      exportText += `${'='.repeat(50)}\n\n`;
      for (const dateKey of dateKeys) {
        exportText += `${formatDateHeader(dateKey)}\n`;
        exportText += `${'-'.repeat(30)}\n`;
        for (const task of grouped[dateKey]) {
          exportText += `  [${task.status}] ${task.title}\n`;
          exportText += `    Property: ${task.house_address}\n`;
          if (task.trade) exportText += `    Trade: ${task.trade}\n`;
          exportText += `\n`;
        }
      }
      await Share.share({ message: exportText, title: `Daily Schedule ${startDate}` });
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={dateKeys}
        keyExtractor={item => item}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.headerSection}>
            <View style={styles.navRow}>
              <Pressable onPress={() => router.back()} style={styles.backButton} testID="daily-back-btn">
                <Ionicons name="arrow-back" size={20} color={Colors.light.text} />
              </Pressable>
              <View style={styles.headerActions}>
                <Pressable
                  onPress={() => { setShowFilters(!showFilters); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                  style={[styles.filterBtn, showFilters && styles.filterBtnActive]}
                  testID="filter-btn"
                >
                  <Ionicons name="funnel-outline" size={18} color={showFilters ? '#FFF' : Colors.light.accent} />
                </Pressable>
                <Pressable onPress={handleExport} disabled={exporting} style={styles.exportBtn} testID="export-btn">
                  {exporting ? (
                    <ActivityIndicator size="small" color={Colors.light.accent} />
                  ) : (
                    <Ionicons name="share-outline" size={18} color={Colors.light.accent} />
                  )}
                </Pressable>
              </View>
            </View>

            <View>
              <Text style={styles.title}>Daily Schedule</Text>
              <Text style={styles.subtitle}>{tasks.length} tasks across all properties</Text>
            </View>

            {showFilters ? (
              <View style={styles.filtersCard}>
                <View style={styles.filterGroup}>
                  <Text style={styles.filterLabel}>Date Range</Text>
                  <View style={styles.dateInputs}>
                    <TextInput
                      style={[styles.input, styles.inputHalf]}
                      placeholder="Start (YYYY-MM-DD)"
                      placeholderTextColor={Colors.light.textTertiary}
                      value={startDate}
                      onChangeText={setStartDate}
                    />
                    <TextInput
                      style={[styles.input, styles.inputHalf]}
                      placeholder="End (YYYY-MM-DD)"
                      placeholderTextColor={Colors.light.textTertiary}
                      value={endDate}
                      onChangeText={setEndDate}
                    />
                  </View>
                </View>

                <View style={styles.filterGroup}>
                  <Text style={styles.filterLabel}>Status</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.chipRow}>
                      {statusOptions.map(opt => (
                        <Pressable
                          key={opt.value}
                          onPress={() => setStatusFilter(opt.value)}
                          style={[styles.chip, statusFilter === opt.value && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, statusFilter === opt.value && styles.chipTextActive]}>{opt.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                </View>

                {trades.length > 0 ? (
                  <View style={styles.filterGroup}>
                    <Text style={styles.filterLabel}>Trade</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={styles.chipRow}>
                        <Pressable
                          onPress={() => setTradeFilter('')}
                          style={[styles.chip, !tradeFilter && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, !tradeFilter && styles.chipTextActive]}>All Trades</Text>
                        </Pressable>
                        {trades.map(t => (
                          <Pressable
                            key={t}
                            onPress={() => setTradeFilter(tradeFilter === t ? '' : t)}
                            style={[styles.chip, tradeFilter === t && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, tradeFilter === t && styles.chipTextActive]}>{t}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item: dateKey }) => (
          <View style={styles.dateSection}>
            <View style={styles.dateHeader}>
              <View style={styles.dateDot} />
              <Text style={styles.dateHeaderText}>{formatDateHeader(dateKey)}</Text>
              <Text style={styles.dateCount}>{grouped[dateKey].length}</Text>
            </View>
            {grouped[dateKey].map(task => (
              <DailyTaskCard key={task.id} task={task} />
            ))}
          </View>
        )}
        ListEmptyComponent={
          dailyQuery.isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={Colors.light.accent} />
            </View>
          ) : (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="calendar-outline" size={36} color={Colors.light.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>No Tasks Found</Text>
              <Text style={styles.emptySubtitle}>
                Adjust the date range or filters to see scheduled tasks
              </Text>
            </View>
          )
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
  listContent: {
    paddingHorizontal: 20,
  },
  headerSection: {
    gap: 16,
    marginBottom: 16,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  filterBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnActive: {
    backgroundColor: Colors.light.accent,
  },
  exportBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    marginTop: 4,
  },
  filtersCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  filterGroup: {
    gap: 8,
  },
  filterLabel: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.textSecondary,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  dateInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  input: {
    backgroundColor: Colors.light.borderLight,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  inputHalf: {
    flex: 1,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: Colors.light.borderLight,
  },
  chipActive: {
    backgroundColor: Colors.light.accentLight,
  },
  chipText: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  chipTextActive: {
    color: Colors.light.accent,
    fontFamily: 'Inter_600SemiBold',
  },
  dateSection: {
    marginBottom: 20,
    gap: 8,
  },
  dateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  dateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.light.accent,
  },
  dateHeaderText: {
    flex: 1,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  dateCount: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textTertiary,
    backgroundColor: Colors.light.borderLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  taskCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.light.border,
    overflow: 'hidden',
  },
  taskCardPressed: {
    backgroundColor: Colors.light.borderLight,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  taskStatusBar: {
    width: 4,
    alignSelf: 'stretch',
  },
  taskContent: {
    flex: 1,
    padding: 12,
    gap: 4,
  },
  taskTitle: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  taskDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taskAddress: {
    flex: 1,
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  tradeBadge: {
    backgroundColor: Colors.light.borderLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tradeText: {
    fontSize: 10,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 12,
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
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
