import React, { useState } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, TextInput, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { useApp, Property } from '@/lib/app-context';

const STATUS_CONFIG = {
  planning: { label: 'Planning', color: Colors.light.warning, bg: Colors.light.warningLight },
  in_progress: { label: 'In Progress', color: Colors.light.accent, bg: Colors.light.accentLight },
  completed: { label: 'Completed', color: Colors.light.success, bg: Colors.light.successLight },
};

function PropertyCard({ property, onPress, onDelete }: { property: Property; onPress: () => void; onDelete: () => void }) {
  const statusCfg = STATUS_CONFIG[property.status];
  const eventCount = property.events.length;
  const completedEvents = property.events.filter(e => e.status === 'completed').length;
  const progress = eventCount > 0 ? Math.round((completedEvents / eventCount) * 100) : 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.propertyCard, pressed && styles.propertyCardPressed]}
    >
      <View style={styles.propertyHeader}>
        <View style={styles.propertyIconContainer}>
          <Ionicons name="home-outline" size={20} color={Colors.light.accent} />
        </View>
        <View style={styles.propertyInfo}>
          <Text style={styles.propertyName} numberOfLines={1}>{property.name}</Text>
          <Text style={styles.propertyAddress} numberOfLines={1}>{property.address}</Text>
        </View>
        <Pressable onPress={onDelete} hitSlop={12} style={styles.deleteBtn}>
          <Ionicons name="trash-outline" size={16} color={Colors.light.textTertiary} />
        </Pressable>
      </View>

      <View style={styles.propertyMeta}>
        <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
          <View style={[styles.statusDot, { backgroundColor: statusCfg.color }]} />
          <Text style={[styles.statusText, { color: statusCfg.color }]}>{statusCfg.label}</Text>
        </View>
        <View style={styles.eventCount}>
          <Ionicons name="git-commit-outline" size={14} color={Colors.light.textTertiary} />
          <Text style={styles.eventCountText}>{eventCount} events</Text>
        </View>
      </View>

      {eventCount > 0 ? (
        <View style={styles.miniProgress}>
          <View style={styles.miniProgressBar}>
            <View style={[styles.miniProgressFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.miniProgressText}>{progress}%</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function TimelineListScreen() {
  const insets = useSafeAreaInsets();
  const { properties, addProperty, removeProperty } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const filteredProperties = searchQuery.trim()
    ? properties.filter(p =>
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.address.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : properties;

  const handleAdd = () => {
    if (!newName.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    addProperty(newName.trim(), newAddress.trim());
    setNewName('');
    setNewAddress('');
    setShowAdd(false);
  };

  const handleDelete = (property: Property) => {
    Alert.alert(
      'Remove Property',
      `Remove "${property.name}" and all its timeline events?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            removeProperty(property.id);
          },
        },
      ]
    );
  };

  const handlePropertyPress = (property: Property) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: '/property/[id]', params: { id: property.id } });
  };

  const planningCount = properties.filter(p => p.status === 'planning').length;
  const inProgressCount = properties.filter(p => p.status === 'in_progress').length;
  const completedCount = properties.filter(p => p.status === 'completed').length;

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredProperties}
        keyExtractor={item => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.headerSection}>
            <View style={styles.header}>
              <View>
                <Text style={styles.title}>Timeline</Text>
                <Text style={styles.subtitle}>{properties.length} properties</Text>
              </View>
              <Pressable
                onPress={() => { setShowAdd(!showAdd); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                style={styles.addButton}
              >
                <Ionicons name={showAdd ? 'close' : 'add'} size={22} color="#FFF" />
              </Pressable>
            </View>

            <View style={styles.statsRow}>
              <View style={[styles.miniStat, { backgroundColor: Colors.light.warningLight }]}>
                <Text style={[styles.miniStatValue, { color: Colors.light.warning }]}>{planningCount}</Text>
                <Text style={styles.miniStatLabel}>Planning</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: Colors.light.accentLight }]}>
                <Text style={[styles.miniStatValue, { color: Colors.light.accent }]}>{inProgressCount}</Text>
                <Text style={styles.miniStatLabel}>In Progress</Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: Colors.light.successLight }]}>
                <Text style={[styles.miniStatValue, { color: Colors.light.success }]}>{completedCount}</Text>
                <Text style={styles.miniStatLabel}>Completed</Text>
              </View>
            </View>

            {showAdd ? (
              <View style={styles.addForm}>
                <Text style={styles.addFormTitle}>Add New Property</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Property name (e.g., Maple Heights Unit 12)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newName}
                  onChangeText={setNewName}
                  autoFocus
                />
                <TextInput
                  style={styles.input}
                  placeholder="Address (e.g., 123 Main St, City)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={newAddress}
                  onChangeText={setNewAddress}
                />
                <Pressable
                  onPress={handleAdd}
                  disabled={!newName.trim()}
                  style={[styles.addConfirmButton, !newName.trim() && styles.addConfirmDisabled]}
                >
                  <Ionicons name="add-circle" size={18} color="#FFF" />
                  <Text style={styles.addConfirmText}>Add Property</Text>
                </Pressable>
              </View>
            ) : null}

            {properties.length > 3 ? (
              <View style={styles.searchContainer}>
                <Ionicons name="search-outline" size={18} color={Colors.light.textTertiary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search properties..."
                  placeholderTextColor={Colors.light.textTertiary}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.trim() ? (
                  <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={Colors.light.textTertiary} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <PropertyCard
            property={item}
            onPress={() => handlePropertyPress(item)}
            onDelete={() => handleDelete(item)}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons name="home-outline" size={36} color={Colors.light.textTertiary} />
            </View>
            <Text style={styles.emptyTitle}>No Properties Yet</Text>
            <Text style={styles.emptySubtitle}>
              Add your first property to start tracking development timelines
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.background,
  },
  listContent: {
    paddingHorizontal: 20,
  },
  headerSection: {
    gap: 16,
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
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
  addButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.light.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  miniStat: {
    flex: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  miniStatValue: {
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
  },
  miniStatLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  addForm: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  addFormTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  input: {
    backgroundColor: Colors.light.borderLight,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  addConfirmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.light.accent,
    borderRadius: 10,
    paddingVertical: 13,
  },
  addConfirmDisabled: {
    opacity: 0.5,
  },
  addConfirmText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.light.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  propertyCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,
    gap: 12,
  },
  propertyCardPressed: {
    backgroundColor: Colors.light.borderLight,
    transform: [{ scale: 0.98 }],
  },
  propertyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  propertyIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: Colors.light.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyInfo: {
    flex: 1,
    gap: 2,
  },
  propertyName: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  propertyAddress: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
  },
  eventCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  eventCountText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  miniProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniProgressBar: {
    flex: 1,
    height: 4,
    backgroundColor: Colors.light.borderLight,
    borderRadius: 2,
    overflow: 'hidden',
  },
  miniProgressFill: {
    height: '100%',
    backgroundColor: Colors.light.success,
    borderRadius: 2,
  },
  miniProgressText: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
    width: 32,
    textAlign: 'right',
  },
  separator: {
    height: 10,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 10,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 19,
  },
});
