import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, TextInput, Platform, Alert, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';
import { useApp, TimelineEvent, TimelineEventStatus, Property } from '@/lib/app-context';

const EVENT_STATUS_CONFIG: Record<TimelineEventStatus, { label: string; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  pending: { label: 'Pending', color: Colors.light.textSecondary, bg: Colors.light.borderLight, icon: 'ellipse-outline' },
  in_progress: { label: 'In Progress', color: Colors.light.accent, bg: Colors.light.accentLight, icon: 'time-outline' },
  completed: { label: 'Completed', color: Colors.light.success, bg: Colors.light.successLight, icon: 'checkmark-circle' },
  delayed: { label: 'Delayed', color: Colors.light.error, bg: Colors.light.errorLight, icon: 'alert-circle' },
};

const CATEGORIES = [
  'Permits & Approvals',
  'Foundation',
  'Framing',
  'Plumbing',
  'Electrical',
  'HVAC',
  'Roofing',
  'Interior',
  'Exterior',
  'Landscaping',
  'Inspection',
  'Handover',
  'Other',
];

const PROPERTY_STATUSES: Property['status'][] = ['planning', 'in_progress', 'completed'];
const PROPERTY_STATUS_LABELS: Record<Property['status'], string> = {
  planning: 'Planning',
  in_progress: 'In Progress',
  completed: 'Completed',
};

function TimelineEventItem({
  event,
  isLast,
  onStatusChange,
  onDelete,
}: {
  event: TimelineEvent;
  isLast: boolean;
  onStatusChange: (status: TimelineEventStatus) => void;
  onDelete: () => void;
}) {
  const cfg = EVENT_STATUS_CONFIG[event.status];
  const eventDate = new Date(event.date);
  const formattedDate = eventDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const isPast = eventDate < new Date();

  const cycleStatus = () => {
    const statuses: TimelineEventStatus[] = ['pending', 'in_progress', 'completed', 'delayed'];
    const currentIdx = statuses.indexOf(event.status);
    const nextStatus = statuses[(currentIdx + 1) % statuses.length];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onStatusChange(nextStatus);
  };

  return (
    <View style={styles.timelineItem}>
      <View style={styles.timelineLine}>
        <View style={[styles.timelineDot, { backgroundColor: cfg.color }]}>
          <Ionicons name={cfg.icon} size={12} color="#FFF" />
        </View>
        {!isLast ? <View style={styles.timelineConnector} /> : null}
      </View>
      <View style={[styles.timelineContent, isLast && styles.timelineContentLast]}>
        <View style={styles.eventCard}>
          <View style={styles.eventHeader}>
            <View style={styles.eventTitleRow}>
              <Text style={styles.eventTitle} numberOfLines={2}>{event.title}</Text>
              <Pressable onPress={onDelete} hitSlop={10}>
                <Ionicons name="close" size={16} color={Colors.light.textTertiary} />
              </Pressable>
            </View>
            {event.description ? (
              <Text style={styles.eventDescription} numberOfLines={3}>{event.description}</Text>
            ) : null}
            <View style={styles.eventMeta}>
              <View style={styles.eventDateRow}>
                <Ionicons name="calendar-outline" size={12} color={Colors.light.textTertiary} />
                <Text style={[styles.eventDate, isPast && event.status !== 'completed' && styles.eventDatePast]}>
                  {formattedDate}
                </Text>
              </View>
              <View style={[styles.categoryBadge]}>
                <Text style={styles.categoryText}>{event.category}</Text>
              </View>
            </View>
          </View>
          <Pressable onPress={cycleStatus} style={[styles.statusChip, { backgroundColor: cfg.bg }]}>
            <Ionicons name={cfg.icon} size={13} color={cfg.color} />
            <Text style={[styles.statusChipText, { color: cfg.color }]}>{cfg.label}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export default function PropertyDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getProperty, addTimelineEvent, updateTimelineEvent, removeTimelineEvent, updateProperty } = useApp();
  const property = getProperty(id);

  const [showAddEvent, setShowAddEvent] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventCategory, setEventCategory] = useState('Other');

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  if (!property) {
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

  const sortedEvents = useMemo(() => {
    return [...property.events].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [property.events]);

  const completedEvents = property.events.filter(e => e.status === 'completed').length;
  const totalEvents = property.events.length;
  const progress = totalEvents > 0 ? Math.round((completedEvents / totalEvents) * 100) : 0;

  const handleAddEvent = () => {
    if (!eventTitle.trim()) return;

    const dateToUse = eventDate.trim() || new Date().toISOString().split('T')[0];

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    addTimelineEvent(property.id, {
      title: eventTitle.trim(),
      description: eventDesc.trim(),
      date: dateToUse,
      status: 'pending',
      category: eventCategory,
    });
    setEventTitle('');
    setEventDesc('');
    setEventDate('');
    setEventCategory('Other');
    setShowAddEvent(false);
  };

  const handleDeleteEvent = (eventId: string) => {
    Alert.alert('Remove Event', 'Remove this timeline event?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          removeTimelineEvent(property.id, eventId);
        },
      },
    ]);
  };

  const handleStatusChange = (eventId: string, status: TimelineEventStatus) => {
    updateTimelineEvent(property.id, eventId, { status });
  };

  const cyclePropertyStatus = () => {
    const currentIdx = PROPERTY_STATUSES.indexOf(property.status);
    const nextStatus = PROPERTY_STATUSES[(currentIdx + 1) % PROPERTY_STATUSES.length];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    updateProperty(property.id, { status: nextStatus });
  };

  const statusCfg = {
    planning: { color: Colors.light.warning, bg: Colors.light.warningLight },
    in_progress: { color: Colors.light.accent, bg: Colors.light.accentLight },
    completed: { color: Colors.light.success, bg: Colors.light.successLight },
  }[property.status];

  return (
    <View style={styles.container}>
      <FlatList
        data={sortedEvents}
        keyExtractor={item => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: insets.top + webTopInset + 16, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.headerSection}>
            <View style={styles.navRow}>
              <Pressable onPress={() => router.back()} style={styles.backButton}>
                <Ionicons name="arrow-back" size={20} color={Colors.light.text} />
              </Pressable>
              <Pressable
                onPress={() => { setShowAddEvent(!showAddEvent); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                style={styles.addEventBtn}
              >
                <Ionicons name={showAddEvent ? 'close' : 'add'} size={20} color="#FFF" />
              </Pressable>
            </View>

            <View style={styles.propertyDetail}>
              <Text style={styles.propertyTitle}>{property.name}</Text>
              {property.address ? (
                <View style={styles.addressRow}>
                  <Ionicons name="location-outline" size={14} color={Colors.light.textSecondary} />
                  <Text style={styles.addressText}>{property.address}</Text>
                </View>
              ) : null}
              <Pressable onPress={cyclePropertyStatus} style={[styles.propertyStatusBadge, { backgroundColor: statusCfg.bg }]}>
                <View style={[styles.propertyStatusDot, { backgroundColor: statusCfg.color }]} />
                <Text style={[styles.propertyStatusText, { color: statusCfg.color }]}>
                  {PROPERTY_STATUS_LABELS[property.status]}
                </Text>
                <Ionicons name="chevron-forward" size={12} color={statusCfg.color} />
              </Pressable>
            </View>

            {totalEvents > 0 ? (
              <View style={styles.progressCard}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressTitle}>Progress</Text>
                  <Text style={styles.progressPercent}>{progress}%</Text>
                </View>
                <View style={styles.progressBar}>
                  <View style={[styles.progressFill, { width: `${progress}%` }]} />
                </View>
                <Text style={styles.progressLabel}>{completedEvents} of {totalEvents} milestones completed</Text>
              </View>
            ) : null}

            {showAddEvent ? (
              <View style={styles.addEventForm}>
                <Text style={styles.formTitle}>Add Timeline Event</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="Event title (e.g., Foundation Pour)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={eventTitle}
                  onChangeText={setEventTitle}
                  autoFocus
                />
                <TextInput
                  style={[styles.formInput, styles.formInputMulti]}
                  placeholder="Description (optional)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={eventDesc}
                  onChangeText={setEventDesc}
                  multiline
                  numberOfLines={3}
                />
                <TextInput
                  style={styles.formInput}
                  placeholder="Date (YYYY-MM-DD)"
                  placeholderTextColor={Colors.light.textTertiary}
                  value={eventDate}
                  onChangeText={setEventDate}
                  keyboardType="numbers-and-punctuation"
                />
                <Text style={styles.categoryLabel}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll}>
                  <View style={styles.categoryRow}>
                    {CATEGORIES.map(cat => (
                      <Pressable
                        key={cat}
                        onPress={() => setEventCategory(cat)}
                        style={[styles.categoryOption, eventCategory === cat && styles.categoryOptionSelected]}
                      >
                        <Text style={[styles.categoryOptionText, eventCategory === cat && styles.categoryOptionTextSelected]}>
                          {cat}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
                <Pressable
                  onPress={handleAddEvent}
                  disabled={!eventTitle.trim()}
                  style={[styles.addEventConfirm, !eventTitle.trim() && styles.addEventConfirmDisabled]}
                >
                  <Ionicons name="add-circle" size={18} color="#FFF" />
                  <Text style={styles.addEventConfirmText}>Add Event</Text>
                </Pressable>
              </View>
            ) : null}

            {sortedEvents.length > 0 ? (
              <Text style={styles.timelineTitle}>Timeline</Text>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <TimelineEventItem
            event={item}
            isLast={index === sortedEvents.length - 1}
            onStatusChange={(status) => handleStatusChange(item.id, status)}
            onDelete={() => handleDeleteEvent(item.id)}
          />
        )}
        ListEmptyComponent={
          !showAddEvent ? (
            <View style={styles.emptyTimeline}>
              <View style={styles.emptyTimelineIcon}>
                <Ionicons name="git-commit-outline" size={32} color={Colors.light.textTertiary} />
              </View>
              <Text style={styles.emptyTimelineTitle}>No Events Yet</Text>
              <Text style={styles.emptyTimelineSubtitle}>
                Tap the + button to add milestones and events to this property's timeline
              </Text>
            </View>
          ) : null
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
  addEventBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.light.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyDetail: {
    gap: 8,
  },
  propertyTitle: {
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
    color: Colors.light.text,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addressText: {
    fontSize: 14,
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
    marginTop: 4,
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
  progressLabel: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
  },
  addEventForm: {
    backgroundColor: Colors.light.surface,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.light.border,
  },
  formTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  formInput: {
    backgroundColor: Colors.light.borderLight,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.text,
  },
  formInputMulti: {
    minHeight: 60,
    textAlignVertical: 'top',
  },
  categoryLabel: {
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  categoryScroll: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 6,
    paddingRight: 16,
  },
  categoryOption: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: Colors.light.borderLight,
  },
  categoryOptionSelected: {
    backgroundColor: Colors.light.accentLight,
  },
  categoryOptionText: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  categoryOptionTextSelected: {
    color: Colors.light.accent,
  },
  addEventConfirm: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.light.accent,
    borderRadius: 10,
    paddingVertical: 13,
  },
  addEventConfirmDisabled: {
    opacity: 0.5,
  },
  addEventConfirmText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFF',
  },
  timelineTitle: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
    marginTop: 4,
  },
  timelineItem: {
    flexDirection: 'row',
  },
  timelineLine: {
    width: 30,
    alignItems: 'center',
  },
  timelineDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  timelineConnector: {
    width: 2,
    flex: 1,
    backgroundColor: Colors.light.border,
    marginTop: -2,
  },
  timelineContent: {
    flex: 1,
    paddingLeft: 12,
    paddingBottom: 20,
  },
  timelineContentLast: {
    paddingBottom: 8,
  },
  eventCard: {
    backgroundColor: Colors.light.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.light.border,
    gap: 10,
  },
  eventHeader: {
    gap: 6,
  },
  eventTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  eventTitle: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
    lineHeight: 20,
  },
  eventDescription: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    lineHeight: 17,
  },
  eventMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  eventDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  eventDate: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textTertiary,
  },
  eventDatePast: {
    color: Colors.light.error,
  },
  categoryBadge: {
    backgroundColor: Colors.light.borderLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  categoryText: {
    fontSize: 10,
    fontFamily: 'Inter_500Medium',
    color: Colors.light.textSecondary,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusChipText: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
  },
  emptyTimeline: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  emptyTimelineIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: Colors.light.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTimelineTitle: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: Colors.light.text,
  },
  emptyTimelineSubtitle: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: Colors.light.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 19,
  },
});
