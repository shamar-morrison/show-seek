import PremiumScreen from '@/src/screens/PremiumScreen';
import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';

export default function PremiumRoute() {
  const { source } = useLocalSearchParams<{ source?: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: false, presentation: 'modal' }} />
      <PremiumScreen isComeback={source === 'comeback'} />
    </>
  );
}
