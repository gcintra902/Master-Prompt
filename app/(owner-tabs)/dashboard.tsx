import React from 'react';
import { StyleSheet, Text, View, ScrollView, Pressable, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { useApp } from '@/lib/app-context';
import PriorityCard from '@/components/PriorityCard';

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const { currentPlan, publishPlan, updateTaskStatus } = useApp();

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const handlePublish = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Publish Weekly Plan',
      'Once published, all team members will be able to see the current plan and their assigned tasks.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: () => {
            publishPlan();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  };

  if (!currentPlan) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: insets.top + webTopInset }]}>
        <View style={styles.emptyContent}>
          <View style={styles.emptyIcon}>
            <Ionicons name="clipboard-outline" size={40} color={Colors.light.textTertiary} />
          </View>
          <Text style={styles.emptyTitle}>No Plan Yet</Text>
          <Text style={styles.emptySubtitle}>Go to the Plan tab to create your weekly execution plan</Text>
        </View>
      </View>
    );
  }

  const allTasks = currentPlan.priorities.flatMap(p => p.tasks);
  const todoCount = allTasks.filter(t => t.status === 'todo').length;
  const doingCount = allTasks.filter(t => t.status === 'doing').length;
  const doneCount = allTasks.filter(t => t.status === 'done').length;
  const totalCount = allTasks.length;
  const progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Weekly Dashboard</Text>
            <Text style={styles.subtitle}>Week of {new Date(currentPlan.weekStart).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</Text>
          </View>
          {currentPlan.published ? (
            <View style={styles.publishedBadge}>
              <Ionicons name="checkmark-circle" size={14} color={Colors.light.success} />
              <Text style={styles.publishedText}>Published</Text>
            </View>
          ) : (
            <Pressable
              onPress={handlePublish}
              style={({ pressed }) => [styles.publishButton, pressed && styles.publishButtonPressed]}
            >
              <Ionicons name="send" size={16} color="#FFF" />
              <Text style={styles.publishButtonText}>Publish</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{revenueGoalDisplay(currentPlan.revenueGoal)}</Text>
            <Text style={styles.statLabel}>Revenue Goal</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: Colors.light.accent }]}>{progressPercent}%</Text>
            <Text style={styles.statLabel}>Complete</Text>
          </View>
        </View>

        <View style={styles.progressContainer}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressTitle}>Task Progress</Text>
            <Text style={styles.progressCount}>{doneCount} of {totalCount}</Text>
          </View>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
          <View style={styles.statusCounts}>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: Colors.light.textTertiary }]} />
              <Text style={styles.statusText}>To Do: {todoCount}</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: Colors.light.accent }]} />
              <Text style={styles.statusText}>In Progress: {doingCount}</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: Colors.light.success }]} />
              <Text style={styles.statusText}>Done: {doneCount}</Text>
            </View>
          </View>
        </View>

        <View style={styles.prioritiesSection}>
          <Text style={styles.sectionTitle}>Top 3 Priorities</Text>
          <View style={styles.prioritiesList}>
            {currentPlan.priorities.map((priority, index) => (
              <PriorityCard
                key={priority.id}
                priority={priority}
                index={index}
                onTaskStatusChange={updateTaskStatus}
                showAssignee
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function revenueGoalDisplay(goal: string) {
  if (goal.startsWith('$')) return goal;
  return goal;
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
  },
  emptyContent: {
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 40,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  emptySubtitle: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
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
  publishedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.light.successLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  publishedText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.success,
  },
  publishButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.light.accent,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  publishButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },
  publishButtonText: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  statLabel: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  progressContainer: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    marginBottom: 24,
    gap: 12,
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
  progressCount: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  progressBar: {
    height: 8,
    backgroundColor: Colors.light.borderLight,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.light.accent,
    borderRadius: 4,
  },
  statusCounts: {
    flexDirection: 'row',
    gap: 16,
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  prioritiesSection: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
    marginBottom: 4,
  },
  prioritiesList: {
    gap: 16,
  },
});
