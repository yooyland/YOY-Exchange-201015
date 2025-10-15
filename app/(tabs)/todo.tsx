import HamburgerMenu from '@/components/hamburger-menu';
import ProfileSheet from '@/components/profile-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import TopBar from '@/components/top-bar';
import { useAuth } from '@/contexts/AuthContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { t } from '@/i18n';
import { TodoItem, useTodoStore } from '@/src/features/todo/todo.store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell, BookOpen, CheckSquare, Clock, DollarSign, MoreHorizontal, Plus, Search, Settings, Star, StickyNote } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
    Dimensions,
    FlatList,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';

const { width } = Dimensions.get('window');

// Todoist 스타일 데이터 타입
interface TodoistItem extends TodoItem {
  priority: 1 | 2 | 3 | 4; // P1(빨강), P2(주황), P3(파랑), P4(회색)
  project?: string;
  dueDate?: string;
  labels?: string[];
  karma?: number;
}

// 일기 데이터 타입
interface DiaryEntry {
  id: string;
  date: string;
  title: string;
  content: string;
  mood: 'happy' | 'sad' | 'neutral' | 'excited' | 'tired';
  tags: string[];
  createdAt: string;
}

// 가계부 데이터 타입
interface ExpenseEntry {
  id: string;
  date: string;
  amount: number;
  category: 'food' | 'transport' | 'shopping' | 'entertainment' | 'health' | 'other';
  description: string;
  type: 'income' | 'expense';
  createdAt: string;
}

// 메모 데이터 타입
interface MemoEntry {
  id: string;
  title: string;
  content: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export default function TodoScreen() {
  const { currentUser } = useAuth();
  const { language, currency } = usePreferences();
  const { items, add, toggle, remove, update, clearCompleted } = useTodoStore();
  
  // TopBar 관련 상태
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('');
  
  // Load username on component mount
  React.useEffect(() => {
    (async () => {
      if (currentUser?.uid) {
        const info = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.info`);
        if (info) {
          try {
            const parsedInfo = JSON.parse(info);
            setUsername(parsedInfo.username || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
          } catch {
            setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
          }
        } else {
          setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
        }
      }
    })();
  }, [currentUser?.uid]);
  
  // 검색 관련 상태
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  // 설정 관련 상태
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  
  // 알람 관련 상태
  const [showAlarmModal, setShowAlarmModal] = useState(false);
  const [alarmTime, setAlarmTime] = useState('');
  const [alarmMessage, setAlarmMessage] = useState('');
  
  // Todoist 스타일 상태
  const [query, setQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState('Inbox');
  const [defaultProject, setDefaultProject] = useState('Inbox');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showProjectSelector, setShowProjectSelector] = useState(false);
  const [karma, setKarma] = useState(0);
  const [todayTasks, setTodayTasks] = useState(0);
  
  // 탭 상태
  const [activeTab, setActiveTab] = useState<'todo' | 'diary' | 'money' | 'memo'>('todo');
  
  // 사이드바 상태 (채팅 방식 적용)
  const [sidebarMode, setSidebarMode] = useState<'min' | 'basic' | 'mid' | 'max'>('basic');
  const [showCollapsedMenu, setShowCollapsedMenu] = useState(false);
  
  // 사이드바 비율 설정 (채팅과 동일)
  const modeToFlex = {
    min: { sidebar: 1, main: 9 },
    basic: { sidebar: 3, main: 7 },
    mid: { sidebar: 5, main: 5 },
    max: { sidebar: 8, main: 2 },
  } as const;
  const { sidebar: sidebarFlex, main: mainFlex } = modeToFlex[sidebarMode];

  // Avatar URI 로드
  React.useEffect(() => {
    (async () => {
      const uid = currentUser?.uid;
      const key = uid ? `u:${uid}:profile.photoUri` : 'profile.photoUri';
      const saved = await AsyncStorage.getItem(key);
      if (saved) setAvatarUri(saved);
    })();
  }, [currentUser]);

  // 기본 프로젝트 로드
  React.useEffect(() => {
    (async () => {
      const uid = currentUser?.uid;
      const key = uid ? `u:${uid}:defaultProject` : 'defaultProject';
      const saved = await AsyncStorage.getItem(key);
      if (saved) {
        setDefaultProject(saved);
        setSelectedProject(saved);
      }
    })();
  }, [currentUser]);

  // 프로젝트별 작업 개수 계산
  React.useEffect(() => {
    setProjects(prev => prev.map(project => {
      let count;
      if (project.name === 'Inbox') {
        // All To-Do에서는 전체 작업 개수 표시
        count = items.filter(item => !item.completed).length;
      } else {
        // 다른 프로젝트에서는 해당 프로젝트의 작업 개수만 표시
        count = items.filter(item => 
          !item.completed && (item as TodoistItem).project === project.name
        ).length;
      }
      return { ...project, count };
    }));
  }, [items]);
  
  // 새 작업 폼
  const [newTask, setNewTask] = useState({
    title: '',
    priority: 4 as 1 | 2 | 3 | 4,
    project: selectedProject,
    dueDate: '',
    note: ''
  });

  // 선택된 프로젝트가 변경될 때 newTask 프로젝트도 업데이트
  useEffect(() => {
    setNewTask(prev => ({ ...prev, project: selectedProject }));
  }, [selectedProject]);
  
  // 일기 상태
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [showDiaryModal, setShowDiaryModal] = useState(false);
  const [newDiaryEntry, setNewDiaryEntry] = useState({
    title: '',
    content: '',
    mood: 'neutral' as DiaryEntry['mood'],
    tags: [] as string[]
  });
  
  // 가계부 상태
  const [expenseEntries, setExpenseEntries] = useState<ExpenseEntry[]>([]);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [newExpenseEntry, setNewExpenseEntry] = useState({
    amount: '',
    category: 'other' as ExpenseEntry['category'],
    description: '',
    type: 'expense' as ExpenseEntry['type']
  });
  
  // 카테고리 입력 상태
  const [customCategory, setCustomCategory] = useState('');
  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [selectedCategoryName, setSelectedCategoryName] = useState('');
  
  // 메모 상태
  const [memoEntries, setMemoEntries] = useState<MemoEntry[]>([]);
  const [showMemoModal, setShowMemoModal] = useState(false);
  const [newMemoEntry, setNewMemoEntry] = useState({
    title: '',
    content: '',
    color: '#FFD700'
  });
  
  // 프로젝트 목록 (관리 가능하도록 수정)
  const [projects, setProjects] = useState([
    { name: 'Inbox', color: '#8B5CF6', count: 0 },
    { name: 'Work', color: '#3B82F6', count: 0 },
    { name: 'Personal', color: '#10B981', count: 0 },
    { name: 'Shopping', color: '#F59E0B', count: 0 },
    { name: 'Health', color: '#EF4444', count: 0 },
    { name: 'Study', color: '#06B6D4', count: 0 },
    { name: 'Travel', color: '#8B5CF6', count: 0 },
    { name: 'Finance', color: '#10B981', count: 0 },
    { name: 'D-day', color: '#FF6B6B', count: 0 },
    { name: '기념일', color: '#EC4899', count: 0 }
  ]);

  // 프로젝트 관리 상태
  const [showProjectManagementModal, setShowProjectManagementModal] = useState(false);
  const [showDefaultProjectModal, setShowDefaultProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [editingProject, setEditingProject] = useState<{ name: string; color: string } | null>(null);

  // Todoist 스타일 필터링
  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    let filteredItems = items
      .filter(i => i.title.toLowerCase().includes(q) || (i.note || '').toLowerCase().includes(q))
      .filter(i => !i.completed); // 완료되지 않은 작업만 표시
    
    // All To-Do (Inbox)가 아닌 경우 해당 프로젝트의 작업만 필터링
    if (selectedProject !== 'Inbox') {
      filteredItems = filteredItems.filter(i => (i as TodoistItem).project === selectedProject);
    }
    
    return filteredItems;
  }, [items, query, selectedProject]);

  // 우선순위 색상
  const getPriorityColor = (priority: number) => {
    switch (priority) {
      case 1: return '#EF4444'; // 빨강
      case 2: return '#F59E0B'; // 주황
      case 3: return '#3B82F6'; // 파랑
      case 4: return '#6B7280'; // 회색
      default: return '#6B7280';
    }
  };

  // 새 작업 추가
  const addNewTask = () => {
    if (!newTask.title.trim()) return;
    
    const taskData = {
      title: newTask.title.trim(),
      note: newTask.note,
      priority: newTask.priority,
      project: newTask.project,
      dueDate: newTask.dueDate
    };
    
    add(taskData);
    setNewTask({ title: '', priority: 4, project: selectedProject, dueDate: '', note: '' });
    setShowAddModal(false);
    
    // Karma 포인트 증가
    setKarma(prev => prev + 1);
  };

  // 작업 완료 처리
  const handleTaskComplete = (item: TodoItem) => {
    toggle(item.id);
    if (!item.completed) {
      setKarma(prev => prev + 1);
    }
  };

  // 자연어 날짜 파싱 (간단한 버전)
  const parseNaturalDate = (text: string) => {
    const lower = text.toLowerCase();
    if (lower.includes('내일')) return 'tomorrow';
    if (lower.includes('다음 주')) return 'next week';
    if (lower.includes('오늘')) return 'today';
    return '';
  };

  // 일기 추가
  const addDiaryEntry = () => {
    if (!newDiaryEntry.title.trim() || !newDiaryEntry.content.trim()) return;
    
    const entry: DiaryEntry = {
      id: Date.now().toString(),
      date: new Date().toISOString().split('T')[0],
      title: newDiaryEntry.title.trim(),
      content: newDiaryEntry.content.trim(),
      mood: newDiaryEntry.mood,
      tags: newDiaryEntry.tags,
      createdAt: new Date().toISOString()
    };
    
    setDiaryEntries(prev => [entry, ...prev]);
    setNewDiaryEntry({ title: '', content: '', mood: 'neutral', tags: [] });
    setShowDiaryModal(false);
  };

  // 가계부 항목 추가
  const addExpenseEntry = () => {
    if (!newExpenseEntry.amount.trim() || !newExpenseEntry.description.trim()) return;
    
    // 천단위 구분 제거하고 숫자로 변환
    const numericAmount = parseFloat(newExpenseEntry.amount.replace(/,/g, ''));
    
    // 카테고리 결정 (커스텀 카테고리가 있으면 사용, 없으면 기본 카테고리)
    const finalCategory = showCustomCategory && customCategory.trim() 
      ? customCategory.trim() as ExpenseEntry['category']
      : newExpenseEntry.category;
    
    const entry: ExpenseEntry = {
      id: Date.now().toString(),
      date: new Date().toISOString().split('T')[0],
      amount: numericAmount,
      category: finalCategory,
      description: newExpenseEntry.description.trim(),
      type: newExpenseEntry.type,
      createdAt: new Date().toISOString()
    };
    
    setExpenseEntries(prev => [entry, ...prev]);
    setNewExpenseEntry({ amount: '', category: 'other', description: '', type: 'expense' });
    setCustomCategory('');
    setShowCustomCategory(false);
    setShowExpenseModal(false);
  };

  // 메모 추가
  const addMemoEntry = () => {
    if (!newMemoEntry.title.trim() || !newMemoEntry.content.trim()) return;
    
    const entry: MemoEntry = {
      id: Date.now().toString(),
      title: newMemoEntry.title.trim(),
      content: newMemoEntry.content.trim(),
      color: newMemoEntry.color,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    setMemoEntries(prev => [entry, ...prev]);
    setNewMemoEntry({ title: '', content: '', color: '#FFD700' });
    setShowMemoModal(false);
  };

  // 기분 색상
  const getMoodColor = (mood: DiaryEntry['mood']) => {
    switch (mood) {
      case 'happy': return '#10B981';
      case 'sad': return '#EF4444';
      case 'excited': return '#F59E0B';
      case 'tired': return '#6B7280';
      default: return '#3B82F6';
    }
  };

  // 카테고리 색상
  const getCategoryColor = (category: ExpenseEntry['category']) => {
    switch (category) {
      case 'food': return '#EF4444';
      case 'transport': return '#3B82F6';
      case 'shopping': return '#8B5CF6';
      case 'entertainment': return '#F59E0B';
      case 'health': return '#10B981';
      default: return '#6B7280';
    }
  };

  // 카테고리 이름
  const getCategoryName = (category: ExpenseEntry['category']) => {
    switch (category) {
      case 'food': return '식비';
      case 'transport': return '교통비';
      case 'shopping': return '쇼핑';
      case 'entertainment': return '엔터테인먼트';
      case 'health': return '건강';
      case 'other': return '기타';
      default: return '기타';
    }
  };

  // 프로젝트 이름 번역
  const getProjectName = (projectName: string) => {
    switch (projectName) {
      case 'Inbox': return t('inbox', language);
      case 'Work': return t('work', language);
      case 'Personal': return t('personal', language);
      case 'Shopping': return t('shopping', language);
      case 'Health': return t('health', language);
      case 'Study': return t('study', language);
      case 'Travel': return t('travel', language);
      case 'Finance': return t('finance', language);
      case 'D-day': return t('dday', language);
      case '기념일': return t('anniversary', language);
      default: return projectName; // 커스텀 프로젝트는 그대로 표시
    }
  };

  // 금액 포맷팅 함수
  const formatAmount = (value: string) => {
    // 숫자가 아닌 문자 제거
    const numericValue = value.replace(/[^0-9.]/g, '');
    // 소수점이 여러 개인 경우 첫 번째만 유지
    const parts = numericValue.split('.');
    const formattedParts = parts.length > 1 ? [parts[0], parts.slice(1).join('')] : [numericValue];
    
    if (formattedParts[0]) {
      // 천단위 구분 추가
      formattedParts[0] = parseInt(formattedParts[0]).toLocaleString();
    }
    
    return formattedParts.join('.');
  };

  // 금액 입력 핸들러
  const handleAmountChange = (text: string) => {
    const formatted = formatAmount(text);
    setNewExpenseEntry({...newExpenseEntry, amount: formatted});
  };

  // 화폐 기호 가져오기
  const getCurrencySymbol = (currency: string) => {
    switch (currency) {
      case 'USD': return '$';
      case 'KRW': return '₩';
      case 'JPY': return '¥';
      case 'CNY': return '¥';
      case 'EUR': return '€';
      default: return '$';
    }
  };

  // D-day 계산 함수
  const calculateDday = (targetDate: string) => {
    const today = new Date();
    const target = new Date(targetDate);
    
    // 날짜를 자정으로 설정하여 정확한 일수 계산
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);
    
    const diffTime = target.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) {
      return { text: 'D-Day', color: '#FFD700' };
    } else if (diffDays > 0) {
      return { text: `D-${diffDays}`, color: '#EF4444' };
    } else {
      return { text: `D+${Math.abs(diffDays)}`, color: '#3B82F6' };
    }
  };

  // 검색 결과 필터링
  const getSearchResults = () => {
    if (!searchQuery.trim()) return [];
    
    const results = [];
    
    // 작업 검색
    const filteredTasks = items.filter(item => 
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.note && item.note.toLowerCase().includes(searchQuery.toLowerCase()))
    );
    
    if (filteredTasks.length > 0) {
      results.push({
        type: 'tasks',
        title: t('tasks', language),
        count: filteredTasks.length,
        items: filteredTasks
      });
    }
    
    // 일기 검색
    const filteredDiary = diaryEntries.filter(entry => 
      entry.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.content.toLowerCase().includes(searchQuery.toLowerCase())
    );
    
    if (filteredDiary.length > 0) {
      results.push({
        type: 'diary',
        title: t('diary', language),
        count: filteredDiary.length,
        items: filteredDiary
      });
    }
    
    // 가계부 검색
    const filteredExpenses = expenseEntries.filter(entry => 
      entry.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.category.toLowerCase().includes(searchQuery.toLowerCase())
    );
    
    if (filteredExpenses.length > 0) {
      results.push({
        type: 'money',
        title: t('money', language),
        count: filteredExpenses.length,
        items: filteredExpenses
      });
    }
    
    // 메모 검색
    const filteredMemos = memoEntries.filter(entry => 
      entry.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.content.toLowerCase().includes(searchQuery.toLowerCase())
    );
    
    if (filteredMemos.length > 0) {
      results.push({
        type: 'memo',
        title: t('memo', language),
        count: filteredMemos.length,
        items: filteredMemos
      });
    }
    
    return results;
  };

  // 프로젝트 관리 함수들
  const addProject = () => {
    if (!newProjectName.trim()) return;
    
    const projectColors = [
      '#8B5CF6', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', 
      '#06B6D4', '#8B5CF6', '#EC4899', '#F97316', '#84CC16'
    ];
    
    const randomColor = projectColors[Math.floor(Math.random() * projectColors.length)];
    
    setProjects(prev => [...prev, { 
      name: newProjectName.trim(), 
      color: randomColor, 
      count: 0 
    }]);
    setNewProjectName('');
  };

  const deleteProject = (projectName: string) => {
    if (projectName === 'Inbox') return; // Inbox는 삭제 불가
    
    setProjects(prev => prev.filter(p => p.name !== projectName));
    
    // 해당 프로젝트의 모든 작업을 Inbox로 이동
    items.forEach(item => {
      if ((item as TodoistItem).project === projectName) {
        update(item.id, { ...item, project: 'Inbox' });
      }
    });
    
    // 현재 선택된 프로젝트가 삭제된 프로젝트라면 Inbox로 변경
    if (selectedProject === projectName) {
      setSelectedProject('Inbox');
    }
  };

  const renameProject = (oldName: string, newName: string) => {
    if (!newName.trim() || oldName === 'Inbox') return; // Inbox는 이름 변경 불가
    
    setProjects(prev => prev.map(p => 
      p.name === oldName ? { ...p, name: newName.trim() } : p
    ));
    
    // 해당 프로젝트의 모든 작업의 프로젝트명 업데이트
    items.forEach(item => {
      if ((item as TodoistItem).project === oldName) {
        update(item.id, { ...item, project: newName.trim() });
      }
    });
    
    // 현재 선택된 프로젝트가 변경된 프로젝트라면 업데이트
    if (selectedProject === oldName) {
      setSelectedProject(newName.trim());
    }
    
    setEditingProject(null);
  };

  // 기본 프로젝트 변경 함수
  const changeDefaultProject = async (projectName: string) => {
    setDefaultProject(projectName);
    
    // AsyncStorage에 저장
    const uid = currentUser?.uid;
    const key = uid ? `u:${uid}:defaultProject` : 'defaultProject';
    await AsyncStorage.setItem(key, projectName);
  };

  // Todoist 스타일 아이템 렌더링
  const renderTaskItem = ({ item }: { item: TodoItem }) => {
    const todoistItem = item as TodoistItem;
    const priority = todoistItem.priority || 4;
    const isDdayProject = todoistItem.project === 'D-day' || todoistItem.project === '기념일';
    
    return (
      <View style={styles.taskItem}>
        <TouchableOpacity 
          style={styles.taskCheckbox} 
          onPress={() => handleTaskComplete(item)}
        >
          <View style={[
            styles.checkboxCircle, 
            item.completed && styles.checkboxCompleted
          ]}>
            {item.completed && <Text style={styles.checkmark}>✓</Text>}
          </View>
        </TouchableOpacity>
        
        <View style={styles.taskContent}>
          <View style={styles.taskHeader}>
            <Text style={[
              styles.taskTitle, 
              item.completed && styles.taskCompleted
            ]}>
              {item.title}
            </Text>
            <View style={styles.taskActions}>
              {priority < 4 && (
                <View style={[
                  styles.priorityFlag, 
                  { backgroundColor: getPriorityColor(priority) }
                ]} />
              )}
              <TouchableOpacity 
                style={styles.moreButton}
                onPress={() => remove(item.id)}
              >
                <MoreHorizontal size={16} color="#6B7280" />
              </TouchableOpacity>
            </View>
          </View>
          
          {item.note && (
            <Text style={styles.taskNote}>{item.note}</Text>
          )}
          
          <View style={styles.taskMeta}>
            {todoistItem.project && (
              <View style={styles.projectTag}>
                <Text style={styles.projectText}>{todoistItem.project}</Text>
              </View>
            )}
            {isDdayProject && todoistItem.dueDate && (
              <View style={styles.ddayContainer}>
                <Text style={[
                  styles.ddayText,
                  { color: calculateDday(todoistItem.dueDate).color }
                ]}>
                  {calculateDday(todoistItem.dueDate).text}
                </Text>
              </View>
            )}
            {/* 디버깅용 - D-day 조건 확인 */}
            {isDdayProject && !todoistItem.dueDate && (
              <View style={styles.ddayContainer}>
                <Text style={[styles.ddayText, { color: '#FF6B6B' }]}>
                  날짜 필요
                </Text>
              </View>
            )}
            {!isDdayProject && todoistItem.dueDate && (
              <View style={styles.dueDateTag}>
                <Clock size={12} color="#6B7280" />
                <Text style={styles.dueDateText}>{todoistItem.dueDate}</Text>
              </View>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <ThemedView style={styles.container}>
      {/* 앱 상단바 */}
      <TopBar 
        title={username} 
        onMenuPress={() => setMenuOpen(true)}
        onProfilePress={() => setProfileOpen(true)}
        avatarUri={avatarUri} 
      />
      
      {/* Todoist 스타일 헤더 */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerLeft}>
            <ThemedText type="title" style={styles.headerTitle}>{currentUser?.email?.split('@')[0] || 'User'} {t('todo', language)}</ThemedText>
            <View style={styles.karmaContainer}>
              <Star size={16} color="#FFD700" fill="#FFD700" />
              <Text style={styles.karmaText}>{karma}</Text>
            </View>
          </View>
          <View style={styles.headerIcons}>
            <TouchableOpacity style={styles.searchButton} onPress={() => setShowSearchModal(true)}>
              <Search size={20} color="#6B7280" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.alarmButton} onPress={() => setShowAlarmModal(true)}>
              <Bell size={20} color="#6B7280" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.settingsButton} onPress={() => setShowSettingsModal(true)}>
              <Settings size={20} color="#6B7280" />
            </TouchableOpacity>
          </View>
        </View>
        
        {/* 탭 네비게이션 */}
        <View style={styles.tabContainer}>
          <View style={styles.tabScrollContent}>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'todo' && styles.tabActive]}
              onPress={() => setActiveTab('todo')}
            >
              <CheckSquare size={16} color={activeTab === 'todo' ? '#FFD700' : '#6B7280'} />
              <Text style={[styles.tabText, activeTab === 'todo' && styles.tabTextActive]}>{t('todo', language)}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.tab, activeTab === 'diary' && styles.tabActive]}
              onPress={() => setActiveTab('diary')}
            >
              <BookOpen size={16} color={activeTab === 'diary' ? '#FFD700' : '#6B7280'} />
              <Text style={[styles.tabText, activeTab === 'diary' && styles.tabTextActive]}>{t('diary', language)}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.tab, activeTab === 'money' && styles.tabActive]}
              onPress={() => setActiveTab('money')}
            >
              <DollarSign size={16} color={activeTab === 'money' ? '#FFD700' : '#6B7280'} />
              <Text style={[styles.tabText, activeTab === 'money' && styles.tabTextActive]}>{t('money', language)}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.tab, activeTab === 'memo' && styles.tabActive]}
              onPress={() => setActiveTab('memo')}
            >
              <StickyNote size={16} color={activeTab === 'memo' ? '#FFD700' : '#6B7280'} />
              <Text style={[styles.tabText, activeTab === 'memo' && styles.tabTextActive]}>{t('memo', language)}</Text>
            </TouchableOpacity>
          </View>
        </View>
        
        {/* 빠른 추가 입력창 (Todo 탭에서만 표시) */}
        {activeTab === 'todo' && (
          <View style={styles.quickAddContainer}>
            <TouchableOpacity 
              style={styles.quickAddButton}
              onPress={() => setShowAddModal(true)}
            >
              <Plus size={16} color="#6B7280" />
              <Text style={styles.quickAddText}>{t('addTask', language)}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* 콘텐츠 영역 */}
      <View style={styles.contentArea}>
        {/* 프로젝트 사이드바 (Todo 탭에서만 표시) */}
        {activeTab === 'todo' && (
          sidebarMode === 'min' ? (
            <View style={styles.sidebarCollapsed}>
              <TouchableOpacity style={styles.expandBtnBig} onPress={() => setSidebarMode('mid')}>
                <Text style={styles.expandBtnText}>{'>>'}</Text>
              </TouchableOpacity>
              
              {/* 최소화된 프로젝트 색상들 */}
              <View style={styles.minimizedProjectList}>
                {projects
                  .sort((a, b) => {
                    // 기본 프로젝트를 맨 위로
                    if (a.name === defaultProject) return -1;
                    if (b.name === defaultProject) return 1;
                    return 0;
                  })
                  .map((project, index) => (
                    <TouchableOpacity
                      key={index}
                      style={[
                        styles.minimizedProjectItem,
                        selectedProject === project.name && styles.minimizedProjectItemActive
                      ]}
                      onPress={() => setSelectedProject(project.name)}
                    >
                      <View style={[styles.projectColor, { backgroundColor: project.color }]} />
                    </TouchableOpacity>
                  ))}
              </View>
              
            </View>
          ) : (
            <View style={[styles.sidebar, { flex: sidebarFlex }]}>
              <View style={styles.sidebarControls}>
                <TouchableOpacity style={[styles.modeBtn, sidebarMode === 'min' && styles.modeBtnActive]} onPress={() => setSidebarMode('min')}>
                  <Text style={[styles.modeBtnText, sidebarMode === 'min' && styles.modeBtnTextActive]}>—</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modeBtn, sidebarMode === 'basic' && styles.modeBtnActive]} onPress={() => setSidebarMode('basic')}>
                  <Text style={[styles.modeBtnText, sidebarMode === 'basic' && styles.modeBtnTextActive]}>◧</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modeBtn, sidebarMode === 'mid' && styles.modeBtnActive]} onPress={() => setSidebarMode('mid')}>
                  <Text style={[styles.modeBtnText, sidebarMode === 'mid' && styles.modeBtnTextActive]}>⧉</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modeBtn, sidebarMode === 'max' && styles.modeBtnActive]} onPress={() => setSidebarMode('max')}>
                  <Text style={[styles.modeBtnText, sidebarMode === 'max' && styles.modeBtnTextActive]}>▣</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.projectList}>
                {projects
                  .sort((a, b) => {
                    // 기본 프로젝트를 맨 위로
                    if (a.name === defaultProject) return -1;
                    if (b.name === defaultProject) return 1;
                    return 0;
                  })
                  .map((project, index) => (
                  <TouchableOpacity
                    key={index}
                    style={[
                      styles.projectItem,
                      selectedProject === project.name && styles.projectItemActive
                    ]}
                    onPress={() => setSelectedProject(project.name)}
                  >
                    <View style={[styles.projectColor, { backgroundColor: project.color }]} />
                    <Text style={[
                      styles.projectName,
                      selectedProject === project.name && styles.projectNameActive
                    ]}>
                      {getProjectName(project.name)}
                    </Text>
                    <Text style={styles.projectCount}>{project.count}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )
        )}

        {/* 메인 콘텐츠 */}
        <View style={[
          styles.mainContent, 
          activeTab !== 'todo' && styles.mainContentFull,
          activeTab === 'todo' && { flex: mainFlex }
        ]}>
        {activeTab === 'todo' && (
          <>
            <View style={styles.contentHeader}>
              <Text style={styles.contentTitle}>{selectedProject}</Text>
              <Text style={styles.taskCount}>{filtered.length} {t('tasks', language)}</Text>
            </View>
            
            <FlatList
              data={filtered}
              keyExtractor={i => i.id}
              renderItem={renderTaskItem}
              contentContainerStyle={styles.taskList}
              showsVerticalScrollIndicator={false}
            />
          </>
        )}
        
        {activeTab === 'diary' && (
          <View style={styles.tabContent}>
            <View style={styles.contentHeader}>
              <Text style={styles.contentTitle}>{t('diary', language)}</Text>
              <TouchableOpacity 
                style={styles.addButton}
                onPress={() => setShowDiaryModal(true)}
              >
                <Plus size={16} color="#FFD700" />
                <Text style={styles.addButtonText}>{t('newEntry', language)}</Text>
              </TouchableOpacity>
            </View>
            
            {diaryEntries.length === 0 ? (
              <View style={styles.placeholderContent}>
                <BookOpen size={48} color="#6B7280" />
                <Text style={styles.placeholderTitle}>{t('noDiaryEntries', language)}</Text>
                <Text style={styles.placeholderText}>{t('startWritingDiary', language)}</Text>
                <TouchableOpacity 
                  style={styles.primaryButton}
                  onPress={() => setShowDiaryModal(true)}
                >
                  <Text style={styles.primaryButtonText}>{t('writeFirstEntry', language)}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <FlatList
                data={diaryEntries}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.listContainer}
                renderItem={({ item }) => (
                  <View style={styles.diaryCard}>
                    <View style={styles.diaryHeader}>
                      <Text style={styles.diaryTitle}>{item.title}</Text>
                      <View style={[styles.moodIndicator, { backgroundColor: getMoodColor(item.mood) }]} />
                    </View>
                    <Text style={styles.diaryDate}>{item.date}</Text>
                    <Text style={styles.diaryContent} numberOfLines={3}>{item.content}</Text>
                    {item.tags.length > 0 && (
                      <View style={styles.tagsContainer}>
                        {item.tags.map((tag, index) => (
                          <View key={index} style={styles.tag}>
                            <Text style={styles.tagText}>{tag}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              />
            )}
          </View>
        )}
        
        {activeTab === 'money' && (
          <View style={styles.tabContent}>
            <View style={styles.contentHeader}>
              <Text style={styles.contentTitle}>{t('expenseTracker', language)}</Text>
              <TouchableOpacity 
                style={styles.addButton}
                onPress={() => setShowExpenseModal(true)}
              >
                <Plus size={16} color="#FFD700" />
                <Text style={styles.addButtonText}>{t('addEntry', language)}</Text>
              </TouchableOpacity>
            </View>
            
            {expenseEntries.length === 0 ? (
              <View style={styles.placeholderContent}>
                <DollarSign size={48} color="#6B7280" />
                <Text style={styles.placeholderTitle}>{t('noExpensesTracked', language)}</Text>
                <Text style={styles.placeholderText}>{t('startTrackingExpenses', language)}</Text>
                <TouchableOpacity 
                  style={styles.primaryButton}
                  onPress={() => setShowExpenseModal(true)}
                >
                  <Text style={styles.primaryButtonText}>{t('addFirstEntry', language)}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <FlatList
                data={expenseEntries}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.listContainer}
                renderItem={({ item }) => (
                  <View style={styles.expenseCard}>
                    <View style={styles.expenseHeader}>
                      <Text style={styles.expenseDescription}>{item.description}</Text>
                      <Text style={[
                        styles.expenseAmount,
                        { color: item.type === 'income' ? '#10B981' : '#EF4444' }
                      ]}>
                        {item.type === 'income' ? '+' : '-'}{getCurrencySymbol(currency)}{item.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </Text>
                    </View>
                    <View style={styles.expenseMeta}>
                      <View style={[styles.categoryTag, { backgroundColor: getCategoryColor(item.category) }]}>
                        <Text style={styles.categoryText}>{item.category}</Text>
                      </View>
                      <Text style={styles.expenseDate}>{item.date}</Text>
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        )}
        
        {activeTab === 'memo' && (
          <View style={styles.tabContent}>
            <View style={styles.contentHeader}>
              <Text style={styles.contentTitle}>{t('quickMemos', language)}</Text>
              <TouchableOpacity 
                style={styles.addButton}
                onPress={() => setShowMemoModal(true)}
              >
                <Plus size={16} color="#FFD700" />
                <Text style={styles.addButtonText}>{t('newMemo', language)}</Text>
              </TouchableOpacity>
            </View>
            
            {memoEntries.length === 0 ? (
              <View style={styles.placeholderContent}>
                <StickyNote size={48} color="#6B7280" />
                <Text style={styles.placeholderTitle}>{t('noMemosYet', language)}</Text>
                <Text style={styles.placeholderText}>{t('jotDownNotes', language)}</Text>
                <TouchableOpacity 
                  style={styles.primaryButton}
                  onPress={() => setShowMemoModal(true)}
                >
                  <Text style={styles.primaryButtonText}>{t('createFirstMemo', language)}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <FlatList
                data={memoEntries}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.listContainer}
                numColumns={2}
                renderItem={({ item }) => (
                  <View style={[styles.memoCard, { backgroundColor: item.color }]}>
                    <Text style={styles.memoTitle} numberOfLines={2}>{item.title}</Text>
                    <Text style={styles.memoContent} numberOfLines={4}>{item.content}</Text>
                    <Text style={styles.memoDate}>
                      {new Date(item.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                )}
              />
            )}
          </View>
        )}
        </View>
      </View>

      {/* Todoist 스타일 추가 모달 */}
      <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.addModalContainer}>
            <View style={styles.addModalHeader}>
              <Text style={styles.addModalTitle}>{t('addTodo', language)}</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Text style={styles.addModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.addModalContent}>
              <TextInput
                style={styles.addModalInput}
                placeholder={t('taskName', language)}
                placeholderTextColor="#6B7280"
                value={newTask.title}
                onChangeText={(text) => setNewTask({...newTask, title: text})}
                autoFocus
              />
              
              <TextInput
                style={styles.addModalNote}
                placeholder={t('addNote', language)}
                placeholderTextColor="#6B7280"
                value={newTask.note}
                onChangeText={(text) => setNewTask({...newTask, note: text})}
                multiline
              />
              
              <View style={styles.addModalOptions}>
                <View style={styles.optionRow}>
                  <Text style={styles.optionLabel}>{t('priority', language)}</Text>
                  <View style={styles.priorityOptions}>
                    {[1, 2, 3, 4].map((p) => (
                      <TouchableOpacity
                        key={p}
                        style={[
                          styles.priorityOption,
                          { backgroundColor: getPriorityColor(p) },
                          newTask.priority === p && styles.priorityOptionActive
                        ]}
                        onPress={() => setNewTask({...newTask, priority: p as 1|2|3|4})}
                      />
                    ))}
                  </View>
                </View>
                
                <View style={styles.optionRow}>
                  <Text style={styles.optionLabel}>{t('project', language)}</Text>
                  <TouchableOpacity 
                    style={styles.projectSelector}
                    onPress={() => setShowProjectSelector(true)}
                  >
                    <Text style={styles.projectSelectorText}>{getProjectName(newTask.project)}</Text>
                  </TouchableOpacity>
                </View>
                
                {(newTask.project === 'D-day' || newTask.project === '기념일') && (
                  <View style={styles.optionRow}>
                    <Text style={styles.optionLabel}>
                      {newTask.project === 'D-day' ? 'Target Date' : 'Anniversary Date'}
                    </Text>
                    <TextInput
                      style={styles.addModalInput}
                      placeholder="YYYY-MM-DD"
                      value={newTask.dueDate || ''}
                      onChangeText={(text) => setNewTask({...newTask, dueDate: text})}
                    />
                  </View>
                )}
              </View>
            </View>
            
            <View style={styles.addModalActions}>
              <TouchableOpacity 
                style={styles.addModalCancel}
                onPress={() => setShowAddModal(false)}
              >
                <Text style={styles.addModalCancelText}>{t('cancel', language)}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.addModalSave}
                onPress={addNewTask}
              >
                <Text style={styles.addModalSaveText}>{t('addTodo', language)}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 일기 추가 모달 */}
      <Modal visible={showDiaryModal} transparent animationType="slide" onRequestClose={() => setShowDiaryModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.addModalContainer}>
            <View style={styles.addModalHeader}>
              <Text style={styles.addModalTitle}>{t('newDiaryEntry', language)}</Text>
              <TouchableOpacity onPress={() => setShowDiaryModal(false)}>
                <Text style={styles.addModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.addModalContent}>
              <TextInput
                style={styles.addModalInput}
                placeholder={t('entryTitle', language)}
                placeholderTextColor="#6B7280"
                value={newDiaryEntry.title}
                onChangeText={(text) => setNewDiaryEntry({...newDiaryEntry, title: text})}
                autoFocus
              />
              
              <TextInput
                style={styles.addModalNote}
                placeholder={t('writeYourThoughts', language)}
                placeholderTextColor="#6B7280"
                value={newDiaryEntry.content}
                onChangeText={(text) => setNewDiaryEntry({...newDiaryEntry, content: text})}
                multiline
              />
              
              <View style={styles.addModalOptions}>
                <View style={styles.optionRow}>
                  <Text style={styles.optionLabel}>{t('mood', language)}</Text>
                  <View style={styles.moodOptions}>
                    {(['happy', 'sad', 'neutral', 'excited', 'tired'] as const).map((mood) => (
                      <TouchableOpacity
                        key={mood}
                        style={[
                          styles.moodOption,
                          { backgroundColor: getMoodColor(mood) },
                          newDiaryEntry.mood === mood && styles.moodOptionActive
                        ]}
                        onPress={() => setNewDiaryEntry({...newDiaryEntry, mood})}
                      />
                    ))}
                  </View>
                </View>
              </View>
            </View>
            
            <View style={styles.addModalActions}>
              <TouchableOpacity 
                style={styles.addModalCancel}
                onPress={() => setShowDiaryModal(false)}
              >
                <Text style={styles.addModalCancelText}>{t('cancel', language)}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.addModalSave}
                onPress={addDiaryEntry}
              >
                <Text style={styles.addModalSaveText}>{t('saveEntry', language)}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 가계부 추가 모달 */}
      <Modal visible={showExpenseModal} transparent animationType="slide" onRequestClose={() => setShowExpenseModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.addModalContainer}>
            <View style={styles.addModalHeader}>
              <Text style={styles.addModalTitle}>{t('addExpenseRecord', language)}</Text>
              <TouchableOpacity onPress={() => setShowExpenseModal(false)}>
                <Text style={styles.addModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.addModalContent}>
              <View style={styles.optionRow}>
                <Text style={styles.optionLabel}>{t('type', language)}</Text>
                <View style={styles.typeOptions}>
                  <TouchableOpacity
                    style={[
                      styles.typeOption,
                      newExpenseEntry.type === 'expense' && styles.typeOptionActive
                    ]}
                    onPress={() => setNewExpenseEntry({...newExpenseEntry, type: 'expense'})}
                  >
                    <Text style={[
                      styles.typeOptionText,
                      newExpenseEntry.type === 'expense' && styles.typeOptionTextActive
                    ]}>{t('expense', language)}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.typeOption,
                      newExpenseEntry.type === 'income' && styles.typeOptionActive
                    ]}
                    onPress={() => setNewExpenseEntry({...newExpenseEntry, type: 'income'})}
                  >
                    <Text style={[
                      styles.typeOptionText,
                      newExpenseEntry.type === 'income' && styles.typeOptionTextActive
                    ]}>{t('income', language)}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <TextInput
                style={styles.addModalInput}
                placeholder={`${t('expenseAmount', language)} (${getCurrencySymbol(currency)})`}
                placeholderTextColor="#6B7280"
                value={newExpenseEntry.amount}
                onChangeText={handleAmountChange}
                keyboardType="numeric"
              />
              
              <TextInput
                style={styles.addModalInput}
                placeholder={t('description', language)}
                placeholderTextColor="#6B7280"
                value={newExpenseEntry.description}
                onChangeText={(text) => setNewExpenseEntry({...newExpenseEntry, description: text})}
              />
              
              <View style={styles.optionRow}>
                <Text style={styles.optionLabel}>{t('category', language)}</Text>
                <View style={styles.categoryOptions}>
                  {(['food', 'transport', 'shopping', 'entertainment', 'health', 'other'] as const).map((category) => (
                    <TouchableOpacity
                      key={category}
                      style={[
                        styles.categoryOption,
                        { backgroundColor: getCategoryColor(category) },
                        newExpenseEntry.category === category && !showCustomCategory && styles.categoryOptionActive
                      ]}
                      onPress={() => {
                        setNewExpenseEntry({...newExpenseEntry, category});
                        setShowCustomCategory(false);
                        setSelectedCategoryName(getCategoryName(category));
                      }}
                    />
                  ))}
                  <TouchableOpacity
                    style={[
                      styles.categoryOption,
                      { backgroundColor: '#6B7280' },
                      showCustomCategory && styles.categoryOptionActive
                    ]}
                    onPress={() => {
                      setShowCustomCategory(true);
                      setSelectedCategoryName('');
                    }}
                  />
                </View>
                
                {/* 카테고리 이름 표시/입력 공간 */}
                {showCustomCategory ? (
                  <TextInput
                    style={styles.categoryInputField}
                    placeholder="카테고리 이름을 입력하세요"
                    placeholderTextColor="#6B7280"
                    value={customCategory}
                    onChangeText={(text) => {
                      setCustomCategory(text);
                      setSelectedCategoryName(text);
                    }}
                    autoFocus
                  />
                ) : (
                  <Text style={styles.categoryNameText}>
                    {selectedCategoryName || getCategoryName(newExpenseEntry.category)}
                  </Text>
                )}
              </View>
            </View>
            
            <View style={styles.addModalActions}>
              <TouchableOpacity 
                style={styles.addModalCancel}
                onPress={() => setShowExpenseModal(false)}
              >
                <Text style={styles.addModalCancelText}>{t('cancel', language)}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.addModalSave}
                onPress={addExpenseEntry}
              >
                <Text style={styles.addModalSaveText}>{t('addExpenseRecord', language)}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 메모 추가 모달 */}
      <Modal visible={showMemoModal} transparent animationType="slide" onRequestClose={() => setShowMemoModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.addModalContainer}>
            <View style={styles.addModalHeader}>
              <Text style={styles.addModalTitle}>{t('newMemo', language)}</Text>
              <TouchableOpacity onPress={() => setShowMemoModal(false)}>
                <Text style={styles.addModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.addModalContent}>
              <TextInput
                style={styles.addModalInput}
                placeholder={t('memoTitle', language)}
                placeholderTextColor="#6B7280"
                value={newMemoEntry.title}
                onChangeText={(text) => setNewMemoEntry({...newMemoEntry, title: text})}
                autoFocus
              />
              
              <TextInput
                style={styles.addModalNote}
                placeholder={t('writeYourMemo', language)}
                placeholderTextColor="#6B7280"
                value={newMemoEntry.content}
                onChangeText={(text) => setNewMemoEntry({...newMemoEntry, content: text})}
                multiline
              />
              
              <View style={styles.optionRow}>
                <Text style={styles.optionLabel}>{t('color', language)}</Text>
                <View style={styles.colorOptions}>
                  {['#FFD700', '#EF4444', '#10B981', '#3B82F6', '#8B5CF6', '#F59E0B'].map((color) => (
                    <TouchableOpacity
                      key={color}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color },
                        newMemoEntry.color === color && styles.colorOptionActive
                      ]}
                      onPress={() => setNewMemoEntry({...newMemoEntry, color})}
                    />
                  ))}
                </View>
              </View>
            </View>
            
            <View style={styles.addModalActions}>
              <TouchableOpacity 
                style={styles.addModalCancel}
                onPress={() => setShowMemoModal(false)}
              >
                <Text style={styles.addModalCancelText}>{t('cancel', language)}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.addModalSave}
                onPress={addMemoEntry}
              >
                <Text style={styles.addModalSaveText}>{t('createMemo', language)}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Profile Sheet */}
      <ProfileSheet 
        visible={profileOpen}
        onClose={() => setProfileOpen(false)}
        onSaved={async (newAvatarUri) => {
          setAvatarUri(newAvatarUri);
          setProfileOpen(false);
          
          // username도 다시 로드
          if (currentUser?.uid) {
            const info = await AsyncStorage.getItem(`u:${currentUser.uid}:profile.info`);
            if (info) {
              try {
                const parsedInfo = JSON.parse(info);
                setUsername(parsedInfo.username || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
              } catch {
                setUsername(currentUser?.displayName || currentUser?.email?.split('@')[0] || 'User');
              }
            }
          }
        }}
      />

      {/* Hamburger Menu */}
      <HamburgerMenu 
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        avatarUri={avatarUri}
      />

      {/* Search Modal */}
      <Modal visible={showSearchModal} transparent animationType="slide" onRequestClose={() => setShowSearchModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.searchModalContainer}>
            <View style={styles.searchModalHeader}>
              <Text style={styles.searchModalTitle}>Search</Text>
              <TouchableOpacity onPress={() => setShowSearchModal(false)}>
                <Text style={styles.searchModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.searchInputContainer}>
              <Search size={20} color="#6B7280" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search tasks, diary, expenses, memos..."
                placeholderTextColor="#6B7280"
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoFocus
              />
            </View>
            
            <ScrollView style={styles.searchResults}>
              {searchQuery.trim() ? (
                getSearchResults().length > 0 ? (
                  getSearchResults().map((result, index) => (
                    <View key={index} style={styles.searchResultSection}>
                      <Text style={styles.searchResultSectionTitle}>
                        {result.title} ({result.count})
                      </Text>
                      {result.items.map((item, itemIndex) => (
                        <TouchableOpacity 
                          key={itemIndex} 
                          style={styles.searchResultItem}
                          onPress={() => {
                            setActiveTab(result.type as any);
                            setShowSearchModal(false);
                          }}
                        >
                          <Text style={styles.searchResultItemTitle}>
                            {result.type === 'tasks' ? item.title : 
                             result.type === 'diary' ? item.title :
                             result.type === 'money' ? item.description :
                             result.type === 'memo' ? item.title : ''}
                          </Text>
                          {result.type === 'tasks' && item.note && (
                            <Text style={styles.searchResultItemSubtitle} numberOfLines={1}>
                              {item.note}
                            </Text>
                          )}
                          {result.type === 'diary' && (
                            <Text style={styles.searchResultItemSubtitle} numberOfLines={1}>
                              {item.content}
                            </Text>
                          )}
                          {result.type === 'money' && (
                            <Text style={styles.searchResultItemSubtitle}>
                              {getCurrencySymbol(currency)}{item.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} • {item.category}
                            </Text>
                          )}
                          {result.type === 'memo' && (
                            <Text style={styles.searchResultItemSubtitle} numberOfLines={1}>
                              {item.content}
                            </Text>
                          )}
                        </TouchableOpacity>
                      ))}
                    </View>
                  ))
                ) : (
                  <View style={styles.noResultsContainer}>
                    <Search size={48} color="#6B7280" />
                    <Text style={styles.noResultsTitle}>No results found</Text>
                    <Text style={styles.noResultsText}>Try searching for something else</Text>
                  </View>
                )
              ) : (
                <View style={styles.noResultsContainer}>
                  <Search size={48} color="#6B7280" />
                  <Text style={styles.noResultsTitle}>Search everything</Text>
                  <Text style={styles.noResultsText}>Search across tasks, diary entries, expenses, and memos</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Settings Modal */}
      <Modal visible={showSettingsModal} transparent animationType="slide" onRequestClose={() => setShowSettingsModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.settingsModalContainer}>
            <View style={styles.settingsModalHeader}>
              <Text style={styles.settingsModalTitle}>To-Do Settings</Text>
              <TouchableOpacity onPress={() => setShowSettingsModal(false)}>
                <Text style={styles.settingsModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <ScrollView style={styles.settingsContent}>
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Display</Text>
                <TouchableOpacity 
                  style={styles.settingsItem}
                  onPress={() => setShowDefaultProjectModal(true)}
                >
                  <Text style={styles.settingsItemLabel}>Default Project</Text>
                  <View style={styles.settingsItemValueContainer}>
                    <Text style={styles.settingsItemValue}>{defaultProject}</Text>
                    <Text style={styles.settingsItemArrow}>›</Text>
                  </View>
                </TouchableOpacity>
                <View style={styles.settingsItem}>
                  <Text style={styles.settingsItemLabel}>Sidebar Mode</Text>
                  <Text style={styles.settingsItemValue}>{sidebarMode}</Text>
                </View>
              </View>
              
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Data</Text>
                <View style={styles.settingsItem}>
                  <Text style={styles.settingsItemLabel}>Total Tasks</Text>
                  <Text style={styles.settingsItemValue}>{items.length}</Text>
                </View>
                <View style={styles.settingsItem}>
                  <Text style={styles.settingsItemLabel}>Completed Tasks</Text>
                  <Text style={styles.settingsItemValue}>{items.filter(item => item.completed).length}</Text>
                </View>
                <View style={styles.settingsItem}>
                  <Text style={styles.settingsItemLabel}>Diary Entries</Text>
                  <Text style={styles.settingsItemValue}>{diaryEntries.length}</Text>
                </View>
                <View style={styles.settingsItem}>
                  <Text style={styles.settingsItemLabel}>Expense Entries</Text>
                  <Text style={styles.settingsItemValue}>{expenseEntries.length}</Text>
                </View>
                <View style={styles.settingsItem}>
                  <Text style={styles.settingsItemLabel}>Memo Entries</Text>
                  <Text style={styles.settingsItemValue}>{memoEntries.length}</Text>
                </View>
              </View>
              
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Project Management</Text>
                <TouchableOpacity 
                  style={styles.settingsActionButton}
                  onPress={() => setShowProjectManagementModal(true)}
                >
                  <Text style={styles.settingsActionButtonText}>Manage Projects</Text>
                </TouchableOpacity>
              </View>
              
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Actions</Text>
                <TouchableOpacity style={styles.settingsActionButton}>
                  <Text style={styles.settingsActionButtonText}>Clear Completed Tasks</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.settingsActionButton}>
                  <Text style={styles.settingsActionButtonText}>Export Data</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.settingsActionButton}>
                  <Text style={styles.settingsActionButtonText}>Reset All Data</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Project Management Modal */}
      <Modal visible={showProjectManagementModal} transparent animationType="slide" onRequestClose={() => setShowProjectManagementModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.settingsModalContainer}>
            <View style={styles.settingsModalHeader}>
              <Text style={styles.settingsModalTitle}>Project Management</Text>
              <TouchableOpacity onPress={() => setShowProjectManagementModal(false)}>
                <Text style={styles.settingsModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <ScrollView style={styles.settingsContent}>
              {/* Add New Project */}
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Add New Project</Text>
                <View style={styles.addProjectContainer}>
                  <TextInput
                    style={styles.addProjectInput}
                    placeholder="Enter project name"
                    value={newProjectName}
                    onChangeText={setNewProjectName}
                    onSubmitEditing={addProject}
                  />
                  <TouchableOpacity 
                    style={[styles.addProjectButton, !newProjectName.trim() && styles.addProjectButtonDisabled]}
                    onPress={addProject}
                    disabled={!newProjectName.trim()}
                  >
                    <Text style={styles.addProjectButtonText}>Add</Text>
                  </TouchableOpacity>
                </View>
              </View>
              
              {/* Project List */}
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Existing Projects</Text>
                {projects.map((project, index) => (
                  <View key={index} style={styles.projectItem}>
                    <View style={styles.projectInfo}>
                      <View style={[styles.projectColorDot, { backgroundColor: project.color }]} />
                      {editingProject?.name === project.name ? (
                        <TextInput
                          style={styles.projectNameInput}
                          value={editingProject.name}
                          onChangeText={(text) => setEditingProject({ ...editingProject, name: text })}
                          onSubmitEditing={() => renameProject(project.name, editingProject.name)}
                          autoFocus
                        />
                      ) : (
                        <Text style={styles.projectName}>{getProjectName(project.name)}</Text>
                      )}
                      <Text style={styles.projectCount}>({project.count})</Text>
                    </View>
                    <View style={styles.projectActions}>
                      {project.name !== 'Inbox' && (
                        <>
                          <TouchableOpacity 
                            style={styles.projectActionButton}
                            onPress={() => setEditingProject({ name: project.name, color: project.color })}
                          >
                            <Text style={styles.projectActionText}>Rename</Text>
                          </TouchableOpacity>
                          <TouchableOpacity 
                            style={[styles.projectActionButton, styles.deleteButton]}
                            onPress={() => deleteProject(project.name)}
                          >
                            <Text style={[styles.projectActionText, styles.deleteButtonText]}>Delete</Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Default Project Selection Modal */}
      <Modal visible={showDefaultProjectModal} transparent animationType="slide" onRequestClose={() => setShowDefaultProjectModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.settingsModalContainer}>
            <View style={styles.settingsModalHeader}>
              <Text style={styles.settingsModalTitle}>Select Default Project</Text>
              <TouchableOpacity onPress={() => setShowDefaultProjectModal(false)}>
                <Text style={styles.settingsModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <ScrollView style={styles.settingsContent}>
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>Choose Default Project</Text>
                {projects.map((project, index) => (
                  <TouchableOpacity
                    key={index}
                    style={[
                      styles.defaultProjectItem,
                      defaultProject === project.name && styles.defaultProjectItemActive
                    ]}
                    onPress={() => {
                      changeDefaultProject(project.name);
                      setShowDefaultProjectModal(false);
                    }}
                  >
                    <View style={styles.defaultProjectInfo}>
                      <View style={[styles.projectColorDot, { backgroundColor: project.color }]} />
                      <Text style={[
                        styles.defaultProjectName,
                        defaultProject === project.name && styles.defaultProjectNameActive
                      ]}>
                        {getProjectName(project.name)}
                      </Text>
                    </View>
                    {defaultProject === project.name && (
                      <Text style={styles.defaultProjectCheck}>✓</Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Alarm Modal */}
      <Modal visible={showAlarmModal} transparent animationType="slide" onRequestClose={() => setShowAlarmModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.alarmModalContainer}>
            <View style={styles.alarmModalHeader}>
              <Text style={styles.alarmModalTitle}>Set Alarm</Text>
              <TouchableOpacity onPress={() => setShowAlarmModal(false)}>
                <Text style={styles.alarmModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.alarmModalContent}>
              <View style={styles.alarmInputGroup}>
                <Text style={styles.alarmLabel}>Time</Text>
                <TextInput
                  style={styles.alarmInput}
                  placeholder="HH:MM (e.g., 09:30)"
                  placeholderTextColor="#6B7280"
                  value={alarmTime}
                  onChangeText={setAlarmTime}
                />
              </View>
              
              <View style={styles.alarmInputGroup}>
                <Text style={styles.alarmLabel}>Message</Text>
                <TextInput
                  style={styles.alarmInput}
                  placeholder="Alarm message..."
                  placeholderTextColor="#6B7280"
                  value={alarmMessage}
                  onChangeText={setAlarmMessage}
                />
              </View>
              
              <View style={styles.alarmPreview}>
                <Bell size={24} color="#FFD700" />
                <Text style={styles.alarmPreviewText}>
                  {alarmTime ? `Alarm set for ${alarmTime}` : 'Set alarm time'}
                </Text>
                {alarmMessage && (
                  <Text style={styles.alarmPreviewMessage}>{alarmMessage}</Text>
                )}
              </View>
            </View>
            
            <View style={styles.alarmModalActions}>
              <TouchableOpacity 
                style={styles.alarmModalCancel}
                onPress={() => setShowAlarmModal(false)}
              >
                <Text style={styles.alarmModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.alarmModalSave}
                onPress={() => {
                  // 알람 설정 로직 (실제 구현에서는 알람 API 사용)
                  console.log('Alarm set for:', alarmTime, 'Message:', alarmMessage);
                  setShowAlarmModal(false);
                  setAlarmTime('');
                  setAlarmMessage('');
                }}
              >
                <Text style={styles.alarmModalSaveText}>Set Alarm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Project Selector Modal */}
      <Modal visible={showProjectSelector} transparent animationType="slide" onRequestClose={() => setShowProjectSelector(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.projectSelectorModalContainer}>
            <View style={styles.projectSelectorModalHeader}>
              <Text style={styles.projectSelectorModalTitle}>Select Project</Text>
              <TouchableOpacity onPress={() => setShowProjectSelector(false)}>
                <Text style={styles.projectSelectorModalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.projectSelectorModalContent}>
              {projects.map((project, index) => (
                <TouchableOpacity
                  key={index}
                  style={[
                    styles.projectOption,
                    newTask.project === project.name && styles.projectOptionActive
                  ]}
                  onPress={() => {
                    setNewTask({...newTask, project: project.name});
                    setShowProjectSelector(false);
                  }}
                >
                  <View style={[styles.projectColor, { backgroundColor: project.color }]} />
                  <Text style={[
                    styles.projectOptionText,
                    newTask.project === project.name && styles.projectOptionTextActive
                  ]}>
                    {getProjectName(project.name)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  // 메인 컨테이너
  container: {
    flex: 1,
    backgroundColor: '#0D0D0D',
  },
  
  // 헤더 스타일
  header: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    backgroundColor: '#0D0D0D',
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  karmaContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  karmaText: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '600',
  },
  headerIcons: {
    flexDirection: 'row',
    gap: 8,
  },
  searchButton: {
    padding: 8,
  },
  alarmButton: {
    padding: 8,
  },
  settingsButton: {
    padding: 8,
  },
  
  // 탭 스타일
  tabContainer: {
    marginTop: 16,
    width: '100%',
  },
  tabScrollContent: {
    paddingHorizontal: 0,
    gap: 0,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#2A2A2A',
    marginHorizontal: 4,
  },
  tabActive: {
    backgroundColor: '#2A2A2A',
    borderColor: '#FFD700',
  },
  tabText: {
    color: '#6B7280',
    fontSize: 14,
    fontWeight: '500',
  },
  tabTextActive: {
    color: '#FFD700',
    fontWeight: '600',
  },
  
  // 빠른 추가
  quickAddContainer: {
    marginTop: 8,
  },
  quickAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  quickAddText: {
    color: '#6B7280',
    fontSize: 16,
  },
  
  // 콘텐츠 영역
  contentArea: {
    flex: 1,
    flexDirection: 'row',
  },
  
  // 사이드바
  sidebar: {
    flex: 3, // 기본값(렌더 직후 sidebarMode로 덮어씀)
    backgroundColor: '#1A1A1A',
    borderRightWidth: 1,
    borderRightColor: '#D4AF37',
    flexDirection: 'column',
  },
  sidebarCollapsed: {
    width: 36,
    backgroundColor: '#1A1A1A',
    borderRightWidth: 1,
    borderRightColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  collapsedMenu: {
    marginTop: 8,
    gap: 6,
    alignItems: 'center',
  },
  sidebarControls: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2A',
    backgroundColor: '#111',
  },
  expandBtnBig: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#2A2A2A',
    borderWidth: 1,
    borderColor: '#3A3A3A',
  },
  expandBtnText: {
    color: '#D4AF37',
    fontSize: 12,
    fontWeight: '700',
  },
  modeBtn: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#2A2A2A',
    borderWidth: 1,
    borderColor: '#3A3A3A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: {
    backgroundColor: '#D4AF37',
    borderColor: '#D4AF37',
  },
  modeBtnCollapsed: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  modeBtnText: {
    color: '#6B7280',
    fontSize: 12,
    fontWeight: '600',
  },
  modeBtnTextActive: {
    color: '#0D0D0D',
  },
  projectList: {
    paddingTop: 10,
  },
  projectItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 2,
    gap: 16,
    height: 18, // 고정 높이로 설정하여 사이드바 비율 무시
  },
  projectItemActive: {
    backgroundColor: '#1A1A1A',
  },
  projectColor: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  projectName: {
    flex: 1,
    color: '#9CA3AF',
    fontSize: 12,
  },
  projectNameActive: {
    color: '#FFFFFF',
  },
  projectCount: {
    color: '#6B7280',
    fontSize: 12,
  },
  
  // 메인 콘텐츠
  mainContent: {
    flex: 7, // 기본값(렌더 직후 sidebarMode로 덮어씀)
    backgroundColor: '#0D0D0D',
  },
  mainContentFull: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
  placeholderContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  placeholderTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginTop: 16,
    marginBottom: 8,
  },
  placeholderText: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
  },
  contentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  contentTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  taskCount: {
    color: '#6B7280',
    fontSize: 14,
  },
  taskList: {
    padding: 20,
  },
  
  // 작업 아이템
  taskItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  taskCheckbox: {
    marginRight: 12,
    marginTop: 2,
  },
  checkboxCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#374151',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxCompleted: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  taskContent: {
    flex: 1,
  },
  taskHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  taskTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
  },
  taskCompleted: {
    textDecorationLine: 'line-through',
    color: '#6B7280',
  },
  taskActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priorityFlag: {
    width: 4,
    height: 16,
    borderRadius: 2,
  },
  moreButton: {
    padding: 4,
  },
  taskNote: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  taskMeta: {
    flexDirection: 'row',
    gap: 8,
  },
  projectTag: {
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  projectText: {
    color: '#6B7280',
    fontSize: 12,
  },
  dueDateTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  dueDateText: {
    color: '#6B7280',
    fontSize: 12,
  },
  ddayContainer: {
    backgroundColor: '#1F2937',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#374151'
  },
  ddayText: {
    fontSize: 14,
    fontWeight: 'bold',
    fontFamily: 'monospace',
    textAlign: 'center'
  },
  
  // 모달 스타일
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'flex-end',
  },
  addModalContainer: {
    backgroundColor: '#0D0D0D',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
  },
  addModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  addModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  addModalClose: {
    fontSize: 20,
    color: '#6B7280',
  },
  addModalContent: {
    padding: 20,
  },
  addModalInput: {
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 16,
    marginBottom: 16,
  },
  addModalNote: {
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
    height: 80,
    textAlignVertical: 'top',
    marginBottom: 20,
  },
  addModalOptions: {
    gap: 16,
  },
  optionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionLabel: {
    color: '#9CA3AF',
    fontSize: 14,
  },
  priorityOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityOption: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  priorityOptionActive: {
    borderColor: '#FFFFFF',
  },
  projectSelector: {
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  projectSelectorText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
  addModalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#1A1A1A',
  },
  addModalCancel: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  addModalCancelText: {
    color: '#6B7280',
    fontSize: 14,
  },
  addModalSave: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  addModalSaveText: {
    color: '#0D0D0D',
    fontSize: 14,
    fontWeight: '600',
  },
  
  // 추가 버튼 스타일
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  addButtonText: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '600',
  },
  primaryButton: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 16,
  },
  primaryButtonText: {
    color: '#0D0D0D',
    fontSize: 16,
    fontWeight: '600',
  },
  
  // 리스트 컨테이너
  listContainer: {
    padding: 20,
  },
  
  // 일기 카드 스타일
  diaryCard: {
    backgroundColor: '#1A1A1A',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  diaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  diaryTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  moodIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  diaryDate: {
    color: '#6B7280',
    fontSize: 12,
    marginBottom: 8,
  },
  diaryContent: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tag: {
    backgroundColor: '#2A2A2A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tagText: {
    color: '#6B7280',
    fontSize: 12,
  },
  
  // 가계부 카드 스타일
  expenseCard: {
    backgroundColor: '#1A1A1A',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  expenseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  expenseDescription: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  expenseAmount: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  expenseMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  categoryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
  expenseDate: {
    color: '#6B7280',
    fontSize: 12,
  },
  
  // 메모 카드 스타일
  memoCard: {
    flex: 1,
    margin: 6,
    borderRadius: 12,
    padding: 16,
    minHeight: 120,
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  memoTitle: {
    color: '#0D0D0D',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  memoContent: {
    color: '#0D0D0D',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
    flex: 1,
  },
  memoDate: {
    color: '#0D0D0D',
    fontSize: 12,
    opacity: 0.7,
  },
  
  // 모달 옵션 스타일
  moodOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  moodOption: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  moodOptionActive: {
    borderColor: '#FFFFFF',
  },
  typeOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  typeOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  typeOptionActive: {
    backgroundColor: '#FFD700',
    borderColor: '#FFD700',
  },
  typeOptionText: {
    color: '#6B7280',
    fontSize: 12,
  },
  typeOptionTextActive: {
    color: '#0D0D0D',
    fontWeight: '600',
  },
  categoryOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryOption: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  categoryOptionActive: {
    borderColor: '#FFFFFF',
  },
  colorOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  colorOption: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorOptionActive: {
    borderColor: '#FFFFFF',
  },
  
  // 검색 모달 스타일
  searchModalContainer: {
    flex: 1,
    backgroundColor: '#0D0D0D',
    marginTop: 100,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  searchModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  searchModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  searchModalClose: {
    fontSize: 24,
    color: '#6B7280',
    fontWeight: 'bold',
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
    gap: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#FFFFFF',
    paddingVertical: 8,
  },
  searchResults: {
    flex: 1,
    paddingHorizontal: 20,
  },
  searchResultSection: {
    marginTop: 20,
  },
  searchResultSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFD700',
    marginBottom: 12,
  },
  searchResultItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    marginBottom: 8,
  },
  searchResultItemTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  searchResultItemSubtitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  noResultsContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingVertical: 60,
  },
  noResultsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginTop: 16,
    marginBottom: 8,
  },
  noResultsText: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
  },
  
  // 설정 모달 스타일
  settingsModalContainer: {
    flex: 1,
    backgroundColor: '#0D0D0D',
    marginTop: 100,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  settingsModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  settingsModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  settingsModalClose: {
    fontSize: 24,
    color: '#6B7280',
    fontWeight: 'bold',
  },
  settingsContent: {
    flex: 1,
    paddingHorizontal: 20,
  },
  settingsSection: {
    marginTop: 24,
  },
  settingsSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFD700',
    marginBottom: 12,
  },
  settingsItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  settingsItemLabel: {
    fontSize: 16,
    color: '#FFFFFF',
  },
  settingsItemValue: {
    fontSize: 16,
    color: '#6B7280',
  },
  settingsActionButton: {
    backgroundColor: '#1A1A1A',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginBottom: 8,
  },
  settingsActionButtonText: {
    fontSize: 16,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  
  // 알람 모달 스타일
  alarmModalContainer: {
    backgroundColor: '#0D0D0D',
    marginHorizontal: 20,
    marginTop: 150,
    borderRadius: 20,
    maxHeight: '70%',
  },
  alarmModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1A',
  },
  alarmModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  alarmModalClose: {
    fontSize: 24,
    color: '#6B7280',
    fontWeight: 'bold',
  },
  alarmModalContent: {
    padding: 20,
  },
  alarmInputGroup: {
    marginBottom: 20,
  },
  alarmLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  alarmInput: {
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  alarmPreview: {
    backgroundColor: '#1A1A1A',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  alarmPreviewText: {
    fontSize: 16,
    color: '#FFFFFF',
    marginTop: 8,
    textAlign: 'center',
  },
  alarmPreviewMessage: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
    textAlign: 'center',
  },
  alarmModalActions: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#1A1A1A',
    gap: 12,
  },
  alarmModalCancel: {
    flex: 1,
    backgroundColor: '#1A1A1A',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  alarmModalCancelText: {
    fontSize: 16,
    color: '#6B7280',
    fontWeight: '600',
  },
  alarmModalSave: {
    flex: 1,
    backgroundColor: '#FFD700',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  alarmModalSaveText: {
    fontSize: 16,
    color: '#0D0D0D',
    fontWeight: '600',
  },
  
  // 프로젝트 선택 모달 스타일
  projectSelectorModalContainer: {
    backgroundColor: '#1A1A1A',
    margin: 20,
    borderRadius: 12,
    maxHeight: '80%',
    borderWidth: 1,
    borderColor: '#333333'
  },
  projectSelectorModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333333'
  },
  projectSelectorModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF'
  },
  projectSelectorModalClose: {
    fontSize: 20,
    color: '#6B7280',
    fontWeight: 'bold'
  },
  projectSelectorModalContent: {
    padding: 20
  },
  projectOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginBottom: 8
  },
  projectOptionActive: {
    backgroundColor: '#FFD70020',
    borderWidth: 1,
    borderColor: '#FFD700'
  },
  projectOptionText: {
    fontSize: 16,
    color: '#FFFFFF',
    marginLeft: 12
  },
  projectOptionTextActive: {
    color: '#FFD700',
    fontWeight: '600'
  },
  
  // Project Management Styles
  addProjectContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16
  },
  addProjectInput: {
    flex: 1,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#333333'
  },
  addProjectButton: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center'
  },
  addProjectButtonDisabled: {
    backgroundColor: '#333333',
    opacity: 0.5
  },
  addProjectButtonText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: '600'
  },
  projectItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    marginBottom: 8
  },
  projectInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1
  },
  projectColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 12
  },
  projectName: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '500',
    flex: 1
  },
  projectNameInput: {
    fontSize: 16,
    color: '#FFFFFF',
    backgroundColor: '#333333',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    flex: 1,
    marginRight: 8
  },
  projectCount: {
    fontSize: 14,
    color: '#6B7280',
    marginLeft: 8
  },
  projectActions: {
    flexDirection: 'row',
    gap: 8
  },
  projectActionButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#333333'
  },
  projectActionText: {
    fontSize: 14,
    color: '#FFFFFF'
  },
  deleteButton: {
    backgroundColor: '#EF4444'
  },
  deleteButtonText: {
    color: '#FFFFFF'
  },
  
  // Default Project Selection Styles
  settingsItemValueContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  settingsItemArrow: {
    fontSize: 18,
    color: '#6B7280'
  },
  defaultProjectItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
    marginBottom: 8
  },
  defaultProjectItemActive: {
    backgroundColor: '#FFD70020',
    borderWidth: 1,
    borderColor: '#FFD700'
  },
  defaultProjectInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1
  },
  defaultProjectName: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '500',
    marginLeft: 12
  },
  defaultProjectNameActive: {
    color: '#FFD700',
    fontWeight: '600'
  },
  defaultProjectCheck: {
    fontSize: 18,
    color: '#FFD700',
    fontWeight: 'bold'
  },
  
  // Category Name Display Styles
  categoryNameText: {
    color: '#9CA3AF',
    fontSize: 14,
    textAlign: 'right',
    marginTop: 8
  },
  categoryInputField: {
    backgroundColor: '#FFFFFF',
    color: '#000000',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 4,
    marginTop: 8,
    textAlign: 'left'
  },
  
  // Minimized Project List Styles
  minimizedProjectList: {
    paddingTop: 20,
    alignItems: 'center'
  },
  minimizedProjectItem: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    marginBottom: 2,
    borderRadius: 4,
    height: 18, // 고정 높이로 설정하여 사이드바 비율 무시
    justifyContent: 'center',
    alignItems: 'center'
  },
  minimizedProjectItemActive: {
    backgroundColor: '#1A1A1A'
  }
});


