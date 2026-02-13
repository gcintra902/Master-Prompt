import React, { useState, useMemo, useCallback } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, Platform, Alert, ActivityIndicator, ScrollView, Modal, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQuery, useMutation } from '@tanstack/react-query';
import Colors from '@/constants/colors';
import { queryClient, apiRequest } from '@/lib/query-client';

interface HouseTask {
  id: string;
  house_id: string;
  step_code: string;
  phase: string;
  title: string;
  step_type: string;
  trade: string;
  status: string;
  dependency_codes: string[];
  planned_start: string | null;
  planned_finish: string | null;
  actual_start: string | null;
  actual_finish: string | null;
  sort_order: number;
  notes: string;
}

interface PhaseDate {
  id: string;
  house_id: string;
  phase_name: string;
  start_date: string | null;
  end_date: string | null;
}

interface HouseDetail {
  id: string;
  address: string;
  lot_or_job_id: string;
  county: string;
  start_date: string;
  status: string;
  template_name: string;
  notes: string;
  tasks: HouseTask[];
  phases: PhaseDate[];
}

const TASK_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  LOCKED: { label: 'Locked', color: '#94A3B8', bg: '#F1F5F9', icon: 'lock-closed' },
  PENDING: { label: 'Pending', color: '#F59E0B', bg: '#FEF3C7', icon: 'warning' },
  READY: { label: 'Ready', color: '#0EA5E9', bg: '#E0F2FE', icon: 'radio-button-off' },
  IN_PROGRESS: { label: 'In Progress', color: '#F59E0B', bg: '#FEF3C7', icon: 'time' },
  DONE: { label: 'Done', color: '#10B981', bg: '#D1FAE5', icon: 'checkmark-circle' },
  BLOCKED: { label: 'Blocked', color: '#EF4444', bg: '#FEE2E2', icon: 'alert-circle' },
  CANCELED: { label: 'Canceled', color: '#64748B', bg: '#F1F5F9', icon: 'close-circle' },
};

const STEP_TYPE_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  WORK: 'construct',
  INSPECTION: 'eye',
  DELIVERY: 'cube',
  MILESTONE: 'flag',
};

function TaskItem({ task, onStatusChange, allTasks }: { task: HouseTask; onStatusChange: (newStatus: string) => void; allTasks: HouseTask[] }) {
  const [expanded, setExpanded] = useState(false);
  const cfg = TASK_STATUS_CONFIG[task.status] || TASK_STATUS_CONFIG.LOCKED;
  const typeIcon = STEP_TYPE_ICONS[task.step_type] || 'construct';

  const isLocked = task.status === 'LOCKED';
  const isPending = task.status === 'PENDING' || task.status === 'READY' || task.status === 'IN_PROGRESS';
  const isDone = task.status === 'DONE';

  const handleAction = (targetStatus: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onStatusChange(targetStatus);
    setExpanded(false);
  };

  const formatDate = (d: string | null) => {
    if (!d) return '';
    const date = new Date(d);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <View
      style={[styles.taskCard, isLocked && styles.taskCardLocked]}
      testID={`task-${task.step_code}`}
    >
      <Pressable
        onPress={() => setExpanded(!expanded)}
        style={({ pressed }) => [styles.taskTop, pressed && { opacity: 0.7 }]}
      >
        <View style={[styles.taskIcon, { backgroundColor: cfg.bg }]}>
          <Ionicons name={typeIcon} size={16} color={cfg.color} />
        </View>
        <View style={styles.taskInfo}>
          <Text style={[styles.taskTitle, isDone && styles.taskTitleDone]} numberOfLines={2}>{task.title}</Text>
          <View style={styles.taskMeta}>
            {task.trade ? (
              <View style={styles.tradeBadge}>
                <Text style={styles.tradeText}>{task.trade}</Text>
              </View>
            ) : null}
            {task.planned_start ? (
              <View style={styles.dateRow}>
                <Ionicons name="calendar-outline" size={11} color={Colors.light.textTertiary} />
                <Text style={styles.dateText}>{formatDate(task.planned_start)}</Text>
                {task.planned_finish && task.planned_finish !== task.planned_start ? (
                  <Text style={styles.dateText}> - {formatDate(task.planned_finish)}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        {!expanded ? (
          isLocked ? (
            <Pressable
              onPress={(e) => { e.stopPropagation(); setExpanded(true); }}
              style={({ pressed }) => [styles.unlockBtn, pressed && { opacity: 0.7, transform: [{ scale: 0.95 }] }]}
              testID={`task-unlock-${task.step_code}`}
            >
              <Ionicons name="lock-open" size={14} color="#FFF" />
              <Text style={styles.unlockBtnText}>Unlock</Text>
            </Pressable>
          ) : isPending ? (
            <View style={[styles.statusChip, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="warning" size={13} color="#F59E0B" />
              <Text style={[styles.statusChipText, { color: '#F59E0B' }]}>Pending</Text>
            </View>
          ) : isDone ? (
            <View style={[styles.statusChip, { backgroundColor: '#D1FAE5' }]}>
              <Ionicons name="checkmark-circle" size={13} color="#10B981" />
              <Text style={[styles.statusChipText, { color: '#10B981' }]}>Done</Text>
            </View>
          ) : (
            <View style={[styles.statusChip, { backgroundColor: cfg.bg }]}>
              <Ionicons name={cfg.icon} size={13} color={cfg.color} />
              <Text style={[styles.statusChipText, { color: cfg.color }]}>{cfg.label}</Text>
            </View>
          )
        ) : (
          <Pressable
            onPress={(e) => { e.stopPropagation(); setExpanded(false); }}
            hitSlop={8}
          >
            <Ionicons name="chevron-up" size={20} color={Colors.light.textTertiary} />
          </Pressable>
        )}
      </Pressable>

      {expanded ? (
        <View style={styles.actionRow}>
          <Pressable
            onPress={() => handleAction('PENDING')}
            style={({ pressed }) => [
              styles.actionBtn,
              { backgroundColor: isPending ? '#FEF3C7' : '#FFF7ED', borderWidth: 1, borderColor: '#F59E0B40' },
              isPending && { borderColor: '#F59E0B', borderWidth: 2 },
              pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] },
            ]}
            testID={`task-set-pending-${task.step_code}`}
          >
            <Ionicons name="warning" size={16} color="#F59E0B" />
            <Text style={[styles.actionBtnText, { color: '#F59E0B' }]}>Pending</Text>
          </Pressable>

          <Pressable
            onPress={() => handleAction('DONE')}
            style={({ pressed }) => [
              styles.actionBtn,
              isDone ? { backgroundColor: '#10B981', borderWidth: 2, borderColor: '#10B981' } : { backgroundColor: '#D1FAE5', borderWidth: 1, borderColor: '#10B98140' },
              pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] },
            ]}
            testID={`task-set-done-${task.step_code}`}
          >
            <Ionicons name="checkmark-circle" size={16} color={isDone ? '#FFF' : '#10B981'} />
            <Text style={[styles.actionBtnText, { color: isDone ? '#FFF' : '#10B981' }]}>Done</Text>
          </Pressable>

          <Pressable
            onPress={() => handleAction('LOCKED')}
            style={({ pressed }) => [
              styles.actionBtn,
              isLocked ? { backgroundColor: '#94A3B8', borderWidth: 2, borderColor: '#94A3B8' } : { backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#94A3B840' },
              pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] },
            ]}
            testID={`task-set-lock-${task.step_code}`}
          >
            <Ionicons name="lock-closed" size={16} color={isLocked ? '#FFF' : '#94A3B8'} />
            <Text style={[styles.actionBtnText, { color: isLocked ? '#FFF' : '#94A3B8' }]}>Lock</Text>
          </Pressable>
        </View>
      ) : null}

      {(() => {
        const unlocks = allTasks.filter(t => t.dependency_codes && t.dependency_codes.includes(task.step_code));
        if (unlocks.length === 0 || isDone) return null;
        return (
          <View style={styles.depRow}>
            <Ionicons name="arrow-forward" size={11} color="#8B5CF6" />
            <Text style={[styles.depText, { color: '#8B5CF6' }]}>
              Next: {unlocks.map(t => t.title).join(', ')}
            </Text>
          </View>
        );
      })()}
    </View>
  );
}

function PhaseDateEditor({ phase, phaseDate, houseId }: { phase: string; phaseDate?: PhaseDate; houseId: string }) {
  const [editing, setEditing] = useState(false);
  const extractDateStr = (d: string | null | undefined) => d ? d.split('T')[0] : '';
  const [startVal, setStartVal] = useState(extractDateStr(phaseDate?.start_date));
  const [endVal, setEndVal] = useState(extractDateStr(phaseDate?.end_date));

  const mutation = useMutation({
    mutationFn: async (data: { start_date: string | null; end_date: string | null }) => {
      const res = await apiRequest('PUT', `/api/timeline/houses/${houseId}/phases/${encodeURIComponent(phase)}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses', houseId] });
      setEditing(false);
    },
  });

  const formatDisplay = (d: string | null | undefined) => {
    if (!d) return null;
    const raw = d.includes('T') ? d : d + 'T00:00:00';
    const date = new Date(raw);
    if (isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const extractDate = (d: string | null | undefined) => {
    if (!d) return '';
    return d.split('T')[0];
  };

  const handleSave = () => {
    const isValidDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + 'T00:00:00').getTime());
    mutation.mutate({
      start_date: isValidDate(startVal) ? startVal : null,
      end_date: isValidDate(endVal) ? endVal : null,
    });
  };

  const startDisplay = formatDisplay(phaseDate?.start_date);
  const endDisplay = formatDisplay(phaseDate?.end_date);
  const hasDates = startDisplay || endDisplay;

  if (editing) {
    return (
      <View style={styles.phaseDateEditRow}>
        <View style={styles.phaseDateInputGroup}>
          <Text style={styles.phaseDateInputLabel}>Start</Text>
          <TextInput
            style={styles.phaseDateInput}
            value={startVal}
            onChangeText={setStartVal}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#CBD5E1"
            maxLength={10}
            testID={`phase-start-input-${phase}`}
          />
        </View>
        <View style={styles.phaseDateInputGroup}>
          <Text style={styles.phaseDateInputLabel}>End</Text>
          <TextInput
            style={styles.phaseDateInput}
            value={endVal}
            onChangeText={setEndVal}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#CBD5E1"
            maxLength={10}
            testID={`phase-end-input-${phase}`}
          />
        </View>
        <Pressable
          onPress={handleSave}
          style={({ pressed }) => [styles.phaseDateSaveBtn, pressed && { opacity: 0.7 }]}
          testID={`phase-save-dates-${phase}`}
        >
          <Ionicons name="checkmark" size={18} color="#FFF" />
        </Pressable>
        <Pressable
          onPress={() => { setEditing(false); setStartVal(extractDateStr(phaseDate?.start_date)); setEndVal(extractDateStr(phaseDate?.end_date)); }}
          style={({ pressed }) => [styles.phaseDateCancelBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="close" size={18} color="#94A3B8" />
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEditing(true); }}
      style={({ pressed }) => [styles.phaseDateDisplay, pressed && { opacity: 0.7 }]}
      testID={`phase-dates-${phase}`}
    >
      {hasDates ? (
        <View style={styles.phaseDateRow}>
          <Ionicons name="calendar-outline" size={12} color={Colors.light.accent} />
          <Text style={styles.phaseDateText}>
            {startDisplay || '?'} — {endDisplay || '?'}
          </Text>
        </View>
      ) : (
        <View style={styles.phaseDateRow}>
          <Ionicons name="calendar-outline" size={12} color={Colors.light.textTertiary} />
          <Text style={styles.phaseDatePlaceholder}>Add dates</Text>
        </View>
      )}
    </Pressable>
  );
}

export default function PropertyDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [selectedPhase, setSelectedPhase] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const houseQuery = useQuery<HouseDetail>({
    queryKey: ['/api/timeline/houses', id],
  });

  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses', id] });
    }, [id])
  );

  const statusMutation = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: string }) => {
      const res = await apiRequest('PUT', `/api/timeline/tasks/${taskId}/status`, { status });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses', id] });
    },
  });

  const updateHouseMutation = useMutation({
    mutationFn: async (data: { status?: string }) => {
      const res = await apiRequest('PUT', `/api/timeline/houses/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
    },
  });

  const house = houseQuery.data;
  const tasks = house?.tasks || [];
  const phases = [...new Set(tasks.map(t => t.phase))];

  const phaseDateMap = useMemo(() => {
    const map = new Map<string, PhaseDate>();
    if (house?.phases) {
      for (const p of house.phases) {
        map.set(p.phase_name, p);
      }
    }
    return map;
  }, [house?.phases]);

  const groupedByPhase = useMemo(() => {
    const groups: { phase: string; tasks: HouseTask[] }[] = [];
    const phaseMap = new Map<string, HouseTask[]>();
    const filtered = selectedPhase ? tasks.filter(t => t.phase === selectedPhase) : tasks;
    const finalFiltered = statusFilter
      ? statusFilter === 'PENDING'
        ? filtered.filter(t => t.status === 'PENDING' || t.status === 'READY' || t.status === 'IN_PROGRESS')
        : filtered.filter(t => t.status === statusFilter)
      : filtered;
    for (const task of finalFiltered) {
      if (!phaseMap.has(task.phase)) phaseMap.set(task.phase, []);
      phaseMap.get(task.phase)!.push(task);
    }
    phaseMap.forEach((phaseTasks, phase) => {
      groups.push({ phase, tasks: phaseTasks });
    });
    return groups;
  }, [tasks, selectedPhase, statusFilter]);

  if (houseQuery.isLoading) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: insets.top + webTopInset }]}>
        <ActivityIndicator size="large" color={Colors.light.accent} />
      </View>
    );
  }

  if (!house) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: insets.top + webTopInset }]}>
        <Text style={styles.emptyTitle}>Property not found</Text>
        <Pressable onPress={() => router.back()} style={styles.backLink}>
          <Ionicons name="arrow-back" size={18} color={Colors.light.accent} />
          <Text style={styles.backLinkText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const doneTasks = tasks.filter(t => t.status === 'DONE').length;
  const pendingTasks = tasks.filter(t => t.status === 'PENDING' || t.status === 'READY' || t.status === 'IN_PROGRESS').length;
  const lockedTasks = tasks.filter(t => t.status === 'LOCKED').length;
  const totalTasks = tasks.length;
  const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const houseStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
    ACTIVE: { label: 'Active', color: Colors.light.accent, bg: Colors.light.accentLight },
    ON_HOLD: { label: 'On Hold', color: Colors.light.warning, bg: Colors.light.warningLight },
    CLOSED: { label: 'Closed', color: Colors.light.success, bg: Colors.light.successLight },
  };

  const houseStatusCfg = houseStatusConfig[house.status] || houseStatusConfig.ACTIVE;

  const cycleHouseStatus = () => {
    const statuses = ['ACTIVE', 'ON_HOLD', 'CLOSED'];
    const idx = statuses.indexOf(house.status);
    const next = statuses[(idx + 1) % statuses.length];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    updateHouseMutation.mutate({ status: next });
  };

  const handleStatusChange = (taskId: string, newStatus: string) => {
    statusMutation.mutate({ taskId, status: newStatus });
  };

  const renderPhaseGroup = ({ item }: { item: { phase: string; tasks: HouseTask[] } }) => {
    const phaseDone = item.tasks.filter(t => t.status === 'DONE').length;
    const phaseTotal = item.tasks.length;
    const pd = phaseDateMap.get(item.phase);
    return (
      <View style={styles.phaseSection}>
        <View style={styles.phaseHeader}>
          <View style={styles.phaseHeaderLeft}>
            <Text style={styles.phaseTitle}>{item.phase}</Text>
            <PhaseDateEditor phase={item.phase} phaseDate={pd} houseId={house!.id} />
          </View>
          <Text style={styles.phaseCount}>{phaseDone}/{phaseTotal}</Text>
        </View>
        {item.tasks.map(task => (
          <TaskItem key={task.id} task={task} allTasks={tasks} onStatusChange={(s) => handleStatusChange(task.id, s)} />
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={groupedByPhase}
        keyExtractor={item => item.phase}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.headerSection}>
            <View style={styles.navRow}>
              <Pressable onPress={() => router.back()} style={styles.backButton} testID="back-btn">
                <Ionicons name="arrow-back" size={20} color={Colors.light.text} />
              </Pressable>
            </View>

            <View style={styles.propertyDetail}>
              <Text style={styles.propertyTitle} numberOfLines={2}>{house.address}</Text>
              <View style={styles.metaRow}>
                {house.lot_or_job_id ? (
                  <View style={styles.metaItem}>
                    <Ionicons name="document-text-outline" size={13} color={Colors.light.textSecondary} />
                    <Text style={styles.metaText}>{house.lot_or_job_id}</Text>
                  </View>
                ) : null}
                {house.county ? (
                  <View style={styles.metaItem}>
                    <Ionicons name="location-outline" size={13} color={Colors.light.textSecondary} />
                    <Text style={styles.metaText}>{house.county}</Text>
                  </View>
                ) : null}
              </View>
              <Pressable onPress={cycleHouseStatus} style={[styles.propertyStatusBadge, { backgroundColor: houseStatusCfg.bg }]}>
                <View style={[styles.propertyStatusDot, { backgroundColor: houseStatusCfg.color }]} />
                <Text style={[styles.propertyStatusText, { color: houseStatusCfg.color }]}>
                  {houseStatusCfg.label}
                </Text>
                <Ionicons name="chevron-forward" size={12} color={houseStatusCfg.color} />
              </Pressable>
            </View>

            <View style={styles.progressCard}>
              <View style={styles.progressHeader}>
                <Text style={styles.progressTitle}>Progress</Text>
                <Text style={styles.progressPercent}>{progress}%</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${progress}%` }]} />
              </View>
              <View style={styles.progressStats}>
                <Text style={styles.progressLabel}>{doneTasks}/{totalTasks} done</Text>
                <View style={styles.progressMini}>
                  <View style={[styles.miniDot, { backgroundColor: '#F59E0B' }]} />
                  <Text style={styles.miniLabel}>{pendingTasks} pending</Text>
                </View>
                <View style={styles.progressMini}>
                  <View style={[styles.miniDot, { backgroundColor: '#94A3B8' }]} />
                  <Text style={styles.miniLabel}>{lockedTasks} locked</Text>
                </View>
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              <View style={styles.filterRow}>
                <Pressable
                  onPress={() => setStatusFilter(null)}
                  style={[styles.filterChip, !statusFilter && styles.filterChipActive]}
                >
                  <Text style={[styles.filterChipText, !statusFilter && styles.filterChipTextActive]}>All ({totalTasks})</Text>
                </Pressable>
                <Pressable
                  onPress={() => setStatusFilter(statusFilter === 'LOCKED' ? null : 'LOCKED')}
                  style={[styles.filterChip, statusFilter === 'LOCKED' && { backgroundColor: '#F1F5F9' }]}
                >
                  <Ionicons name="lock-closed" size={12} color={statusFilter === 'LOCKED' ? '#94A3B8' : Colors.light.textTertiary} />
                  <Text style={[styles.filterChipText, statusFilter === 'LOCKED' && { color: '#64748B', fontFamily: 'Inter_600SemiBold' as const }]}>
                    Locked ({lockedTasks})
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setStatusFilter(statusFilter === 'PENDING' ? null : 'PENDING')}
                  style={[styles.filterChip, statusFilter === 'PENDING' && { backgroundColor: '#FEF3C7' }]}
                >
                  <Ionicons name="warning" size={12} color={statusFilter === 'PENDING' ? '#F59E0B' : Colors.light.textTertiary} />
                  <Text style={[styles.filterChipText, statusFilter === 'PENDING' && { color: '#F59E0B', fontFamily: 'Inter_600SemiBold' as const }]}>
                    Pending ({pendingTasks})
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setStatusFilter(statusFilter === 'DONE' ? null : 'DONE')}
                  style={[styles.filterChip, statusFilter === 'DONE' && { backgroundColor: '#D1FAE5' }]}
                >
                  <Ionicons name="checkmark-circle" size={12} color={statusFilter === 'DONE' ? '#10B981' : Colors.light.textTertiary} />
                  <Text style={[styles.filterChipText, statusFilter === 'DONE' && { color: '#10B981', fontFamily: 'Inter_600SemiBold' as const }]}>
                    Done ({doneTasks})
                  </Text>
                </Pressable>
              </View>
            </ScrollView>

            {phases.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
                <View style={styles.filterRow}>
                  <Pressable
                    onPress={() => setSelectedPhase(null)}
                    style={[styles.filterChip, !selectedPhase && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterChipText, !selectedPhase && styles.filterChipTextActive]}>All Phases</Text>
                  </Pressable>
                  {phases.map(p => (
                    <Pressable
                      key={p}
                      onPress={() => setSelectedPhase(selectedPhase === p ? null : p)}
                      style={[styles.filterChip, selectedPhase === p && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterChipText, selectedPhase === p && styles.filterChipTextActive]}>{p}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : null}
          </View>
        }
        renderItem={renderPhaseGroup}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  emptyContainer: {
    flex: 1,
    backgroundColor: Colors.light.background,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backLinkText: {
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.accent,
  },
  listContent: {
    paddingHorizontal: 20,
  },
  headerSection: {
    gap: 16,
    marginBottom: 8,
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
  propertyDetail: {
    gap: 8,
  },
  propertyTitle: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 16,
    flexWrap: 'wrap',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  propertyStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginTop: 2,
  },
  propertyStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  propertyStatusText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  progressCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    gap: 10,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  progressPercent: {
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.accent,
  },
  progressBar: {
    height: 6,
    backgroundColor: Colors.light.borderLight,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.light.accent,
    borderRadius: 3,
  },
  progressStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  progressLabel: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  progressMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  miniLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  filterScroll: {
    marginHorizontal: -20,
    paddingHorizontal: 20,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    paddingRight: 20,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: Colors.light.borderLight,
  },
  filterChipActive: {
    backgroundColor: Colors.light.accentLight,
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.light.accent,
    fontFamily: 'Inter_600SemiBold',
  },
  phaseSection: {
    gap: 8,
    marginBottom: 20,
  },
  phaseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 6,
  },
  phaseHeaderLeft: {
    flex: 1,
    gap: 4,
  },
  phaseTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  phaseDateDisplay: {
    alignSelf: 'flex-start',
  },
  phaseDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  phaseDateText: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.accent,
  },
  phaseDatePlaceholder: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  phaseDateEditRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingTop: 2,
  },
  phaseDateInputGroup: {
    flex: 1,
    gap: 2,
  },
  phaseDateInputLabel: {
    fontSize: 9,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textTertiary,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  phaseDateInput: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.text,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: Colors.light.border,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  phaseDateSaveBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: Colors.light.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phaseDateCancelBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phaseCount: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textTertiary,
  },
  taskCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
    gap: 8,
  },
  taskCardLocked: {
    opacity: 0.6,
    backgroundColor: '#FAFAFA',
  },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#6366F1',
  },
  unlockBtnText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold' as const,
    color: '#FFF',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 9,
  },
  actionBtnText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold' as const,
  },
  taskTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  taskIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskInfo: {
    flex: 1,
    gap: 4,
  },
  taskTitle: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
    lineHeight: 19,
  },
  taskTitleDone: {
    textDecorationLine: 'line-through',
    color: Colors.light.textTertiary,
  },
  taskMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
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
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dateText: {
    fontSize: 10,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusChipText: {
    fontSize: 10,
    fontFamily: 'Inter_600SemiBold',
  },
  depRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 44,
  },
  depText: {
    fontSize: 10,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
});
