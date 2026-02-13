import React, { useState, useMemo, useCallback } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, Platform, Alert, ActivityIndicator, ScrollView } from 'react-native';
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
}

const TASK_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  LOCKED: { label: 'Locked', color: '#94A3B8', bg: '#F1F5F9', icon: 'lock-closed' },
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

const ACTION_BUTTONS: Record<string, { targets: string[]; primary: string }> = {
  READY: { targets: ['IN_PROGRESS', 'BLOCKED', 'DONE'], primary: 'IN_PROGRESS' },
  IN_PROGRESS: { targets: ['DONE', 'BLOCKED', 'READY'], primary: 'DONE' },
  BLOCKED: { targets: ['IN_PROGRESS', 'READY', 'CANCELED'], primary: 'IN_PROGRESS' },
  DONE: { targets: ['IN_PROGRESS', 'READY'], primary: 'IN_PROGRESS' },
  CANCELED: { targets: ['READY'], primary: 'READY' },
  LOCKED: { targets: [], primary: '' },
};

const ACTION_LABELS: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  IN_PROGRESS: { label: 'Start', icon: 'play' },
  DONE: { label: 'Done', icon: 'checkmark' },
  BLOCKED: { label: 'Block', icon: 'alert-circle' },
  READY: { label: 'Ready', icon: 'radio-button-off' },
  CANCELED: { label: 'Cancel', icon: 'close-circle' },
};

function TaskItem({ task, onStatusChange, allTasks }: { task: HouseTask; onStatusChange: (newStatus: string) => void; allTasks: HouseTask[] }) {
  const [expanded, setExpanded] = useState(false);
  const cfg = TASK_STATUS_CONFIG[task.status] || TASK_STATUS_CONFIG.LOCKED;
  const typeIcon = STEP_TYPE_ICONS[task.step_type] || 'construct';
  const actions = ACTION_BUTTONS[task.status] || ACTION_BUTTONS.LOCKED;

  const formatDate = (d: string | null) => {
    if (!d) return '';
    const date = new Date(d);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const handleAction = (targetStatus: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onStatusChange(targetStatus);
    setExpanded(false);
  };

  const handlePrimaryAction = () => {
    if (!actions.primary) return;
    handleAction(actions.primary);
  };

  const isLocked = task.status === 'LOCKED';

  return (
    <View
      style={[styles.taskCard, isLocked && styles.taskCardLocked]}
      testID={`task-${task.step_code}`}
    >
      <Pressable
        onPress={() => { if (!isLocked) setExpanded(!expanded); }}
        style={({ pressed }) => [styles.taskTop, pressed && !isLocked && { opacity: 0.7 }]}
      >
        <View style={[styles.taskIcon, { backgroundColor: cfg.bg }]}>
          <Ionicons name={typeIcon} size={16} color={cfg.color} />
        </View>
        <View style={styles.taskInfo}>
          <Text style={[styles.taskTitle, task.status === 'DONE' && styles.taskTitleDone]} numberOfLines={2}>{task.title}</Text>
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
        {actions.primary && !expanded ? (
          <Pressable
            onPress={(e) => { e.stopPropagation(); handlePrimaryAction(); }}
            style={({ pressed }) => [styles.primaryActionBtn, { backgroundColor: TASK_STATUS_CONFIG[actions.primary]?.color || Colors.light.accent }, pressed && { opacity: 0.7, transform: [{ scale: 0.95 }] }]}
            testID={`task-action-${task.step_code}`}
          >
            <Ionicons name={ACTION_LABELS[actions.primary]?.icon || 'play'} size={14} color="#FFF" />
            <Text style={styles.primaryActionText}>{ACTION_LABELS[actions.primary]?.label}</Text>
          </Pressable>
        ) : (
          <View style={[styles.statusChip, { backgroundColor: cfg.bg }]}>
            <Ionicons name={cfg.icon} size={13} color={cfg.color} />
            <Text style={[styles.statusChipText, { color: cfg.color }]}>{cfg.label}</Text>
          </View>
        )}
      </Pressable>

      {expanded && actions.targets.length > 0 ? (
        <View style={styles.actionRow}>
          {actions.targets.map(targetStatus => {
            const targetCfg = TASK_STATUS_CONFIG[targetStatus];
            const actionLabel = ACTION_LABELS[targetStatus];
            if (!targetCfg || !actionLabel) return null;
            const isPrimary = targetStatus === actions.primary;
            return (
              <Pressable
                key={targetStatus}
                onPress={() => handleAction(targetStatus)}
                style={({ pressed }) => [
                  styles.actionBtn,
                  isPrimary ? { backgroundColor: targetCfg.color } : { backgroundColor: targetCfg.bg, borderWidth: 1, borderColor: targetCfg.color + '40' },
                  pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] },
                ]}
                testID={`task-set-${targetStatus.toLowerCase()}-${task.step_code}`}
              >
                <Ionicons name={actionLabel.icon} size={14} color={isPrimary ? '#FFF' : targetCfg.color} />
                <Text style={[styles.actionBtnText, { color: isPrimary ? '#FFF' : targetCfg.color }]}>{actionLabel.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {isLocked && task.dependency_codes && task.dependency_codes.length > 0 ? (
        <View style={styles.depRow}>
          <Ionicons name="lock-closed-outline" size={11} color={Colors.light.textTertiary} />
          <Text style={styles.depText}>
            Waiting on: {task.dependency_codes.map(code => {
              const depTask = allTasks.find(t => t.step_code === code);
              if (!depTask) return code;
              const depDone = depTask.status === 'DONE';
              return depDone ? '' : depTask.title;
            }).filter(Boolean).join(', ')}
          </Text>
        </View>
      ) : null}
      {!isLocked && task.dependency_codes && task.dependency_codes.length > 0 ? (
        <View style={styles.depRow}>
          <Ionicons name="checkmark-circle" size={11} color={Colors.light.success} />
          <Text style={[styles.depText, { color: Colors.light.success }]}>
            All dependencies complete
          </Text>
        </View>
      ) : null}
      {(() => {
        const unlocks = allTasks.filter(t => t.dependency_codes && t.dependency_codes.includes(task.step_code));
        if (unlocks.length === 0 || task.status === 'DONE') return null;
        return (
          <View style={styles.depRow}>
            <Ionicons name="lock-open-outline" size={11} color="#8B5CF6" />
            <Text style={[styles.depText, { color: '#8B5CF6' }]}>
              Completing this unlocks: {unlocks.map(t => t.title).join(', ')}
            </Text>
          </View>
        );
      })()}
    </View>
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

  if (houseQuery.isLoading) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: insets.top + webTopInset }]}>
        <ActivityIndicator size="large" color={Colors.light.accent} />
      </View>
    );
  }

  const house = houseQuery.data;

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

  const tasks = house.tasks || [];
  const phases = [...new Set(tasks.map(t => t.phase))];
  let filteredTasks = selectedPhase ? tasks.filter(t => t.phase === selectedPhase) : tasks;
  if (statusFilter) {
    if (statusFilter === 'ACTIONABLE') {
      filteredTasks = filteredTasks.filter(t => t.status === 'READY' || t.status === 'IN_PROGRESS');
    } else {
      filteredTasks = filteredTasks.filter(t => t.status === statusFilter);
    }
  }

  const doneTasks = tasks.filter(t => t.status === 'DONE').length;
  const totalTasks = tasks.length;
  const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const readyCount = tasks.filter(t => t.status === 'READY').length;
  const inProgressCount = tasks.filter(t => t.status === 'IN_PROGRESS').length;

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

  const groupedByPhase = useMemo(() => {
    const groups: { phase: string; tasks: HouseTask[] }[] = [];
    const phaseMap = new Map<string, HouseTask[]>();
    for (const task of filteredTasks) {
      if (!phaseMap.has(task.phase)) phaseMap.set(task.phase, []);
      phaseMap.get(task.phase)!.push(task);
    }
    phaseMap.forEach((phaseTasks, phase) => {
      groups.push({ phase, tasks: phaseTasks });
    });
    return groups;
  }, [filteredTasks]);

  const renderPhaseGroup = ({ item }: { item: { phase: string; tasks: HouseTask[] } }) => {
    const phaseDone = item.tasks.filter(t => t.status === 'DONE').length;
    const phaseTotal = item.tasks.length;
    return (
      <View style={styles.phaseSection}>
        <View style={styles.phaseHeader}>
          <Text style={styles.phaseTitle}>{item.phase}</Text>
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
                  <View style={[styles.miniDot, { backgroundColor: Colors.light.accent }]} />
                  <Text style={styles.miniLabel}>{readyCount} ready</Text>
                </View>
                <View style={styles.progressMini}>
                  <View style={[styles.miniDot, { backgroundColor: Colors.light.warning }]} />
                  <Text style={styles.miniLabel}>{inProgressCount} active</Text>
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
                  onPress={() => setStatusFilter(statusFilter === 'ACTIONABLE' ? null : 'ACTIONABLE')}
                  style={[styles.filterChip, statusFilter === 'ACTIONABLE' && { backgroundColor: '#DBEAFE' }]}
                >
                  <Ionicons name="flash" size={12} color={statusFilter === 'ACTIONABLE' ? '#2563EB' : Colors.light.textTertiary} />
                  <Text style={[styles.filterChipText, statusFilter === 'ACTIONABLE' && { color: '#2563EB', fontFamily: 'Inter_600SemiBold' as const }]}>
                    To Do ({readyCount + inProgressCount})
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
                <Pressable
                  onPress={() => setStatusFilter(statusFilter === 'BLOCKED' ? null : 'BLOCKED')}
                  style={[styles.filterChip, statusFilter === 'BLOCKED' && { backgroundColor: '#FEE2E2' }]}
                >
                  <Ionicons name="alert-circle" size={12} color={statusFilter === 'BLOCKED' ? '#EF4444' : Colors.light.textTertiary} />
                  <Text style={[styles.filterChipText, statusFilter === 'BLOCKED' && { color: '#EF4444', fontFamily: 'Inter_600SemiBold' as const }]}>
                    Blocked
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
    alignItems: 'center',
    paddingVertical: 6,
  },
  phaseTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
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
    opacity: 0.55,
  },
  taskCardPressed: {
    backgroundColor: Colors.light.borderLight,
    transform: [{ scale: 0.99 }],
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  primaryActionText: {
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
