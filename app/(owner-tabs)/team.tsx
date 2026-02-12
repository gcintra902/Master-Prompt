import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, Pressable, TextInput, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { useApp, Role, TeamMember, TaskStatus } from '@/lib/app-context';

export default function TeamScreen() {
  const insets = useSafeAreaInsets();
  const { teamMembers, addTeamMember, removeTeamMember, currentPlan, logout } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<Role>('employee');

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const handleAdd = () => {
    if (!newName.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    addTeamMember(newName.trim(), newRole);
    setNewName('');
    setShowAdd(false);
  };

  const handleRemove = (member: TeamMember) => {
    Alert.alert(
      'Remove Team Member',
      `Remove ${member.name} from the team?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            removeTeamMember(member.id);
          },
        },
      ]
    );
  };

  const getMemberStats = (memberId: string) => {
    if (!currentPlan) return { total: 0, done: 0, doing: 0, todo: 0 };
    const tasks = currentPlan.priorities.flatMap(p => p.tasks.filter(t => t.assignedTo === teamMembers.find(m => m.id === memberId)?.name));
    return {
      total: tasks.length,
      done: tasks.filter(t => t.status === 'done').length,
      doing: tasks.filter(t => t.status === 'doing').length,
      todo: tasks.filter(t => t.status === 'todo').length,
    };
  };

  const ROLE_COLORS: Record<string, string> = {
    owner: Colors.light.primary,
    manager: Colors.light.accent,
    employee: Colors.light.textSecondary,
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Team</Text>
            <Text style={styles.subtitle}>{teamMembers.length} members</Text>
          </View>
          <Pressable
            onPress={() => { setShowAdd(!showAdd); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
            style={styles.addMemberButton}
          >
            <Ionicons name={showAdd ? 'close' : 'person-add-outline'} size={20} color={Colors.light.accent} />
          </Pressable>
        </View>

        {showAdd ? (
          <View style={styles.addForm}>
            <TextInput
              style={styles.addInput}
              placeholder="Team member name"
              placeholderTextColor={Colors.light.textTertiary}
              value={newName}
              onChangeText={setNewName}
              autoFocus
            />
            <View style={styles.roleSelector}>
              {(['manager', 'employee'] as Role[]).map(role => (
                <Pressable
                  key={role}
                  onPress={() => setNewRole(role)}
                  style={[styles.roleOption, newRole === role && styles.roleOptionSelected]}
                >
                  <Text style={[styles.roleOptionText, newRole === role && styles.roleOptionTextSelected]}>
                    {role.charAt(0).toUpperCase() + role.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={handleAdd}
              disabled={!newName.trim()}
              style={[styles.addConfirmButton, !newName.trim() && styles.addConfirmButtonDisabled]}
            >
              <Text style={styles.addConfirmText}>Add Member</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.membersList}>
          {teamMembers.map(member => {
            const stats = getMemberStats(member.id);
            return (
              <View key={member.id} style={styles.memberCard}>
                <View style={styles.memberHeader}>
                  <View style={[styles.memberAvatar, { backgroundColor: ROLE_COLORS[member.role] + '18' }]}>
                    <Text style={[styles.memberInitial, { color: ROLE_COLORS[member.role] }]}>
                      {member.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName}>{member.name}</Text>
                    <View style={[styles.roleBadge, { backgroundColor: ROLE_COLORS[member.role] + '18' }]}>
                      <Text style={[styles.roleBadgeText, { color: ROLE_COLORS[member.role] }]}>
                        {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                      </Text>
                    </View>
                  </View>
                  <Pressable onPress={() => handleRemove(member)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={Colors.light.textTertiary} />
                  </Pressable>
                </View>
                {stats.total > 0 ? (
                  <View style={styles.memberStats}>
                    <View style={styles.memberStatItem}>
                      <Text style={styles.memberStatValue}>{stats.total}</Text>
                      <Text style={styles.memberStatLabel}>Tasks</Text>
                    </View>
                    <View style={styles.memberStatItem}>
                      <Text style={[styles.memberStatValue, { color: Colors.light.success }]}>{stats.done}</Text>
                      <Text style={styles.memberStatLabel}>Done</Text>
                    </View>
                    <View style={styles.memberStatItem}>
                      <Text style={[styles.memberStatValue, { color: Colors.light.accent }]}>{stats.doing}</Text>
                      <Text style={styles.memberStatLabel}>Active</Text>
                    </View>
                    <View style={styles.memberStatItem}>
                      <Text style={[styles.memberStatValue, { color: Colors.light.textTertiary }]}>{stats.todo}</Text>
                      <Text style={styles.memberStatLabel}>To Do</Text>
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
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
  addMemberButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addForm: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  addInput: {
    backgroundColor: Colors.light.borderLight,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  roleSelector: {
    flexDirection: 'row',
    gap: 8,
  },
  roleOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
  },
  roleOptionSelected: {
    backgroundColor: Colors.light.accentLight,
  },
  roleOptionText: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  roleOptionTextSelected: {
    color: Colors.light.accent,
  },
  addConfirmButton: {
    backgroundColor: Colors.light.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  addConfirmButtonDisabled: {
    opacity: 0.5,
  },
  addConfirmText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  membersList: {
    gap: 12,
  },
  memberCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    gap: 12,
  },
  memberHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  memberAvatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberInitial: {
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  memberInfo: {
    flex: 1,
    gap: 4,
  },
  memberName: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  roleBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roleBadgeText: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  memberStats: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: Colors.light.borderLight,
    paddingTop: 12,
  },
  memberStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  memberStatValue: {
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  memberStatLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
});
