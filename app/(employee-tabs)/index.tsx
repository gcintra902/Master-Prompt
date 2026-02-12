import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, Platform, ActivityIndicator, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import { useApp, Task } from '@/lib/app-context';
import TaskCard from '@/components/TaskCard';
import { apiRequest } from '@/lib/query-client';

export default function TodayScreen() {
  const insets = useSafeAreaInsets();
  const { currentUser, currentPlan, updateTaskStatus, getTodaysTasks, logout } = useApp();
  const [dailyMessage, setDailyMessage] = useState<string | null>(null);
  const [isLoadingFocus, setIsLoadingFocus] = useState(false);

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const memberName = currentUser?.name || '';
  const todayTasks = currentUser ? getTodaysTasks(currentUser.id) : [];

  const allMyTasks = currentPlan
    ? currentPlan.priorities.flatMap(p =>
        p.tasks.filter(t => {
          const matchById = t.assignedTo === currentUser?.id;
          const matchByName = t.assignedTo === currentUser?.name;
          return matchById || matchByName;
        })
      )
    : [];

  const urgentTasks = allMyTasks.filter(t => {
    const due = new Date(t.dueDate);
    const now = new Date();
    const diff = due.getTime() - now.getTime();
    const hoursUntilDue = diff / (1000 * 60 * 60);
    return hoursUntilDue <= 48 && t.status !== 'done';
  });

  const displayTasks = urgentTasks.length > 0 ? urgentTasks.slice(0, 5) : allMyTasks.filter(t => t.status !== 'done').slice(0, 5);

  const handleGenerateFocus = async () => {
    if (allMyTasks.length === 0) return;
    setIsLoadingFocus(true);
    try {
      const res = await apiRequest('POST', '/api/generate-daily-focus', {
        tasks: allMyTasks.map(t => ({ id: t.id, title: t.title, priority: t.priority, dueDate: t.dueDate, status: t.status })),
        memberName,
      });
      const data = await res.json();
      if (data.dailyMessage) {
        setDailyMessage(data.dailyMessage);
      }
    } catch (e) {
      console.error('Failed to generate daily focus:', e);
    } finally {
      setIsLoadingFocus(false);
    }
  };

  useEffect(() => {
    if (allMyTasks.length > 0 && !dailyMessage) {
      handleGenerateFocus();
    }
  }, [allMyTasks.length]);

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const doneToday = allMyTasks.filter(t => t.status === 'done').length;

  if (!currentPlan || !currentPlan.published) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: insets.top + webTopInset }]}>
        <View style={styles.emptyContent}>
          <View style={styles.emptyIcon}>
            <Ionicons name="hourglass-outline" size={40} color={Colors.light.textTertiary} />
          </View>
          <Text style={styles.emptyTitle}>No Plan Available</Text>
          <Text style={styles.emptySubtitle}>Your team lead hasn't published this week's plan yet. Check back soon.</Text>
          <Pressable onPress={logout} style={styles.logoutSmall}>
            <Ionicons name="log-out-outline" size={18} color={Colors.light.textSecondary} />
            <Text style={styles.logoutSmallText}>Switch Role</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hi, {memberName}</Text>
            <Text style={styles.dateText}>{dateStr}</Text>
          </View>
          <Pressable onPress={logout} style={styles.logoutButton} hitSlop={8}>
            <Ionicons name="log-out-outline" size={22} color={Colors.light.textSecondary} />
          </Pressable>
        </View>

        {dailyMessage ? (
          <View style={styles.messageCard}>
            <Ionicons name="bulb-outline" size={18} color={Colors.light.warning} />
            <Text style={styles.messageText}>{dailyMessage}</Text>
          </View>
        ) : null}

        <View style={styles.quickStats}>
          <View style={styles.quickStatItem}>
            <Text style={styles.quickStatValue}>{displayTasks.length}</Text>
            <Text style={styles.quickStatLabel}>Focus Today</Text>
          </View>
          <View style={styles.quickStatDivider} />
          <View style={styles.quickStatItem}>
            <Text style={[styles.quickStatValue, { color: Colors.light.success }]}>{doneToday}</Text>
            <Text style={styles.quickStatLabel}>Completed</Text>
          </View>
          <View style={styles.quickStatDivider} />
          <View style={styles.quickStatItem}>
            <Text style={[styles.quickStatValue, { color: urgentTasks.length > 0 ? Colors.light.error : Colors.light.textTertiary }]}>{urgentTasks.length}</Text>
            <Text style={styles.quickStatLabel}>Urgent</Text>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Today's Focus</Text>
            {isLoadingFocus ? <ActivityIndicator size="small" color={Colors.light.accent} /> : null}
          </View>
          {displayTasks.length > 0 ? (
            <View style={styles.tasksList}>
              {displayTasks.map(task => (
                <TaskCard
                  key={task.id}
                  task={task}
                  onStatusChange={updateTaskStatus}
                  urgent={urgentTasks.some(u => u.id === task.id)}
                />
              ))}
            </View>
          ) : (
            <View style={styles.allDoneCard}>
              <Ionicons name="checkmark-done-circle-outline" size={32} color={Colors.light.success} />
              <Text style={styles.allDoneText}>All caught up for today</Text>
            </View>
          )}
        </View>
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
  logoutSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: Colors.light.borderLight,
  },
  logoutSmallText: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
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
  greeting: {
    fontSize: 26,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  dateText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    marginTop: 4,
  },
  logoutButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.light.warningLight,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  messageText: {
    flex: 1,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
    lineHeight: 19,
  },
  quickStats: {
    flexDirection: 'row',
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    marginBottom: 24,
  },
  quickStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  quickStatDivider: {
    width: 1,
    backgroundColor: Colors.light.borderLight,
  },
  quickStatValue: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  quickStatLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  tasksList: {
    gap: 10,
  },
  allDoneCard: {
    alignItems: 'center',
    gap: 8,
    padding: 32,
    backgroundColor: Colors.light.successLight,
    borderRadius: 14,
  },
  allDoneText: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.success,
  },
});
