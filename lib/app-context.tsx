import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';

export type Role = 'owner' | 'manager' | 'employee';
export type TaskStatus = 'todo' | 'doing' | 'done';
export type TaskPriority = 'High' | 'Medium' | 'Low';

export type TimelineEventStatus = 'pending' | 'in_progress' | 'completed' | 'delayed';

export interface TeamMember {
  id: string;
  name: string;
  role: Role;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  assignedTo: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  priorityGroupId: string;
}

export interface Priority {
  id: string;
  title: string;
  outcome: string;
  reasoning: string;
  tasks: Task[];
}

export interface WeeklyPlan {
  id: string;
  weekStart: string;
  revenueGoal: string;
  priorities: Priority[];
  published: boolean;
  createdAt: string;
}

export interface WeeklyInput {
  revenueGoal: string;
  objectives: string[];
  deadlines: string[];
  bottlenecks: string[];
  events: string[];
}

export interface TimelineEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  status: TimelineEventStatus;
  category: string;
}

export interface Property {
  id: string;
  name: string;
  address: string;
  status: 'planning' | 'in_progress' | 'completed';
  createdAt: string;
  events: TimelineEvent[];
}

interface AppContextValue {
  currentRole: Role | null;
  currentUser: TeamMember | null;
  teamMembers: TeamMember[];
  currentPlan: WeeklyPlan | null;
  properties: Property[];
  isLoading: boolean;
  setRole: (role: Role, userName?: string) => void;
  logout: () => void;
  addTeamMember: (name: string, role: Role) => void;
  removeTeamMember: (id: string) => void;
  savePlan: (plan: WeeklyPlan) => void;
  publishPlan: () => void;
  updateTaskStatus: (taskId: string, status: TaskStatus) => void;
  getTasksForMember: (memberId: string) => Task[];
  getTodaysTasks: (memberId: string) => Task[];
  addProperty: (name: string, address: string) => void;
  removeProperty: (id: string) => void;
  updateProperty: (id: string, updates: Partial<Omit<Property, 'id' | 'events'>>) => void;
  addTimelineEvent: (propertyId: string, event: Omit<TimelineEvent, 'id'>) => void;
  updateTimelineEvent: (propertyId: string, eventId: string, updates: Partial<Omit<TimelineEvent, 'id'>>) => void;
  removeTimelineEvent: (propertyId: string, eventId: string) => void;
  getProperty: (id: string) => Property | undefined;
}

const AppContext = createContext<AppContextValue | null>(null);

const STORAGE_KEYS = {
  ROLE: '@exec_planner_role',
  USER: '@exec_planner_user',
  TEAM: '@exec_planner_team',
  PLAN: '@exec_planner_plan',
  PROPERTIES: '@exec_planner_properties',
};

const DEFAULT_TEAM: TeamMember[] = [
  { id: '1', name: 'Alex Rivera', role: 'manager' },
  { id: '2', name: 'Jordan Chen', role: 'employee' },
  { id: '3', name: 'Sam Williams', role: 'employee' },
  { id: '4', name: 'Taylor Brooks', role: 'employee' },
];

export function AppProvider({ children }: { children: ReactNode }) {
  const [currentRole, setCurrentRole] = useState<Role | null>(null);
  const [currentUser, setCurrentUser] = useState<TeamMember | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(DEFAULT_TEAM);
  const [currentPlan, setCurrentPlan] = useState<WeeklyPlan | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadState();
  }, []);

  const loadState = async () => {
    try {
      const [roleStr, userStr, teamStr, planStr, propsStr] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.ROLE),
        AsyncStorage.getItem(STORAGE_KEYS.USER),
        AsyncStorage.getItem(STORAGE_KEYS.TEAM),
        AsyncStorage.getItem(STORAGE_KEYS.PLAN),
        AsyncStorage.getItem(STORAGE_KEYS.PROPERTIES),
      ]);
      if (roleStr) setCurrentRole(roleStr as Role);
      if (userStr) setCurrentUser(JSON.parse(userStr));
      if (teamStr) setTeamMembers(JSON.parse(teamStr));
      if (planStr) setCurrentPlan(JSON.parse(planStr));
      if (propsStr) setProperties(JSON.parse(propsStr));
    } catch (e) {
      console.error('Failed to load state', e);
    } finally {
      setIsLoading(false);
    }
  };

  const setRole = useCallback(async (role: Role, userName?: string) => {
    const user: TeamMember = {
      id: role === 'owner' ? 'owner' : Date.now().toString(),
      name: userName || (role === 'owner' ? 'Owner' : 'Team Member'),
      role,
    };
    setCurrentRole(role);
    setCurrentUser(user);
    await AsyncStorage.setItem(STORAGE_KEYS.ROLE, role);
    await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
  }, []);

  const logout = useCallback(async () => {
    setCurrentRole(null);
    setCurrentUser(null);
    await AsyncStorage.removeItem(STORAGE_KEYS.ROLE);
    await AsyncStorage.removeItem(STORAGE_KEYS.USER);
    router.replace("/");
  }, []);

  const addTeamMember = useCallback(async (name: string, role: Role) => {
    const newMember: TeamMember = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      name,
      role,
    };
    const updated = [...teamMembers, newMember];
    setTeamMembers(updated);
    await AsyncStorage.setItem(STORAGE_KEYS.TEAM, JSON.stringify(updated));
  }, [teamMembers]);

  const removeTeamMember = useCallback(async (id: string) => {
    const updated = teamMembers.filter(m => m.id !== id);
    setTeamMembers(updated);
    await AsyncStorage.setItem(STORAGE_KEYS.TEAM, JSON.stringify(updated));
  }, [teamMembers]);

  const savePlan = useCallback(async (plan: WeeklyPlan) => {
    setCurrentPlan(plan);
    await AsyncStorage.setItem(STORAGE_KEYS.PLAN, JSON.stringify(plan));
  }, []);

  const publishPlan = useCallback(async () => {
    if (!currentPlan) return;
    const updated = { ...currentPlan, published: true };
    setCurrentPlan(updated);
    await AsyncStorage.setItem(STORAGE_KEYS.PLAN, JSON.stringify(updated));
  }, [currentPlan]);

  const updateTaskStatus = useCallback(async (taskId: string, status: TaskStatus) => {
    if (!currentPlan) return;
    const updated = {
      ...currentPlan,
      priorities: currentPlan.priorities.map(p => ({
        ...p,
        tasks: p.tasks.map(t => t.id === taskId ? { ...t, status } : t),
      })),
    };
    setCurrentPlan(updated);
    await AsyncStorage.setItem(STORAGE_KEYS.PLAN, JSON.stringify(updated));
  }, [currentPlan]);

  const getTasksForMember = useCallback((memberId: string): Task[] => {
    if (!currentPlan) return [];
    return currentPlan.priorities.flatMap(p => p.tasks.filter(t => t.assignedTo === memberId));
  }, [currentPlan]);

  const getTodaysTasks = useCallback((memberId: string): Task[] => {
    const allTasks = getTasksForMember(memberId);
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 2);
    return allTasks
      .filter(t => {
        const due = new Date(t.dueDate);
        return due <= tomorrow || t.priority === 'High';
      })
      .slice(0, 5);
  }, [getTasksForMember]);

  const saveProperties = useCallback(async (updated: Property[]) => {
    setProperties(updated);
    await AsyncStorage.setItem(STORAGE_KEYS.PROPERTIES, JSON.stringify(updated));
  }, []);

  const addProperty = useCallback(async (name: string, address: string) => {
    const newProp: Property = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      name,
      address,
      status: 'planning',
      createdAt: new Date().toISOString(),
      events: [],
    };
    const updated = [...properties, newProp];
    await saveProperties(updated);
  }, [properties, saveProperties]);

  const removeProperty = useCallback(async (id: string) => {
    const updated = properties.filter(p => p.id !== id);
    await saveProperties(updated);
  }, [properties, saveProperties]);

  const updateProperty = useCallback(async (id: string, updates: Partial<Omit<Property, 'id' | 'events'>>) => {
    const updated = properties.map(p => p.id === id ? { ...p, ...updates } : p);
    await saveProperties(updated);
  }, [properties, saveProperties]);

  const addTimelineEvent = useCallback(async (propertyId: string, event: Omit<TimelineEvent, 'id'>) => {
    const newEvent: TimelineEvent = {
      ...event,
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
    };
    const updated = properties.map(p =>
      p.id === propertyId ? { ...p, events: [...p.events, newEvent] } : p
    );
    await saveProperties(updated);
  }, [properties, saveProperties]);

  const updateTimelineEvent = useCallback(async (propertyId: string, eventId: string, updates: Partial<Omit<TimelineEvent, 'id'>>) => {
    const updated = properties.map(p =>
      p.id === propertyId
        ? { ...p, events: p.events.map(e => e.id === eventId ? { ...e, ...updates } : e) }
        : p
    );
    await saveProperties(updated);
  }, [properties, saveProperties]);

  const removeTimelineEvent = useCallback(async (propertyId: string, eventId: string) => {
    const updated = properties.map(p =>
      p.id === propertyId
        ? { ...p, events: p.events.filter(e => e.id !== eventId) }
        : p
    );
    await saveProperties(updated);
  }, [properties, saveProperties]);

  const getProperty = useCallback((id: string): Property | undefined => {
    return properties.find(p => p.id === id);
  }, [properties]);

  const value = useMemo(() => ({
    currentRole,
    currentUser,
    teamMembers,
    currentPlan,
    properties,
    isLoading,
    setRole,
    logout,
    addTeamMember,
    removeTeamMember,
    savePlan,
    publishPlan,
    updateTaskStatus,
    getTasksForMember,
    getTodaysTasks,
    addProperty,
    removeProperty,
    updateProperty,
    addTimelineEvent,
    updateTimelineEvent,
    removeTimelineEvent,
    getProperty,
  }), [currentRole, currentUser, teamMembers, currentPlan, properties, isLoading, setRole, logout, addTeamMember, removeTeamMember, savePlan, publishPlan, updateTaskStatus, getTasksForMember, getTodaysTasks, addProperty, removeProperty, updateProperty, addTimelineEvent, updateTimelineEvent, removeTimelineEvent, getProperty]);

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
}
