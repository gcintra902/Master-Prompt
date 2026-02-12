import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, Pressable, Platform, TextInput, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { useApp, Role } from '@/lib/app-context';

const ROLES: { key: Role; title: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'owner', title: 'Owner', subtitle: 'Create plans & manage your team', icon: 'shield-checkmark-outline' },
  { key: 'manager', title: 'Manager', subtitle: 'Review plans & track progress', icon: 'people-outline' },
  { key: 'employee', title: 'Employee', subtitle: 'View tasks & update status', icon: 'person-outline' },
];

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { currentRole, isLoading, setRole } = useApp();
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [step, setStep] = useState<'role' | 'name'>('role');

  useEffect(() => {
    if (!isLoading && currentRole) {
      if (currentRole === 'owner' || currentRole === 'manager') {
        router.replace('/(owner-tabs)');
      } else {
        router.replace('/(employee-tabs)');
      }
    }
  }, [currentRole, isLoading]);

  if (isLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={Colors.light.accent} />
      </View>
    );
  }

  if (currentRole) return null;

  const handleRoleSelect = (role: Role) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedRole(role);
    setStep('name');
  };

  const handleContinue = () => {
    if (!selectedRole || !name.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setRole(selectedRole, name.trim());
  };

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top + webTopInset }]}>
      <LinearGradient
        colors={['#F0F4FF', '#F8FAFC', '#FFFFFF']}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <View style={styles.logoIcon}>
            <Ionicons name="analytics" size={28} color={Colors.light.accent} />
          </View>
          <Text style={styles.logoText}>AI Executive Planner</Text>
          <Text style={styles.logoSubtext}>Turn goals into clear weekly execution plans</Text>
        </View>

        {step === 'role' ? (
          <View style={styles.rolesContainer}>
            <Text style={styles.sectionTitle}>Select your role</Text>
            {ROLES.map((role) => (
              <Pressable
                key={role.key}
                onPress={() => handleRoleSelect(role.key)}
                style={({ pressed }) => [
                  styles.roleCard,
                  pressed && styles.roleCardPressed,
                ]}
              >
                <View style={styles.roleIconContainer}>
                  <Ionicons name={role.icon} size={22} color={Colors.light.accent} />
                </View>
                <View style={styles.roleContent}>
                  <Text style={styles.roleTitle}>{role.title}</Text>
                  <Text style={styles.roleSubtitle}>{role.subtitle}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.light.textTertiary} />
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.nameContainer}>
            <Pressable onPress={() => setStep('role')} style={styles.backButton}>
              <Ionicons name="arrow-back" size={20} color={Colors.light.text} />
            </Pressable>
            <Text style={styles.sectionTitle}>What's your name?</Text>
            <Text style={styles.sectionSubtitle}>
              Signing in as {selectedRole === 'owner' ? 'Owner' : selectedRole === 'manager' ? 'Manager' : 'Employee'}
            </Text>
            <TextInput
              style={styles.nameInput}
              placeholder="Enter your name"
              placeholderTextColor={Colors.light.textTertiary}
              value={name}
              onChangeText={setName}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleContinue}
            />
            <Pressable
              onPress={handleContinue}
              disabled={!name.trim()}
              style={({ pressed }) => [
                styles.continueButton,
                !name.trim() && styles.continueButtonDisabled,
                pressed && name.trim() ? styles.continueButtonPressed : null,
              ]}
            >
              <Text style={[styles.continueText, !name.trim() && styles.continueTextDisabled]}>Continue</Text>
              <Ionicons name="arrow-forward" size={18} color={name.trim() ? '#FFF' : Colors.light.textTertiary} />
            </Pressable>
          </View>
        )}
      </View>

      <View style={[styles.footer, { paddingBottom: Platform.OS === 'web' ? 34 + insets.bottom : insets.bottom + 16 }]}>
        <Text style={styles.footerText}>Powered by AI</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 48,
  },
  logoIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoText: {
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
    marginBottom: 6,
  },
  logoSubtext: {
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    textAlign: 'center',
  },
  rolesContainer: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    marginBottom: 8,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  roleCardPressed: {
    backgroundColor: Colors.light.borderLight,
    transform: [{ scale: 0.98 }],
  },
  roleIconContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleContent: {
    flex: 1,
    gap: 2,
  },
  roleTitle: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  roleSubtitle: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  nameContainer: {
    gap: 8,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  nameInput: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    fontSize: 16,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
    borderWidth: 1,
    borderColor: Colors.light.border,
    marginTop: 8,
  },
  continueButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.light.accent,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    marginTop: 12,
  },
  continueButtonDisabled: {
    backgroundColor: Colors.light.borderLight,
  },
  continueButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  continueText: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  continueTextDisabled: {
    color: Colors.light.textTertiary,
  },
  footer: {
    alignItems: 'center',
    paddingTop: 16,
  },
  footerText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
});
