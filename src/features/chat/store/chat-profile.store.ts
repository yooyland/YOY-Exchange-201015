import { firebaseAuth } from '@/lib/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// ===== 채팅 프로필 타입 =====
export interface ChatProfile {
  id: string;
  userId: string; // App 사용자 ID와 연결
  displayName: string; // 채팅 대화명
  avatar?: string;
  status: 'online' | 'idle' | 'dnd' | 'offline';
  customStatus?: string;
  bio?: string;
  createdAt: number;
  lastActive: number;
}

// ===== 채팅 프로필 스토어 상태 =====
interface ChatProfileState {
  currentProfile: ChatProfile | null;
  profiles: Record<string, ChatProfile>; // userId -> ChatProfile
  isInitialized: boolean;
}

// ===== 액션 인터페이스 =====
interface ChatProfileActions {
  // 프로필 관리
  setCurrentProfile: (profile: ChatProfile) => void;
  updateProfile: (updates: Partial<ChatProfile>) => void;
  clearProfile: () => void;
  
  // 프로필 CRUD
  createProfile: (profile: Omit<ChatProfile, 'id' | 'createdAt'>) => Promise<ChatProfile>;
  updateProfileById: (userId: string, updates: Partial<ChatProfile>) => void;
  deleteProfile: (userId: string) => void;
  getProfile: (userId: string) => ChatProfile | null;
  
  // 상태 관리
  setStatus: (status: ChatProfile['status']) => void;
  setCustomStatus: (status: string) => void;
  setLastActive: (timestamp: number) => void;
  setAvatar: (uri: string) => void;
  
  // 초기화
  initialize: () => Promise<void>;
  reset: () => void;
}

// ===== 스토어 구현 =====
export const useChatProfileStore = create<ChatProfileState & ChatProfileActions>()(
  persist(
    (set, get) => ({
      // 초기 상태
      currentProfile: null,
      profiles: {},
      isInitialized: false,

      // 프로필 관리
      setCurrentProfile: (profile) => set({ currentProfile: profile }),

      updateProfile: (updates) => set((state) => ({
        currentProfile: state.currentProfile ? { ...state.currentProfile, ...updates } : null,
        profiles: state.currentProfile ? {
          ...state.profiles,
          [state.currentProfile.userId]: {
            ...state.profiles[state.currentProfile.userId],
            ...updates
          }
        } : state.profiles,
      })),

      clearProfile: () => set({ currentProfile: null }),

      // 프로필 CRUD
      createProfile: async (profileData) => {
        const profile: ChatProfile = {
          ...profileData,
          id: `chat_profile_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          createdAt: Date.now(),
        };
        
        set((state) => ({
          profiles: { ...state.profiles, [profileData.userId]: profile },
          currentProfile: profile,
        }));
        
        return profile;
      },

      updateProfileById: (userId, updates) => set((state) => ({
        profiles: {
          ...state.profiles,
          [userId]: state.profiles[userId] ? { ...state.profiles[userId], ...updates } : undefined
        }
      })),

      deleteProfile: (userId) => set((state) => {
        const newProfiles = { ...state.profiles };
        delete newProfiles[userId];
        return {
          profiles: newProfiles,
          currentProfile: state.currentProfile?.userId === userId ? null : state.currentProfile,
        };
      }),

      getProfile: (userId) => get().profiles[userId] || null,

      // 상태 관리
      setStatus: (status) => get().updateProfile({ status }),
      
      setCustomStatus: (customStatus) => get().updateProfile({ customStatus }),
      
      setLastActive: (timestamp) => get().updateProfile({ lastActive: timestamp }),

      setAvatar: (uri) => get().updateProfile({ avatar: uri }),

      // 초기화
      initialize: async () => {
        try {
          const uid = firebaseAuth.currentUser?.uid || 'anonymous-user';
          const state = get();
          // 이미 현재 프로필이 있으면 그대로 사용
          if (state.currentProfile) {
            set({ isInitialized: true });
            return;
          }
          // 해당 uid의 프로필이 있으면 로드
          const existing = state.profiles[uid];
          if (existing) {
            set({ currentProfile: existing, isInitialized: true });
            return;
          }
          // 없으면 생성
          const created = await get().createProfile({
            userId: uid,
            displayName: firebaseAuth.currentUser?.displayName || '사용자',
            status: 'online',
            bio: '채팅 프로필을 설정해보세요!',
          });
          set({ currentProfile: created, isInitialized: true });
        } catch (error) {
          console.error('Chat profile initialization failed:', error);
        }
      },

      reset: () => set({
        currentProfile: null,
        profiles: {},
        isInitialized: false,
      }),
    }),
    {
      name: 'yoo-chat-profile-store',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        currentProfile: state.currentProfile,
        profiles: state.profiles,
      }),
    }
  )
);
