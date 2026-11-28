import { useShareCardPreferences } from '@/src/hooks/useShareCardPreferences';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';

const load = async (stored: unknown) => {
  await AsyncStorage.setItem('shareCardPreferences', JSON.stringify(stored));
  const { result } = renderHook(() => useShareCardPreferences());
  await waitFor(() => expect(result.current.isLoaded).toBe(true));
  return result.current;
};

describe('useShareCardPreferences', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('gives list cards Grid with numbers by default, apart from other cards', async () => {
    const preferences = await load({ style: 'cinematic' });

    expect(preferences.style).toBe('cinematic');
    expect(preferences.listStyle).toBe('grid');
    expect(preferences.showRankNumbers).toBe(true);
  });

  it('keeps a saved list style and numbers choice', async () => {
    const preferences = await load({ listStyle: 'classic', showRankNumbers: false });

    expect(preferences.listStyle).toBe('classic');
    expect(preferences.showRankNumbers).toBe(false);
  });

  it('never lets cards other than lists use Grid', async () => {
    const preferences = await load({ style: 'grid', listStyle: 'nonsense' });

    expect(preferences.style).toBe('classic');
    expect(preferences.listStyle).toBe('grid');
  });
});
