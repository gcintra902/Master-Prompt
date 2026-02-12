import React, { useState, useRef } from 'react';
import { StyleSheet, Text, View, TextInput, Pressable, ScrollView, Platform, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { useApp, WeeklyPlan, WeeklyInput } from '@/lib/app-context';
import { apiRequest } from '@/lib/query-client';

export default function PlanningScreen() {
  const insets = useSafeAreaInsets();
  const { teamMembers, savePlan, currentUser, logout } = useApp();
  const [isGenerating, setIsGenerating] = useState(false);

  const [revenueGoal, setRevenueGoal] = useState('');
  const [objectives, setObjectives] = useState<string[]>(['', '', '']);
  const [deadlines, setDeadlines] = useState<string[]>(['', '']);
  const [bottlenecks, setBottlenecks] = useState<string[]>(['']);
  const [events, setEvents] = useState<string[]>(['']);

  const updateArray = (arr: string[], index: number, value: string, setter: (a: string[]) => void) => {
    const updated = [...arr];
    updated[index] = value;
    setter(updated);
  };

  const addField = (arr: string[], setter: (a: string[]) => void, max: number) => {
    if (arr.length < max) {
      setter([...arr, '']);
    }
  };

  const handleGenerate = async () => {
    if (!revenueGoal.trim()) {
      Alert.alert('Missing Information', 'Please enter a revenue goal to continue.');
      return;
    }
    const filledObjectives = objectives.filter(o => o.trim());
    if (filledObjectives.length === 0) {
      Alert.alert('Missing Information', 'Please enter at least one objective.');
      return;
    }

    setIsGenerating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    try {
      const res = await apiRequest('POST', '/api/generate-plan', {
        revenueGoal: revenueGoal.trim(),
        objectives: objectives.filter(o => o.trim()),
        deadlines: deadlines.filter(d => d.trim()),
        bottlenecks: bottlenecks.filter(b => b.trim()),
        events: events.filter(e => e.trim()),
        teamMembers: teamMembers.map(m => ({ id: m.id, name: m.name, role: m.role })),
      });

      const data = await res.json();

      const plan: WeeklyPlan = {
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        weekStart: new Date().toISOString().split('T')[0],
        revenueGoal: revenueGoal.trim(),
        priorities: data.priorities.map((p: any) => ({
          ...p,
          tasks: p.tasks.map((t: any) => ({
            ...t,
            status: t.status || 'todo',
          })),
        })),
        published: false,
        createdAt: new Date().toISOString(),
      };

      await savePlan(plan);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Plan Generated', 'Your weekly plan is ready. Check the Dashboard tab to review and publish it.');
    } catch (error) {
      console.error('Failed to generate plan:', error);
      Alert.alert('Error', 'Failed to generate plan. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Weekly Planning</Text>
            <Text style={styles.subtitle}>Fill in your goals for this week</Text>
          </View>
          <Pressable onPress={logout} style={styles.logoutButton} hitSlop={8}>
            <Ionicons name="log-out-outline" size={22} color={Colors.light.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="cash-outline" size={18} color={Colors.light.accent} />
            <Text style={styles.sectionTitle}>Revenue Goal</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder="e.g., $50,000 in new sales"
            placeholderTextColor={Colors.light.textTertiary}
            value={revenueGoal}
            onChangeText={setRevenueGoal}
          />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="flag-outline" size={18} color={Colors.light.accent} />
            <Text style={styles.sectionTitle}>Key Objectives</Text>
            <Text style={styles.sectionHint}>(max 5)</Text>
          </View>
          {objectives.map((obj, i) => (
            <TextInput
              key={i}
              style={styles.input}
              placeholder={`Objective ${i + 1}`}
              placeholderTextColor={Colors.light.textTertiary}
              value={obj}
              onChangeText={(v) => updateArray(objectives, i, v, setObjectives)}
            />
          ))}
          {objectives.length < 5 ? (
            <Pressable onPress={() => addField(objectives, setObjectives, 5)} style={styles.addButton}>
              <Ionicons name="add-circle-outline" size={18} color={Colors.light.accent} />
              <Text style={styles.addButtonText}>Add objective</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="time-outline" size={18} color={Colors.light.warning} />
            <Text style={styles.sectionTitle}>Deadlines</Text>
          </View>
          {deadlines.map((d, i) => (
            <TextInput
              key={i}
              style={styles.input}
              placeholder={`Deadline ${i + 1}`}
              placeholderTextColor={Colors.light.textTertiary}
              value={d}
              onChangeText={(v) => updateArray(deadlines, i, v, setDeadlines)}
            />
          ))}
          {deadlines.length < 5 ? (
            <Pressable onPress={() => addField(deadlines, setDeadlines, 5)} style={styles.addButton}>
              <Ionicons name="add-circle-outline" size={18} color={Colors.light.accent} />
              <Text style={styles.addButtonText}>Add deadline</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="warning-outline" size={18} color={Colors.light.error} />
            <Text style={styles.sectionTitle}>Current Bottlenecks</Text>
          </View>
          {bottlenecks.map((b, i) => (
            <TextInput
              key={i}
              style={styles.input}
              placeholder={`Bottleneck ${i + 1}`}
              placeholderTextColor={Colors.light.textTertiary}
              value={b}
              onChangeText={(v) => updateArray(bottlenecks, i, v, setBottlenecks)}
            />
          ))}
          {bottlenecks.length < 3 ? (
            <Pressable onPress={() => addField(bottlenecks, setBottlenecks, 3)} style={styles.addButton}>
              <Ionicons name="add-circle-outline" size={18} color={Colors.light.accent} />
              <Text style={styles.addButtonText}>Add bottleneck</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="calendar-outline" size={18} color={Colors.light.success} />
            <Text style={styles.sectionTitle}>Upcoming Events</Text>
          </View>
          {events.map((e, i) => (
            <TextInput
              key={i}
              style={styles.input}
              placeholder={`Event ${i + 1}`}
              placeholderTextColor={Colors.light.textTertiary}
              value={e}
              onChangeText={(v) => updateArray(events, i, v, setEvents)}
            />
          ))}
          {events.length < 3 ? (
            <Pressable onPress={() => addField(events, setEvents, 3)} style={styles.addButton}>
              <Ionicons name="add-circle-outline" size={18} color={Colors.light.accent} />
              <Text style={styles.addButtonText}>Add event</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.teamPreview}>
          <View style={styles.sectionHeader}>
            <Ionicons name="people-outline" size={18} color={Colors.light.accent} />
            <Text style={styles.sectionTitle}>Team ({teamMembers.length})</Text>
          </View>
          <View style={styles.teamChips}>
            {teamMembers.map(m => (
              <View key={m.id} style={styles.teamChip}>
                <Text style={styles.teamChipText}>{m.name}</Text>
                <Text style={styles.teamChipRole}>{m.role}</Text>
              </View>
            ))}
          </View>
        </View>

        <Pressable
          onPress={handleGenerate}
          disabled={isGenerating}
          style={({ pressed }) => [
            styles.generateButton,
            isGenerating && styles.generateButtonDisabled,
            pressed && !isGenerating ? styles.generateButtonPressed : null,
          ]}
        >
          {isGenerating ? (
            <>
              <ActivityIndicator size="small" color="#FFF" />
              <Text style={styles.generateText}>Generating Plan...</Text>
            </>
          ) : (
            <>
              <Ionicons name="sparkles" size={20} color="#FFF" />
              <Text style={styles.generateText}>Generate Weekly Plan</Text>
            </>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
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
    marginBottom: 24,
  },
  greeting: {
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
  logoutButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    marginBottom: 24,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  sectionHint: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  input: {
    backgroundColor: Colors.light.surface,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  addButtonText: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.accent,
  },
  teamPreview: {
    marginBottom: 24,
  },
  teamChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  teamChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.light.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  teamChipText: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.text,
  },
  teamChipRole: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
    textTransform: 'capitalize',
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.primary,
    borderRadius: 14,
    padding: 18,
    gap: 10,
    marginTop: 8,
    marginBottom: 20,
  },
  generateButtonDisabled: {
    opacity: 0.7,
  },
  generateButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  generateText: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
});
