import AsyncStorage from '@react-native-async-storage/async-storage';
import { v4 as uuidv4 } from 'uuid';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface KakaoRoom {
  id: string;
  title: string;
  members: string[]; // userIds
  lastMessage?: string;
  lastMessageAt?: number;
  unreadCount: number;
  avatarUrl?: string;
  expiresAt?: number; // TTL 방 만료 시각 (ms), 일반 방은 undefined
}

export interface KakaoMessage {
  id: string;
  roomId: string;
  senderId: string;
  content: string;
  createdAt: number;
  readBy: string[];
  type?: 'text' | 'image' | 'file' | 'system';
  imageUrl?: string;
  replyToId?: string;
  // 누가 어떤 이모지를 선택했는지: userId -> emoji
  reactionsByUser?: Record<string, string>;
  // 집계된 카운트(빠른 렌더용)
  reactionsCount?: Record<string, number>; // emoji -> count
}

interface KakaoRoomsState {
  rooms: KakaoRoom[];
  messages: Record<string, KakaoMessage[]>; // roomId -> messages
  currentRoomId?: string;
}

interface KakaoRoomsActions {
  createRoom: (title: string, members: string[]) => KakaoRoom;
  enterRoom: (roomId: string) => void;
  sendMessage: (roomId: string, senderId: string, content: string, type?: KakaoMessage['type'], imageUrl?: string, replyToId?: string) => KakaoMessage;
  markRead: (roomId: string, userId: string) => void;
  setRoomTTL: (roomId: string, expiresAt: number) => void;
  getRoomById: (roomId: string) => KakaoRoom | undefined;
  getMessages: (roomId: string) => KakaoMessage[];
  toggleReaction: (roomId: string, messageId: string, emoji: string, userId: string) => void;
  deleteMessage: (roomId: string, messageId: string) => void;
  updateMessage: (roomId: string, messageId: string, updates: Partial<KakaoMessage>) => void;
}

export const useKakaoRoomsStore = create<KakaoRoomsState & KakaoRoomsActions>()(
  persist(
    (set, get) => ({
      rooms: [],
      messages: {},

      createRoom: (title, members) => {
        const room: KakaoRoom = {
          id: uuidv4(),
          title,
          members,
          unreadCount: 0,
          lastMessage: undefined,
          lastMessageAt: undefined,
        };
        set((s) => ({ rooms: [room, ...s.rooms] }));
        return room;
      },

      enterRoom: (roomId) => set({ currentRoomId: roomId }),

      sendMessage: (roomId, senderId, content, type = 'text', imageUrl, replyToId) => {
        const msg: KakaoMessage = {
          id: uuidv4(),
          roomId,
          senderId,
          content,
          createdAt: Date.now(),
          readBy: [senderId],
          type,
          imageUrl,
          replyToId,
          reactionsByUser: {},
          reactionsCount: {},
        };
        set((s) => {
          const list = s.messages[roomId] || [];
          const updatedRooms = s.rooms.map(r => r.id === roomId ? {
            ...r,
            lastMessage: content,
            lastMessageAt: msg.createdAt,
          } : r);
          return {
            rooms: updatedRooms,
            messages: { ...s.messages, [roomId]: [...list, msg] },
          };
        });
        return msg;
      },

      markRead: (roomId, userId) => set((s) => {
        const list = (s.messages[roomId] || []).map(m => m.readBy.includes(userId) ? m : { ...m, readBy: [...m.readBy, userId] });
        return { messages: { ...s.messages, [roomId]: list } };
      }),

      setRoomTTL: (roomId, expiresAt) => set((s) => ({
        rooms: s.rooms.map(r => r.id === roomId ? { ...r, expiresAt } : r),
      })),

      getRoomById: (roomId) => {
        const { rooms } = get();
        return rooms.find(r => r.id === roomId);
      },

      getMessages: (roomId) => {
        const { messages } = get();
        return messages[roomId] || [];
      },

      toggleReaction: (roomId, messageId, emoji, userId) => set((s) => {
        const list = (s.messages[roomId] || []).map(m => {
          if (m.id !== messageId) return m;
          const byUser = { ...(m.reactionsByUser || {}) } as Record<string,string>;
          const counts = { ...(m.reactionsCount || {}) } as Record<string,number>;
          const prev = byUser[userId];
          if (prev === emoji) {
            // 동일 이모지 다시 누르면 제거
            delete byUser[userId];
            counts[emoji] = Math.max((counts[emoji] || 1) - 1, 0);
          } else {
            // 기존 반응 제거 후 새 반응 설정
            if (prev) counts[prev] = Math.max((counts[prev] || 1) - 1, 0);
            byUser[userId] = emoji;
            counts[emoji] = (counts[emoji] || 0) + 1;
          }
          return { ...m, reactionsByUser: byUser, reactionsCount: counts };
        });
        return { messages: { ...s.messages, [roomId]: list } };
      }),

      deleteMessage: (roomId, messageId) => set((s) => {
        const list = (s.messages[roomId] || []).filter(m => m.id !== messageId);
        return { messages: { ...s.messages, [roomId]: list } };
      }),

      updateMessage: (roomId, messageId, updates) => set((s) => {
        const list = (s.messages[roomId] || []).map(m => m.id === messageId ? { ...m, ...updates } : m);
        return { messages: { ...s.messages, [roomId]: list } };
      }),
    }),
    {
      name: 'yoo-kakao-rooms-store',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);


