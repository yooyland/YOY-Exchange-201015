import { Stack } from 'expo-router';
import React from 'react';
import ChatMain from '../chat/main';

export default function ChatTab() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatMain />
    </>
  );
}



