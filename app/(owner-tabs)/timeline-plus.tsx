import React, { useState, useCallback } from 'react';
import { StyleSheet, Text, View, FlatList, Pressable, TextInput, Platform, Alert, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQuery, useMutation } from '@tanstack/react-query';
import Colors from '@/constants/colors';
import { queryClient, apiRequest } from '@/lib/query-client';

interface House {
  id: string;
  address: string;
  lot_or_job_id: string;
  county: string;
  start_date: string;
  status: string;
  template_id: string;
  template_name: string;
  task_count: number;
  done_count: number;
  notes: string;
}

interface Template {
  id: string;
  name: string;
  step_count: number;
}

interface TemplateStep {
  id: string;
  template_id: string;
  step_code: string;
  phase: string;
  title: string;
  default_duration_days: number;
  step_type: string;
  trade: string;
  dependency_codes: string[];
  unlock_rule: string;
  notes: string;
  sort_order: number;
}

interface TemplateDetail extends Template {
  description: string;
  steps: TemplateStep[];
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  ACTIVE: { label: 'Active', color: Colors.light.accent, bg: Colors.light.accentLight },
  ON_HOLD: { label: 'On Hold', color: Colors.light.warning, bg: Colors.light.warningLight },
  CLOSED: { label: 'Closed', color: Colors.light.success, bg: Colors.light.successLight },
};

const STEP_TYPE_COLORS: Record<string, string> = {
  WORK: '#0EA5E9',
  INSPECTION: '#F59E0B',
  DELIVERY: '#8B5CF6',
  MILESTONE: '#10B981',
};

type TabMode = 'houses' | 'templates';

function HouseCard({ house, onPress, onDelete }: { house: House; onPress: () => void; onDelete: () => void }) {
  const statusCfg = STATUS_CONFIG[house.status] || STATUS_CONFIG.ACTIVE;
  const totalTasks = parseInt(String(house.task_count)) || 0;
  const doneTasks = parseInt(String(house.done_count)) || 0;
  const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return (
    <View style={styles.card} testID="house-card">
      <View style={styles.cardHeader}>
        <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }, pressed && { opacity: 0.7 }]}>
          <View style={styles.cardIconWrap}>
            <Ionicons name="home-outline" size={18} color={Colors.light.accent} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardName} numberOfLines={1}>{house.address}</Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              {house.lot_or_job_id ? `${house.lot_or_job_id} | ` : ''}{house.county || 'No county'}
            </Text>
          </View>
        </Pressable>
        <Pressable onPress={onDelete} hitSlop={12} style={styles.deleteBtn} testID="delete-house-btn">
          <Ionicons name="trash-outline" size={18} color="#EF4444" />
        </Pressable>
      </View>
      <Pressable onPress={onPress} style={({ pressed }) => [pressed && { opacity: 0.7 }]}>
        <View style={styles.cardMeta}>
          <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
            <View style={[styles.statusDot, { backgroundColor: statusCfg.color }]} />
            <Text style={[styles.statusText, { color: statusCfg.color }]}>{statusCfg.label}</Text>
          </View>
          <View style={styles.taskCountBadge}>
            <Ionicons name="construct-outline" size={14} color={Colors.light.textTertiary} />
            <Text style={styles.taskCountText}>{totalTasks} tasks</Text>
          </View>
          {house.template_name ? (
            <View style={styles.templateBadge}>
              <Text style={styles.templateBadgeText} numberOfLines={1}>{house.template_name}</Text>
            </View>
          ) : null}
        </View>
        {totalTasks > 0 ? (
          <View style={styles.progressRow}>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${progress}%` }]} />
            </View>
            <Text style={styles.progressText}>{progress}%</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

function TemplateCard({ template, onPress, onDelete }: { template: Template; onPress: () => void; onDelete: () => void }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }, pressed && { opacity: 0.7 }]}>
          <View style={[styles.cardIconWrap, { backgroundColor: '#F3E8FF' }]}>
            <Ionicons name="document-text-outline" size={18} color="#8B5CF6" />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardName} numberOfLines={1}>{template.name}</Text>
            <Text style={styles.cardSub}>{parseInt(String(template.step_count)) || 0} steps</Text>
          </View>
        </Pressable>
        <Pressable onPress={onDelete} hitSlop={12} style={styles.deleteBtn} testID="delete-template-btn">
          <Ionicons name="trash-outline" size={18} color="#EF4444" />
        </Pressable>
      </View>
    </View>
  );
}

function TemplateEditorModal({ templateId, visible, onClose }: { templateId: string | null; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [addingStep, setAddingStep] = useState(false);
  const [stepTitle, setStepTitle] = useState('');
  const [stepPhase, setStepPhase] = useState('');
  const [stepType, setStepType] = useState('WORK');
  const [stepTrade, setStepTrade] = useState('');
  const [stepDuration, setStepDuration] = useState('1');
  const [stepDeps, setStepDeps] = useState('');
  const [editingStep, setEditingStep] = useState<TemplateStep | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');

  const detailQuery = useQuery<TemplateDetail>({
    queryKey: ['/api/timeline/templates', templateId],
    enabled: !!templateId && visible,
  });

  React.useEffect(() => {
    if (detailQuery.data) {
      setTemplateName(detailQuery.data.name);
      setTemplateDesc(detailQuery.data.description || '');
    }
  }, [detailQuery.data?.name, detailQuery.data?.description]);

  const renameTemplateMutation = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await apiRequest('PUT', `/api/timeline/templates/${templateId}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates', templateId] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
      setEditingName(false);
    },
  });

  const addStepMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest('POST', `/api/timeline/templates/${templateId}/steps`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates', templateId] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
      resetStepForm();
    },
  });

  const updateStepMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      const res = await apiRequest('PUT', `/api/timeline/steps/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates', templateId] });
      setEditingStep(null);
    },
  });

  const deleteStepMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest('DELETE', `/api/timeline/steps/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates', templateId] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
    },
  });

  const resetStepForm = () => {
    setAddingStep(false);
    setStepTitle('');
    setStepPhase('');
    setStepType('WORK');
    setStepTrade('');
    setStepDuration('1');
    setStepDeps('');
  };

  const handleAddStep = () => {
    if (!stepTitle.trim()) return;
    const depCodes = stepDeps.trim() ? stepDeps.split(',').map(d => d.trim()).filter(Boolean) : [];
    addStepMutation.mutate({
      title: stepTitle.trim(),
      phase: stepPhase.trim(),
      step_type: stepType,
      trade: stepTrade.trim(),
      default_duration_days: parseFloat(stepDuration) || 1,
      dependency_codes: depCodes,
    });
  };

  const handleEditStep = (step: TemplateStep) => {
    setEditingStep(step);
    setStepTitle(step.title);
    setStepPhase(step.phase);
    setStepType(step.step_type);
    setStepTrade(step.trade);
    setStepDuration(String(step.default_duration_days));
    setStepDeps((step.dependency_codes || []).join(', '));
  };

  const handleSaveEdit = () => {
    if (!editingStep || !stepTitle.trim()) return;
    const depCodes = stepDeps.trim() ? stepDeps.split(',').map(d => d.trim()).filter(Boolean) : [];
    updateStepMutation.mutate({
      id: editingStep.id,
      data: {
        title: stepTitle.trim(),
        phase: stepPhase.trim(),
        step_type: stepType,
        trade: stepTrade.trim(),
        default_duration_days: parseFloat(stepDuration) || 1,
        dependency_codes: depCodes,
      },
    });
    resetStepForm();
  };

  const handleDeleteStep = (step: TemplateStep) => {
    Alert.alert('Delete Step', `Remove "${step.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteStepMutation.mutate(step.id) },
    ]);
  };

  const template = detailQuery.data;
  const steps = template?.steps || [];

  const phases = [...new Set(steps.map(s => s.phase))];

  const typeOptions = ['WORK', 'INSPECTION', 'DELIVERY', 'MILESTONE'];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.modalContainer, { paddingTop: Platform.OS === 'web' ? 67 : insets.top }]}>
        <View style={styles.modalHeader}>
          <Pressable onPress={onClose} style={styles.modalCloseBtn}>
            <Ionicons name="close" size={22} color={Colors.light.text} />
          </Pressable>
          <Pressable onPress={() => setEditingName(true)} style={styles.modalTitleWrap}>
            <Text style={styles.modalTitle} numberOfLines={1}>{template?.name || 'Template'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={styles.modalSubtitle}>{steps.length} steps</Text>
              <Ionicons name="pencil-outline" size={10} color={Colors.light.textTertiary} />
            </View>
          </Pressable>
          <Pressable onPress={() => { setEditingStep(null); setAddingStep(true); resetStepForm(); setAddingStep(true); }} style={styles.modalAddBtn}>
            <Ionicons name="add" size={20} color="#FFF" />
          </Pressable>
        </View>

        {editingName ? (
          <View style={styles.stepForm}>
            <Text style={styles.stepFormTitle}>Edit Template</Text>
            <TextInput style={styles.input} placeholder="Template name" placeholderTextColor={Colors.light.textTertiary} value={templateName} onChangeText={setTemplateName} autoFocus testID="template-name-input" />
            <TextInput style={styles.input} placeholder="Description (optional)" placeholderTextColor={Colors.light.textTertiary} value={templateDesc} onChangeText={setTemplateDesc} />
            <View style={styles.formActions}>
              <Pressable onPress={() => { setEditingName(false); if (detailQuery.data) { setTemplateName(detailQuery.data.name); setTemplateDesc(detailQuery.data.description || ''); } }} style={styles.cancelFormBtn}>
                <Text style={styles.cancelFormText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => { if (templateName.trim()) renameTemplateMutation.mutate({ name: templateName.trim(), description: templateDesc.trim() }); }}
                disabled={!templateName.trim() || renameTemplateMutation.isPending}
                style={[styles.saveFormBtn, !templateName.trim() && { opacity: 0.5 }]}
              >
                <Text style={styles.saveFormText}>Save</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {(addingStep || editingStep) ? (
          <View style={styles.stepForm}>
            <Text style={styles.stepFormTitle}>{editingStep ? 'Edit Step' : 'Add Step'}</Text>
            <TextInput style={styles.input} placeholder="Step title" placeholderTextColor={Colors.light.textTertiary} value={stepTitle} onChangeText={setStepTitle} />
            <View style={styles.inputRow}>
              <TextInput style={[styles.input, styles.inputHalf]} placeholder="Phase" placeholderTextColor={Colors.light.textTertiary} value={stepPhase} onChangeText={setStepPhase} />
              <TextInput style={[styles.input, styles.inputHalf]} placeholder="Trade" placeholderTextColor={Colors.light.textTertiary} value={stepTrade} onChangeText={setStepTrade} />
            </View>
            <View style={styles.inputRow}>
              <TextInput style={[styles.input, styles.inputHalf]} placeholder="Duration (days)" placeholderTextColor={Colors.light.textTertiary} value={stepDuration} onChangeText={setStepDuration} keyboardType="numeric" />
              <View style={[styles.inputHalf]}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.typeRow}>
                    {typeOptions.map(t => (
                      <Pressable key={t} onPress={() => setStepType(t)} style={[styles.typeChip, stepType === t && { backgroundColor: STEP_TYPE_COLORS[t] + '20', borderColor: STEP_TYPE_COLORS[t] }]}>
                        <Text style={[styles.typeChipText, stepType === t && { color: STEP_TYPE_COLORS[t] }]}>{t}</Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              </View>
            </View>
            <TextInput style={styles.input} placeholder="Dependencies (comma-separated step codes)" placeholderTextColor={Colors.light.textTertiary} value={stepDeps} onChangeText={setStepDeps} />
            <View style={styles.formActions}>
              <Pressable onPress={resetStepForm} style={styles.cancelFormBtn}>
                <Text style={styles.cancelFormText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={editingStep ? handleSaveEdit : handleAddStep}
                disabled={!stepTitle.trim()}
                style={[styles.saveFormBtn, !stepTitle.trim() && { opacity: 0.5 }]}
              >
                <Text style={styles.saveFormText}>{editingStep ? 'Save' : 'Add'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {detailQuery.isLoading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={Colors.light.accent} />
          </View>
        ) : (
          <FlatList
            data={steps}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingBottom: insets.bottom + 20, paddingHorizontal: 16 }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item, index }) => {
              const typeColor = STEP_TYPE_COLORS[item.step_type] || Colors.light.accent;
              return (
                <View style={styles.stepRow}>
                  <Text style={styles.stepNum}>{index + 1}</Text>
                  <View style={[styles.stepTypeDot, { backgroundColor: typeColor }]} />
                  <View style={styles.stepInfo}>
                    <Text style={styles.stepTitle} numberOfLines={1}>{item.title}</Text>
                    <View style={styles.stepMetaRow}>
                      {item.phase ? <Text style={styles.stepPhase}>{item.phase}</Text> : null}
                      {item.trade ? <Text style={styles.stepTrade}>{item.trade}</Text> : null}
                      <Text style={styles.stepDur}>{item.default_duration_days}d</Text>
                      <Text style={[styles.stepTypeLabel, { color: typeColor }]}>{item.step_type}</Text>
                    </View>
                    {item.dependency_codes && item.dependency_codes.length > 0 ? (
                      <Text style={styles.stepDeps} numberOfLines={1}>Deps: {item.dependency_codes.join(', ')}</Text>
                    ) : null}
                  </View>
                  <View style={styles.stepActions}>
                    <Pressable onPress={() => handleEditStep(item)} hitSlop={8}>
                      <Ionicons name="pencil-outline" size={14} color={Colors.light.textTertiary} />
                    </Pressable>
                    <Pressable onPress={() => handleDeleteStep(item)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={14} color={Colors.light.textTertiary} />
                    </Pressable>
                  </View>
                </View>
              );
            }}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: Colors.light.borderLight, marginLeft: 40 }} />}
          />
        )}
      </View>
    </Modal>
  );
}

export default function TimelinePlusScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const [tabMode, setTabMode] = useState<TabMode>('houses');
  const [showAddHouse, setShowAddHouse] = useState(false);
  const [showAddTemplate, setShowAddTemplate] = useState(false);
  const [newAddress, setNewAddress] = useState('');
  const [newLot, setNewLot] = useState('');
  const [newCounty, setNewCounty] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateDesc, setNewTemplateDesc] = useState('');
  const [editorTemplateId, setEditorTemplateId] = useState<string | null>(null);
  const [editorVisible, setEditorVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showImporter, setShowImporter] = useState(false);
  const [importName, setImportName] = useState('');
  const [importText, setImportText] = useState('');

  const housesQuery = useQuery<House[]>({
    queryKey: ['/api/timeline/houses'],
  });

  const templatesQuery = useQuery<Template[]>({
    queryKey: ['/api/timeline/templates'],
  });

  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
    }, [])
  );

  const seedMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('POST', '/api/timeline/seed');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
    },
  });

  const createHouseMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest('POST', '/api/timeline/houses', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
      setNewAddress(''); setNewLot(''); setNewCounty(''); setNewStartDate(''); setSelectedTemplateId('');
      setShowAddHouse(false);
    },
  });

  const deleteHouseMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest('DELETE', `/api/timeline/houses/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/houses'] });
    },
  });

  const createTemplateMutation = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await apiRequest('POST', '/api/timeline/templates', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
      setNewTemplateName(''); setNewTemplateDesc('');
      setShowAddTemplate(false);
    },
  });

  const importTemplateMutation = useMutation({
    mutationFn: async (data: { name: string; text: string }) => {
      const res = await apiRequest('POST', '/api/timeline/templates/import', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
      setImportName(''); setImportText('');
      setShowImporter(false);
    },
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest('DELETE', `/api/timeline/templates/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/timeline/templates'] });
    },
  });

  const houses = housesQuery.data || [];
  const templates = templatesQuery.data || [];

  React.useEffect(() => {
    if (templates.length > 0 && !selectedTemplateId) {
      setSelectedTemplateId(templates[0].id);
    }
  }, [templates, selectedTemplateId]);

  const filteredHouses = searchQuery.trim()
    ? houses.filter(h =>
        h.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.county?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.lot_or_job_id?.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : houses;

  const handleAddHouse = () => {
    if (!newAddress.trim() || !selectedTemplateId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    createHouseMutation.mutate({
      address: newAddress.trim(),
      lot_or_job_id: newLot.trim(),
      county: newCounty.trim(),
      start_date: newStartDate.trim() || new Date().toISOString().split('T')[0],
      template_id: selectedTemplateId,
    });
  };

  const handleDeleteHouse = (house: House) => {
    if (Platform.OS === 'web') {
      if (window.confirm(`Remove "${house.address}" and all its tasks?`)) {
        deleteHouseMutation.mutate(house.id);
      }
    } else {
      Alert.alert('Remove Property', `Remove "${house.address}" and all its tasks?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => deleteHouseMutation.mutate(house.id) },
      ]);
    }
  };

  const handleDeleteTemplate = (template: Template) => {
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete "${template.name}"?`)) {
        deleteTemplateMutation.mutate(template.id);
      }
    } else {
      Alert.alert('Delete Template', `Delete "${template.name}"?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteTemplateMutation.mutate(template.id) },
      ]);
    }
  };

  const activeCount = houses.filter(h => h.status === 'ACTIVE').length;
  const onHoldCount = houses.filter(h => h.status === 'ON_HOLD').length;
  const closedCount = houses.filter(h => h.status === 'CLOSED').length;

  const renderHousesContent = () => (
    <>
      <View style={styles.statsRow}>
        <View style={[styles.miniStat, { backgroundColor: Colors.light.accentLight }]}>
          <Text style={[styles.miniStatValue, { color: Colors.light.accent }]}>{activeCount}</Text>
          <Text style={styles.miniStatLabel}>Active</Text>
        </View>
        <View style={[styles.miniStat, { backgroundColor: Colors.light.warningLight }]}>
          <Text style={[styles.miniStatValue, { color: Colors.light.warning }]}>{onHoldCount}</Text>
          <Text style={styles.miniStatLabel}>On Hold</Text>
        </View>
        <View style={[styles.miniStat, { backgroundColor: Colors.light.successLight }]}>
          <Text style={[styles.miniStatValue, { color: Colors.light.success }]}>{closedCount}</Text>
          <Text style={styles.miniStatLabel}>Closed</Text>
        </View>
      </View>

      {houses.length === 0 && !showAddHouse ? (
        <Pressable onPress={() => seedMutation.mutate()} disabled={seedMutation.isPending} style={styles.seedButton} testID="seed-data-btn">
          {seedMutation.isPending ? <ActivityIndicator size="small" color="#FFF" /> : (
            <>
              <Ionicons name="sparkles-outline" size={18} color="#FFF" />
              <Text style={styles.seedButtonText}>Load Sample Data</Text>
            </>
          )}
        </Pressable>
      ) : null}

      {showAddHouse ? (
        <View style={styles.addForm}>
          <Text style={styles.addFormTitle}>Add New Property</Text>
          <TextInput style={styles.input} placeholder="Street address" placeholderTextColor={Colors.light.textTertiary} value={newAddress} onChangeText={setNewAddress} autoFocus testID="address-input" />
          <View style={styles.inputRow}>
            <TextInput style={[styles.input, styles.inputHalf]} placeholder="Lot/Job ID" placeholderTextColor={Colors.light.textTertiary} value={newLot} onChangeText={setNewLot} />
            <TextInput style={[styles.input, styles.inputHalf]} placeholder="County" placeholderTextColor={Colors.light.textTertiary} value={newCounty} onChangeText={setNewCounty} />
          </View>
          <TextInput style={styles.input} placeholder="Start date (YYYY-MM-DD)" placeholderTextColor={Colors.light.textTertiary} value={newStartDate} onChangeText={setNewStartDate} keyboardType="numbers-and-punctuation" />
          {templates.length > 0 ? (
            <View style={styles.templatePicker}>
              <Text style={styles.templatePickerLabel}>Template</Text>
              {templates.map(t => (
                <Pressable key={t.id} onPress={() => setSelectedTemplateId(t.id)} style={[styles.templateOption, selectedTemplateId === t.id && styles.templateOptionSelected]}>
                  <View style={[styles.radioOuter, selectedTemplateId === t.id && styles.radioOuterActive]}>
                    {selectedTemplateId === t.id ? <View style={styles.radioInner} /> : null}
                  </View>
                  <View style={styles.templateOptionInfo}>
                    <Text style={[styles.templateOptionText, selectedTemplateId === t.id && styles.templateOptionTextSelected]}>{t.name}</Text>
                    <Text style={styles.templateStepCount}>{parseInt(String(t.step_count)) || 0} steps</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.noTemplatesText}>No templates available. Load sample data first.</Text>
          )}
          <Pressable onPress={handleAddHouse} disabled={!newAddress.trim() || !selectedTemplateId || createHouseMutation.isPending} style={[styles.confirmButton, (!newAddress.trim() || !selectedTemplateId) && { opacity: 0.5 }]} testID="confirm-add-btn">
            {createHouseMutation.isPending ? <ActivityIndicator size="small" color="#FFF" /> : (
              <Text style={styles.confirmButtonText}>Create Property</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {houses.length > 3 ? (
        <View style={styles.searchContainer}>
          <Ionicons name="search-outline" size={18} color={Colors.light.textTertiary} />
          <TextInput style={styles.searchInput} placeholder="Search properties..." placeholderTextColor={Colors.light.textTertiary} value={searchQuery} onChangeText={setSearchQuery} />
          {searchQuery.trim() ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={Colors.light.textTertiary} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  );

  const handleImportTemplate = () => {
    if (!importName.trim() || !importText.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    importTemplateMutation.mutate({ name: importName.trim(), text: importText.trim() });
  };

  const renderTemplatesContent = () => (
    <>
      {showAddTemplate ? (
        <View style={styles.addForm}>
          <Text style={styles.addFormTitle}>New Template</Text>
          <TextInput style={styles.input} placeholder="Template name" placeholderTextColor={Colors.light.textTertiary} value={newTemplateName} onChangeText={setNewTemplateName} autoFocus />
          <TextInput style={styles.input} placeholder="Description (optional)" placeholderTextColor={Colors.light.textTertiary} value={newTemplateDesc} onChangeText={setNewTemplateDesc} />
          <Pressable onPress={() => { if (!newTemplateName.trim()) return; createTemplateMutation.mutate({ name: newTemplateName.trim(), description: newTemplateDesc.trim() }); }} disabled={!newTemplateName.trim()} style={[styles.confirmButton, !newTemplateName.trim() && { opacity: 0.5 }]}>
            <Text style={styles.confirmButtonText}>Create Empty Template</Text>
          </Pressable>
          <Pressable onPress={() => { setShowAddTemplate(false); setShowImporter(true); }} style={[styles.confirmButton, { backgroundColor: '#8B5CF6' }]}>
            <Ionicons name="download-outline" size={16} color="#FFF" />
            <Text style={styles.confirmButtonText}> Import from Text</Text>
          </Pressable>
        </View>
      ) : null}

      {showImporter ? (
        <View style={styles.addForm}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.addFormTitle}>Import Template from Text</Text>
            <Pressable onPress={() => setShowImporter(false)} hitSlop={8}>
              <Ionicons name="close" size={18} color={Colors.light.textTertiary} />
            </Pressable>
          </View>
          <Text style={{ fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, lineHeight: 17 }}>
            Paste numbered lines like: "1 Permit Box" - each step on its own line. Phases, dependencies, and types are auto-assigned.
          </Text>
          <TextInput style={styles.input} placeholder="Template name" placeholderTextColor={Colors.light.textTertiary} value={importName} onChangeText={setImportName} />
          <TextInput
            style={[styles.input, { minHeight: 160, textAlignVertical: 'top' as any }]}
            placeholder={"1 Permit Box\n2 Pad Build\n3 Compact Test\n..."}
            placeholderTextColor={Colors.light.textTertiary}
            value={importText}
            onChangeText={setImportText}
            multiline
            numberOfLines={10}
          />
          <Pressable
            onPress={handleImportTemplate}
            disabled={!importName.trim() || !importText.trim() || importTemplateMutation.isPending}
            style={[styles.confirmButton, { backgroundColor: '#8B5CF6' }, (!importName.trim() || !importText.trim()) && { opacity: 0.5 }]}
          >
            {importTemplateMutation.isPending ? <ActivityIndicator size="small" color="#FFF" /> : (
              <Text style={styles.confirmButtonText}>Import Template</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </>
  );

  if (housesQuery.isLoading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color={Colors.light.accent} />
      </View>
    );
  }

  const listData = tabMode === 'houses' ? filteredHouses : templates;

  return (
    <View style={styles.container}>
      <FlatList
        data={listData as any[]}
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
                <Text style={styles.title}>Timeline Plus</Text>
                <Text style={styles.subtitle}>Advanced construction scheduling</Text>
              </View>
              <View style={styles.headerActions}>
                {tabMode === 'houses' ? (
                  <Pressable onPress={() => { router.push('/daily-view' as any); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }} style={styles.iconBtn} testID="daily-view-btn">
                    <Ionicons name="calendar-outline" size={20} color={Colors.light.accent} />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    if (tabMode === 'houses') { setShowAddHouse(!showAddHouse); setShowAddTemplate(false); setShowImporter(false); }
                    else { setShowAddTemplate(!showAddTemplate); setShowAddHouse(false); setShowImporter(false); }
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                  style={styles.addBtn}
                  testID="add-property-btn"
                >
                  <Ionicons name={showAddHouse || showAddTemplate || showImporter ? 'close' : 'add'} size={22} color="#FFF" />
                </Pressable>
              </View>
            </View>

            <View style={styles.tabRow}>
              <Pressable onPress={() => { setTabMode('houses'); setShowAddTemplate(false); }} style={[styles.tab, tabMode === 'houses' && styles.tabActive]}>
                <Ionicons name="home-outline" size={16} color={tabMode === 'houses' ? Colors.light.accent : Colors.light.textTertiary} />
                <Text style={[styles.tabText, tabMode === 'houses' && styles.tabTextActive]}>Properties</Text>
              </Pressable>
              <Pressable onPress={() => { setTabMode('templates'); setShowAddHouse(false); }} style={[styles.tab, tabMode === 'templates' && styles.tabActive]}>
                <Ionicons name="document-text-outline" size={16} color={tabMode === 'templates' ? Colors.light.accent : Colors.light.textTertiary} />
                <Text style={[styles.tabText, tabMode === 'templates' && styles.tabTextActive]}>Templates</Text>
              </Pressable>
            </View>

            {tabMode === 'houses' ? renderHousesContent() : renderTemplatesContent()}
          </View>
        }
        renderItem={({ item }) => {
          if (tabMode === 'houses') {
            return <HouseCard house={item as House} onPress={() => router.push({ pathname: '/property/[id]', params: { id: item.id } })} onDelete={() => handleDeleteHouse(item as House)} />;
          }
          return <TemplateCard template={item as Template} onPress={() => { setEditorTemplateId(item.id); setEditorVisible(true); }} onDelete={() => handleDeleteTemplate(item as Template)} />;
        }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={
          tabMode === 'houses' && !showAddHouse ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="home-outline" size={36} color={Colors.light.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>No Properties Yet</Text>
              <Text style={styles.emptySubtitle}>Add your first property or load sample data to get started</Text>
            </View>
          ) : tabMode === 'templates' && !showAddTemplate ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="document-text-outline" size={36} color={Colors.light.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>No Templates Yet</Text>
              <Text style={styles.emptySubtitle}>Create a template or load sample data to get started</Text>
            </View>
          ) : null
        }
      />

      <TemplateEditorModal templateId={editorTemplateId} visible={editorVisible} onClose={() => setEditorVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.light.background },
  loadingContainer: { justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingHorizontal: 20 },
  headerSection: { gap: 14, marginBottom: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 24, fontFamily: 'Inter_700Bold', color: Colors.light.text },
  subtitle: { fontSize: 13, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, marginTop: 3 },
  headerActions: { flexDirection: 'row', gap: 10 },
  iconBtn: { width: 42, height: 42, borderRadius: 12, backgroundColor: Colors.light.accentLight, alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 42, height: 42, borderRadius: 12, backgroundColor: Colors.light.accent, alignItems: 'center', justifyContent: 'center' },
  tabRow: { flexDirection: 'row', gap: 6, backgroundColor: Colors.light.borderLight, borderRadius: 10, padding: 3 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 8 },
  tabActive: { backgroundColor: Colors.light.surface },
  tabText: { fontSize: 13, fontFamily: 'Inter_500Medium', color: Colors.light.textTertiary },
  tabTextActive: { color: Colors.light.accent, fontFamily: 'Inter_600SemiBold' },
  statsRow: { flexDirection: 'row', gap: 10 },
  miniStat: { flex: 1, borderRadius: 12, padding: 12, alignItems: 'center', gap: 4 },
  miniStatValue: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  miniStatLabel: { fontSize: 11, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },
  seedButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.light.primary, borderRadius: 12, paddingVertical: 14 },
  seedButtonText: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: '#FFF' },
  addForm: { backgroundColor: Colors.light.surface, borderRadius: 14, padding: 16, gap: 12, borderWidth: 1, borderColor: Colors.light.border },
  addFormTitle: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  input: { backgroundColor: Colors.light.borderLight, borderRadius: 10, padding: 14, fontSize: 15, fontFamily: 'Inter_400Regular', color: Colors.light.text },
  inputRow: { flexDirection: 'row', gap: 10 },
  inputHalf: { flex: 1 },
  templatePicker: { gap: 8 },
  templatePickerLabel: { fontSize: 13, fontFamily: 'Inter_500Medium', color: Colors.light.textSecondary },
  templateOption: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: Colors.light.borderLight, borderRadius: 10, borderWidth: 1, borderColor: 'transparent' },
  templateOptionSelected: { borderColor: Colors.light.accent, backgroundColor: Colors.light.accentLight },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.light.textTertiary, alignItems: 'center', justifyContent: 'center' },
  radioOuterActive: { borderColor: Colors.light.accent },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.light.accent },
  templateOptionInfo: { flex: 1, gap: 2 },
  templateOptionText: { fontSize: 14, fontFamily: 'Inter_500Medium', color: Colors.light.text },
  templateOptionTextSelected: { color: Colors.light.accent, fontFamily: 'Inter_600SemiBold' },
  templateStepCount: { fontSize: 11, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },
  noTemplatesText: { fontSize: 13, fontFamily: 'Inter_400Regular', color: Colors.light.textTertiary, textAlign: 'center', paddingVertical: 8 },
  confirmButton: { backgroundColor: Colors.light.accent, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  confirmButtonText: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: '#FFF' },
  searchContainer: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.light.surface, borderRadius: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: Colors.light.border },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, fontFamily: 'Inter_400Regular', color: Colors.light.text },
  card: { backgroundColor: Colors.light.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.light.border, gap: 12 },
  cardPressed: { backgroundColor: Colors.light.borderLight, transform: [{ scale: 0.98 }] },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardIconWrap: { width: 40, height: 40, borderRadius: 11, backgroundColor: Colors.light.accentLight, alignItems: 'center', justifyContent: 'center' },
  cardInfo: { flex: 1, gap: 2 },
  cardName: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  cardSub: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },
  deleteBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  taskCountBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  taskCountText: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textTertiary },
  templateBadge: { backgroundColor: Colors.light.borderLight, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, maxWidth: 140 },
  templateBadgeText: { fontSize: 10, fontFamily: 'Inter_500Medium', color: Colors.light.textSecondary },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressBar: { flex: 1, height: 4, backgroundColor: Colors.light.borderLight, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: Colors.light.success, borderRadius: 2 },
  progressText: { fontSize: 11, fontFamily: 'Inter_500Medium', color: Colors.light.textSecondary, width: 32, textAlign: 'right' as const },
  emptyState: { alignItems: 'center', paddingVertical: 48, gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 18, backgroundColor: Colors.light.borderLight, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  emptySubtitle: { fontSize: 13, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, textAlign: 'center', paddingHorizontal: 20, lineHeight: 19 },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  modalContainer: { flex: 1, backgroundColor: Colors.light.background },
  modalHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.light.border, gap: 12 },
  modalCloseBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.light.borderLight, alignItems: 'center', justifyContent: 'center' },
  modalTitleWrap: { flex: 1, alignItems: 'center' },
  modalTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  modalSubtitle: { fontSize: 12, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },
  modalAddBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.light.accent, alignItems: 'center', justifyContent: 'center' },

  stepForm: { padding: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: Colors.light.border, backgroundColor: Colors.light.surface },
  stepFormTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: Colors.light.text },
  typeRow: { flexDirection: 'row', gap: 6, paddingVertical: 8 },
  typeChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: Colors.light.border },
  typeChipText: { fontSize: 10, fontFamily: 'Inter_500Medium', color: Colors.light.textSecondary },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cancelFormBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, backgroundColor: Colors.light.borderLight },
  cancelFormText: { fontSize: 13, fontFamily: 'Inter_500Medium', color: Colors.light.textSecondary },
  saveFormBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, backgroundColor: Colors.light.accent },
  saveFormText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: '#FFF' },

  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 4 },
  stepNum: { width: 24, fontSize: 11, fontFamily: 'Inter_500Medium', color: Colors.light.textTertiary, textAlign: 'right' as const },
  stepTypeDot: { width: 6, height: 6, borderRadius: 3 },
  stepInfo: { flex: 1, gap: 2 },
  stepTitle: { fontSize: 13, fontFamily: 'Inter_500Medium', color: Colors.light.text },
  stepMetaRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  stepPhase: { fontSize: 10, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary, backgroundColor: Colors.light.borderLight, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3 },
  stepTrade: { fontSize: 10, fontFamily: 'Inter_400Regular', color: Colors.light.textSecondary },
  stepDur: { fontSize: 10, fontFamily: 'Inter_500Medium', color: Colors.light.textTertiary },
  stepTypeLabel: { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
  stepDeps: { fontSize: 9, fontFamily: 'Inter_400Regular', color: Colors.light.textTertiary, marginTop: 2 },
  stepActions: { flexDirection: 'row', gap: 10 },
});
