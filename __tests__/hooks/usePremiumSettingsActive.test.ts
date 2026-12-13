import { renderHook } from '@testing-library/react-native';

let mockPremium = { isPremium: false, isLoading: false };
jest.mock('@/src/context/PremiumContext', () => ({ usePremium: () => mockPremium }));

import { usePremiumSettingsActive } from '@/src/hooks/usePremiumSettingsActive';

describe('usePremiumSettingsActive', () => {
  it('applies saved Premium settings while the user has Premium (paid or trial)', () => {
    mockPremium = { isPremium: true, isLoading: false };
    expect(renderHook(() => usePremiumSettingsActive()).result.current).toBe(true);
  });

  it('keeps them applied while Premium status is loading, so nothing flashes at launch', () => {
    mockPremium = { isPremium: false, isLoading: true };
    expect(renderHook(() => usePremiumSettingsActive()).result.current).toBe(true);
  });

  it('stops applying them once Premium has ended', () => {
    mockPremium = { isPremium: false, isLoading: false };
    expect(renderHook(() => usePremiumSettingsActive()).result.current).toBe(false);
  });
});
