import React from 'react';
import { StyleSheet, Text, View, ScrollView, Platform, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import { useApp, Task } from '@/lib/app-context';
import TaskCard from '@/components/TaskCard';
import PriorityCard from '@/components/PriorityCard';

export default function WeekScreen() {
  const insets = useSafeAreaInsets();
  const { currentUser, currentPlan, updateTaskStatus, logout } = useApp();

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  if (!currentPlan || !currentPlan.published) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: insets.top + webTopInset }]}>
        <View style={styles.emptyContent}>
          <View style={styles.emptyIcon}>
            <Ionicons name="calendar-outline" size={40} color={Colors.light.textTertiary} />
          </View>
          <Text style={styles.emptyTitle}>No Weekly Plan</Text>
          <Text style={styles.emptySubtitle}>The weekly plan hasn't been published yet. Check back soon.</Text>
        </View>
      </View>
    );
  }

  const myPriorities = currentPlan.priorities.map(p => ({
    ...p,
    tasks: p.tasks.filter(t => {
      const matchById = t.assignedTo === currentUser?.id;
      const matchByName = t.assignedTo === currentUser?.name;
      return matchById || matchByName;
    }),
  })).filter(p => p.tasks.length > 0);

  const allMyTasks = myPriorities.flatMap(p => p.tasks);
  const doneCount = allMyTasks.filter(t => t.status === 'done').length;
  const totalCount = allMyTasks.length;
  const progress = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>This Week</Text>
            <Text style={styles.subtitle}>
              Week of {new Date(currentPlan.weekStart).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}
            </Text>
          </View>
        </View>

        <View style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressTitle}>Your Progress</Text>
            <Text style={styles.progressPercent}>{progress}%</Text>
          </View>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.progressLabel}>{doneCount} of {totalCount} tasks completed</Text>
        </View>

        {myPriorities.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your Priorities</Text>
            <View style={styles.prioritiesList}>
              {myPriorities.map((priority, index) => (
                <PriorityCard
                  key={priority.id}
                  priority={priority}
                  index={index}
                  onTaskStatusChange={updateTaskStatus}
                  showAssignee={false}
                />
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.noTasksCard}>
            <Ionicons name="checkmark-done-circle-outline" size={32} color={Colors.light.success} />
            <Text style={styles.noTasksText}>No tasks assigned to you this week</Text>
          </View>
        )}
      </ScrollView>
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
  progressCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    marginBottom: 24,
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
  progressLabel: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  section: {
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
  noTasksCard: {
    alignItems: 'center',
    gap: 8,
    padding: 32,
    backgroundColor: Colors.light.successLight,
    borderRadius: 14,
  },
  noTasksText: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.success,
  },
});
