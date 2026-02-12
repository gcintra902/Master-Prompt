import React from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { Task, TaskStatus } from '@/lib/app-context';

interface TaskCardProps {
  task: Task;
  onStatusChange?: (taskId: string, status: TaskStatus) => void;
  showAssignee?: boolean;
  compact?: boolean;
  urgent?: boolean;
}

const STATUS_CONFIG: Record<TaskStatus, { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; label: string }> = {
  todo: { icon: 'ellipse-outline', color: Colors.light.textSecondary, bg: Colors.light.borderLight, label: 'To Do' },
  doing: { icon: 'time-outline', color: Colors.light.accent, bg: Colors.light.accentLight, label: 'In Progress' },
  done: { icon: 'checkmark-circle', color: Colors.light.success, bg: Colors.light.successLight, label: 'Done' },
};

const PRIORITY_COLORS: Record<string, string> = {
  High: Colors.light.high,
  Medium: Colors.light.medium,
  Low: Colors.light.low,
};

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: 'doing',
  doing: 'done',
  done: 'todo',
};

export default function TaskCard({ task, onStatusChange, showAssignee = false, compact = false, urgent = false }: TaskCardProps) {
  const statusConfig = STATUS_CONFIG[task.status];
  const priorityColor = PRIORITY_COLORS[task.priority] || Colors.light.textSecondary;

  const handleStatusPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onStatusChange?.(task.id, NEXT_STATUS[task.status]);
  };

  const dueDate = new Date(task.dueDate);
  const isOverdue = dueDate < new Date() && task.status !== 'done';
  const formattedDate = dueDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  return (
    <View style={[styles.card, compact && styles.cardCompact, urgent && styles.cardUrgent]}>
      <View style={styles.row}>
        <Pressable onPress={handleStatusPress} style={styles.statusButton} hitSlop={8}>
          <Ionicons name={statusConfig.icon} size={22} color={statusConfig.color} />
        </Pressable>
        <View style={styles.content}>
          <Text style={[styles.title, task.status === 'done' && styles.titleDone]} numberOfLines={2}>
            {task.title}
          </Text>
          {!compact && task.description ? (
            <Text style={styles.description} numberOfLines={2}>{task.description}</Text>
          ) : null}
          <View style={styles.meta}>
            <View style={[styles.priorityBadge, { backgroundColor: priorityColor + '18' }]}>
              <View style={[styles.priorityDot, { backgroundColor: priorityColor }]} />
              <Text style={[styles.priorityText, { color: priorityColor }]}>{task.priority}</Text>
            </View>
            <View style={[styles.dateBadge, isOverdue && styles.dateBadgeOverdue]}>
              <Ionicons name="calendar-outline" size={12} color={isOverdue ? Colors.light.error : Colors.light.textTertiary} />
              <Text style={[styles.dateText, isOverdue && styles.dateTextOverdue]}>{formattedDate}</Text>
            </View>
            {showAssignee ? (
              <View style={styles.assigneeBadge}>
                <Ionicons name="person-outline" size={12} color={Colors.light.textTertiary} />
                <Text style={styles.assigneeText} numberOfLines={1}>{task.assignedTo}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
      {urgent ? (
        <View style={styles.urgentBadge}>
          <Ionicons name="flash" size={10} color={Colors.light.warning} />
          <Text style={styles.urgentText}>Urgent</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  cardCompact: {
    padding: 12,
  },
  cardUrgent: {
    borderColor: Colors.light.warning + '40',
    borderLeftWidth: 3,
    borderLeftColor: Colors.light.warning,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  statusButton: {
    marginTop: 1,
  },
  content: {
    flex: 1,
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.text,
    lineHeight: 20,
  },
  titleDone: {
    textDecorationLine: 'line-through',
    color: Colors.light.textTertiary,
  },
  description: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    lineHeight: 18,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 2,
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  priorityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  priorityText: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateBadgeOverdue: {},
  dateText: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  dateTextOverdue: {
    color: Colors.light.error,
    fontFamily: 'Inter_500Medium',
  },
  assigneeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 120,
  },
  assigneeText: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  urgentBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.light.warningLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  urgentText: {
    fontSize: 10,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.warning,
  },
});
