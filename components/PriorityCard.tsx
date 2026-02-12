import React, { useState } from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import { Priority, TaskStatus } from '@/lib/app-context';
import TaskCard from './TaskCard';

interface PriorityCardProps {
  priority: Priority;
  index: number;
  onTaskStatusChange?: (taskId: string, status: TaskStatus) => void;
  showAssignee?: boolean;
}

const PRIORITY_ICONS: (keyof typeof Ionicons.glyphMap)[] = ['rocket-outline', 'trending-up-outline', 'star-outline'];
const PRIORITY_COLORS = [Colors.light.accent, Colors.light.success, Colors.light.warning];

export default function PriorityCard({ priority, index, onTaskStatusChange, showAssignee = true }: PriorityCardProps) {
  const [expanded, setExpanded] = useState(true);
  const color = PRIORITY_COLORS[index] || Colors.light.accent;
  const icon = PRIORITY_ICONS[index] || 'flag-outline';
  const completedCount = priority.tasks.filter(t => t.status === 'done').length;
  const totalCount = priority.tasks.length;

  return (
    <View style={styles.card}>
      <Pressable onPress={() => setExpanded(!expanded)} style={styles.header}>
        <View style={[styles.iconContainer, { backgroundColor: color + '18' }]}>
          <Ionicons name={icon} size={18} color={color} />
        </View>
        <View style={styles.headerContent}>
          <Text style={styles.priorityLabel}>Priority {index + 1}</Text>
          <Text style={styles.title}>{priority.title}</Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.progressBadge}>
            <Text style={styles.progressText}>{completedCount}/{totalCount}</Text>
          </View>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={Colors.light.textTertiary}
          />
        </View>
      </Pressable>

      <View style={styles.outcomeRow}>
        <Ionicons name="flag-outline" size={14} color={Colors.light.textSecondary} />
        <Text style={styles.outcomeText}>{priority.outcome}</Text>
      </View>

      {priority.reasoning ? (
        <View style={styles.reasoningRow}>
          <Ionicons name="bulb-outline" size={14} color={Colors.light.warning} />
          <Text style={styles.reasoningText}>{priority.reasoning}</Text>
        </View>
      ) : null}

      {expanded ? (
        <View style={styles.tasksContainer}>
          {priority.tasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              onStatusChange={onTaskStatusChange}
              showAssignee={showAssignee}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.light.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerContent: {
    flex: 1,
    gap: 2,
  },
  priorityLabel: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
    lineHeight: 22,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBadge: {
    backgroundColor: Colors.light.borderLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  progressText: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  outcomeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  outcomeText: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    flex: 1,
    lineHeight: 18,
  },
  reasoningRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    marginTop: -2,
  },
  reasoningText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
    flex: 1,
    lineHeight: 17,
    fontStyle: 'italic',
  },
  tasksContainer: {
    borderTopWidth: 1,
    borderTopColor: Colors.light.borderLight,
    padding: 12,
    gap: 8,
  },
});
