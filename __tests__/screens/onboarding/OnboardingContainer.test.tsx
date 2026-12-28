import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Alert } from 'react-native';

const mockReplace = jest.fn();
const mockCompleteOnboarding = jest.fn();
const mockSetRegion = jest.fn();
const mockSetAccentColor = jest.fn();
const mockSetLanguage = jest.fn();
const mockTrackStepView = jest.fn();
const mockTrackComplete = jest.fn();
const mockTrackAccount = jest.fn();
const mockCancelReminder = jest.fn();
const mockChooseImport = jest.fn();
const mockDiscardImport = jest.fn();
const mockFinishQuestions = jest.fn();
const signedOut = { user: null, onboardingImport: null };
let mockAuthState: Record<string, unknown> = signedOut;
let mockDeviceRegion: string | null = 'GB';

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    default: {
      View: ({ children, ...props }: any) => React.createElement(View, props, children),
    },
    FadeIn: {
      duration: () => ({}),
    },
    FadeOut: {
      duration: () => ({}),
    },
    useAnimatedStyle: (factory: () => Record<string, unknown>) => factory(),
    useSharedValue: (initialValue: unknown) => ({ value: initialValue }),
    withTiming: (value: unknown) => value,
    withRepeat: (anim: unknown) => anim,
    withSequence: (...anims: unknown[]) => anims[0],
    cancelAnimation: jest.fn(),
    Easing: {
      inOut: (fn: any) => fn,
      ease: (t: any) => t,
    },
  };
});

jest.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
jest.mock('@/src/hooks/useOnboardingReengagement', () => ({
  useOnboardingReengagement: jest.fn(),
}));
jest.mock('@/src/utils/onboardingReminder', () => ({
  cancelOnboardingReminder: () => mockCancelReminder(),
}));
jest.mock('@/src/utils/newAccountDeviceDefaults', () => ({
  readDeviceLocale: () => null,
  resolveDeviceRegion: () => mockDeviceRegion,
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('@/src/context/auth', () => ({
  useAuth: () => ({
    completeOnboarding: mockCompleteOnboarding,
    chooseOnboardingImport: mockChooseImport,
    discardOnboardingImport: mockDiscardImport,
    finishOnboardingQuestions: mockFinishQuestions,
    ...mockAuthState,
  }),
}));
jest.mock('@/src/context/RegionProvider', () => ({
  isSupportedRegionCode: () => true,
  useRegion: () => ({ setRegion: mockSetRegion }),
}));
jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ setAccentColor: mockSetAccentColor }),
}));
jest.mock('@/src/context/LanguageProvider', () => ({
  useLanguage: () => ({ language: 'en-US', setLanguage: mockSetLanguage }),
}));
jest.mock('@/src/services/analytics', () => ({
  trackOnboardingStepView: (...args: unknown[]) => mockTrackStepView(...args),
  trackOnboardingComplete: (...args: unknown[]) => mockTrackComplete(...args),
  trackOnboardingAccount: (...args: unknown[]) => mockTrackAccount(...args),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/src/screens/onboarding/WelcomeIntroScreen', () => ({
  __esModule: true,
  default: ({
    onComplete,
    onExistingAccount,
  }: {
    onComplete: () => void;
    onExistingAccount: () => void;
  }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return [
      React.createElement(Text, { key: 'begin', onPress: onComplete }, 'Begin onboarding'),
      React.createElement(Text, { key: 'existing', onPress: onExistingAccount }, 'Have account'),
    ];
  },
}));

jest.mock('@/src/screens/onboarding/ImportSourceStep', () => ({
  __esModule: true,
  default: ({
    onSelect,
    onStartFresh,
  }: {
    onSelect: (source: string) => void;
    onStartFresh: () => void;
  }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return [
      React.createElement(Text, { key: 'import', onPress: () => onSelect('showly') }, 'Showly'),
      React.createElement(Text, { key: 'fresh', onPress: onStartFresh }, 'Start fresh'),
    ];
  },
}));

jest.mock('@/src/screens/onboarding/RegionStep', () => ({
  __esModule: true,
  default: ({ onSelect }: { onSelect: (code: string) => void }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, { onPress: () => onSelect('CA') }, 'Region step');
  },
}));

jest.mock('@/src/screens/onboarding/DisplayNameStep', () => ({
  __esModule: true,
  default: ({
    displayName,
    onChangeDisplayName,
  }: {
    displayName: string;
    onChangeDisplayName: (name: string) => void;
  }) => {
    const React = require('react');
    const { TextInput } = require('react-native');

    return React.createElement(TextInput, {
      testID: 'display-name-input',
      value: displayName,
      onChangeText: onChangeDisplayName,
    });
  },
}));

jest.mock('@/src/screens/onboarding/StreamingProvidersStep', () => ({
  __esModule: true,
  default: ({ onSelect }: { onSelect: (ids: number[]) => void }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, { onPress: () => onSelect([8, 337]) }, 'Streaming step');
  },
}));

jest.mock('@/src/screens/onboarding/FavoriteListsStep', () => ({
  __esModule: true,
  default: () => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, null, 'Lists step');
  },
}));

jest.mock('@/src/screens/onboarding/GenresStep', () => ({
  __esModule: true,
  default: ({ mediaType }: { mediaType?: 'movie' | 'tv' }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, null, mediaType === 'tv' ? 'TV Genres step' : 'Genres step');
  },
}));

jest.mock('@/src/screens/onboarding/LanguagesStep', () => ({
  __esModule: true,
  default: ({
    selectedLanguage,
    onSelect,
  }: {
    selectedLanguage: string;
    onSelect: (languageCode: string) => Promise<void>;
  }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(
      Text,
      {
        testID: 'languages-step',
        onPress: () => {
          void onSelect('es-ES');
        },
      },
      `Languages step: ${selectedLanguage}`
    );
  },
}));

jest.mock('@/src/screens/onboarding/TVShowsStep', () => ({
  __esModule: true,
  default: () => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, null, 'TV step');
  },
}));

jest.mock('@/src/screens/onboarding/MoviesStep', () => ({
  __esModule: true,
  default: ({ providerIds }: { providerIds: number[] }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, null, 'Movies step', ` on [${providerIds.join()}]`);
  },
}));

jest.mock('@/src/screens/onboarding/ActorsStep', () => ({
  __esModule: true,
  default: () => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, null, 'Actors step');
  },
}));

jest.mock('@/src/screens/onboarding/AccentColorStep', () => ({
  __esModule: true,
  default: () => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(Text, null, 'Accent step');
  },
}));

jest.mock('@/src/screens/onboarding/NotificationPermissionStep', () => ({
  __esModule: true,
  default: ({ onPermissionGranted }: { onPermissionGranted?: () => void }) => {
    const React = require('react');
    const { Text } = require('react-native');

    return React.createElement(
      Text,
      {
        testID: 'notifications-step',
        onPress: onPermissionGranted,
      },
      'Notifications step'
    );
  },
}));

import OnboardingContainer from '@/src/screens/onboarding/OnboardingContainer';
import { EMPTY_ONBOARDING_SELECTIONS } from '@/src/types/onboarding';
import {
  ONBOARDING_DRAFT_KEY,
  readOnboardingDraft,
  type OnboardingDraft,
} from '@/src/utils/onboardingDraft';

const storage = new Map<string, string>();

const seedDraft = (draft: Partial<OnboardingDraft>) =>
  storage.set(
    ONBOARDING_DRAFT_KEY,
    JSON.stringify({
      status: 'in-progress',
      stepId: 'region',
      selections: EMPTY_ONBOARDING_SELECTIONS,
      selectedViaOther: false,
      hasAnsweredNotifications: false,
      hasPicks: false,
      ...draft,
    })
  );

const renderReady = async () => {
  const screen = render(<OnboardingContainer />);
  // Nothing shows until the saved answers have been read.
  await waitFor(() => expect(screen.toJSON()).not.toMatchObject({ children: null }));
  return screen;
};

/** Past the welcome screen and the list of apps, to the first question. */
const startQuestions = async (screen: ReturnType<typeof render>) => {
  fireEvent.press(screen.getByText('Begin onboarding'));
  await act(async () => fireEvent.press(screen.getByText('Start fresh')));
};

/** From the first question to the end, skipping everything that can be skipped. */
const skipToEnd = (screen: ReturnType<typeof render>) => {
  for (let step = 0; step < 12; step += 1) {
    const notifications = screen.queryByTestId('notifications-step');
    fireEvent.press(notifications ?? screen.getByText('Skip'));
  }
};

describe('OnboardingContainer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storage.clear();
    mockDeviceRegion = 'GB';
    mockAuthState = signedOut;
    mockChooseImport.mockResolvedValue(undefined);
    mockDiscardImport.mockResolvedValue(undefined);
    mockFinishQuestions.mockResolvedValue(undefined);
    mockSetRegion.mockResolvedValue(undefined);
    mockSetLanguage.mockResolvedValue(undefined);
    mockCompleteOnboarding.mockResolvedValue(undefined);
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key) => storage.get(key) ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key, value) => {
      storage.set(key, value);
    });
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key) => {
      storage.delete(key);
    });
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('asks the 12 questions in order, with the notifications one not skippable', async () => {
    const screen = await renderReady();
    await startQuestions(screen);

    expect(screen.getByText('1/12')).toBeTruthy();
    const seen: string[] = [];
    const next = (label: string | RegExp) => {
      expect(screen.getByText(label)).toBeTruthy();
      seen.push(String(label));
      fireEvent.press(screen.getByText('Skip'));
    };
    next('Region step');
    expect(screen.getByTestId('display-name-input')).toBeTruthy();
    fireEvent.press(screen.getByText('Continue'));
    next('Streaming step');
    next('Lists step');
    next(/Languages step/);
    next('Genres step');
    next(/Movies step/);

    // Neither Skip nor Continue passes the notifications question until it is answered.
    next('Notifications step');
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByTestId('notifications-step'));

    next('TV Genres step');
    next('TV step');
    next('Actors step');
    expect(screen.getByText('Accent step')).toBeTruthy();
    expect(screen.getByText('12/12')).toBeTruthy();
    expect(seen).toHaveLength(10);
  });

  it('keeps the answers on the phone and sends the user to sign in at the end', async () => {
    const screen = await renderReady();
    await startQuestions(screen);
    fireEvent.press(screen.getByText('Region step'));
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.changeText(screen.getByTestId('display-name-input'), 'Jordan');
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByText('Streaming step'));
    fireEvent.press(screen.getByText('Continue'));
    for (let step = 3; step < 12; step += 1) {
      fireEvent.press(screen.queryByTestId('notifications-step') ?? screen.getByText('Skip'));
    }

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in'));
    expect(await readOnboardingDraft()).toEqual(
      expect.objectContaining({
        status: 'completed',
        hasPicks: true,
        selections: expect.objectContaining({
          region: 'CA',
          displayName: 'Jordan',
          streamingProviderIds: [8, 337],
          language: 'en-US',
        }),
      })
    );
    expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
    expect(mockTrackComplete).toHaveBeenCalledTimes(1);
    expect(mockCancelReminder).toHaveBeenCalled();
  });

  it('starts from the phone region and has nothing personal when everything is skipped', async () => {
    const screen = await renderReady();
    expect(mockSetRegion).toHaveBeenCalledWith('GB');
    await startQuestions(screen);
    skipToEnd(screen);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in'));
    const draft = await readOnboardingDraft();
    expect(draft?.hasPicks).toBe(false);
    expect(draft?.selections).toEqual({ ...EMPTY_ONBOARDING_SELECTIONS, region: 'GB' });
  });

  it('reopens at the question and with the answers the app was closed on', async () => {
    seedDraft({
      stepId: 'display-name',
      selections: { ...EMPTY_ONBOARDING_SELECTIONS, region: 'CA', displayName: 'Preloaded Name' },
    });
    const screen = await renderReady();

    await waitFor(() =>
      expect(screen.getByTestId('display-name-input').props.value).toBe('Preloaded Name')
    );
    expect(screen.queryByText('Begin onboarding')).toBeNull();
    // The region the user picked is not replaced by the phone's.
    expect(mockSetRegion).not.toHaveBeenCalled();
  });

  it('saves each answer as it is given, and nothing before the first question', async () => {
    const screen = await renderReady();
    await act(async () => {});
    expect(storage.has(ONBOARDING_DRAFT_KEY)).toBe(false);

    await startQuestions(screen);
    fireEvent.press(screen.getByText('Region step'));

    await waitFor(async () => {
      expect(await readOnboardingDraft()).toEqual(
        expect.objectContaining({
          status: 'in-progress',
          stepId: 'region',
          selections: expect.objectContaining({ region: 'CA' }),
        })
      );
    });
  });

  it('remembers that the notifications question was answered', async () => {
    seedDraft({ stepId: 'notifications', hasAnsweredNotifications: true });
    const screen = await renderReady();
    await waitFor(() => expect(screen.getByText('Notifications step')).toBeTruthy());

    fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('TV Genres step')).toBeTruthy();
  });

  it('gives the streaming picks to the movies step, and drops them when the region changes', async () => {
    const screen = await renderReady();
    await startQuestions(screen);
    fireEvent.press(screen.getByText('Skip'));
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByText('Streaming step'));
    for (let step = 2; step < 6; step += 1) fireEvent.press(screen.getByText('Skip'));
    expect(screen.getByText('Movies step on [8,337]')).toBeTruthy();

    for (let step = 6; step > 0; step -= 1) fireEvent.press(screen.getByText('Back'));
    fireEvent.press(screen.getByText('Region step'));
    for (let step = 0; step < 6; step += 1) fireEvent.press(screen.getByText('Skip'));
    expect(screen.getByText('Movies step on []')).toBeTruthy();
  });

  it('applies the picked language right away', async () => {
    seedDraft({ stepId: 'languages' });
    const screen = await renderReady();
    fireEvent.press(await screen.findByTestId('languages-step'));

    await waitFor(() => {
      expect(mockSetLanguage).toHaveBeenCalledWith('es-ES', { syncToFirebase: false });
      expect(screen.getByTestId('languages-step')).toHaveTextContent('Languages step: es-ES');
    });
  });

  it('takes someone with an account straight to sign-in without any answers', async () => {
    const screen = await renderReady();
    fireEvent.press(screen.getByText('Have account'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in'));
    expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
    expect(await readOnboardingDraft()).toBeNull();
    expect(mockTrackAccount).toHaveBeenCalledWith({ action: 'existing_account' });
    expect(mockTrackComplete).not.toHaveBeenCalled();
  });

  it('takes someone who picks an app to import from to sign-in, without the questions', async () => {
    const screen = await renderReady();
    fireEvent.press(screen.getByText('Begin onboarding'));
    fireEvent.press(screen.getByText('Showly'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in'));
    expect(mockChooseImport).toHaveBeenCalledWith('showly');
    expect(await readOnboardingDraft()).toBeNull();
    // Not signed in yet, so a closed app still starts here.
    expect(mockCompleteOnboarding).not.toHaveBeenCalled();
  });

  it('gives the answers to the signed-in account when its import brought nothing', async () => {
    mockAuthState = { user: { uid: 'user-1' }, onboardingImport: { stage: 'questions' } };
    const screen = await renderReady();
    expect(screen.queryByText('Begin onboarding')).toBeNull();
    await screen.findByText('Region step');
    skipToEnd(screen);

    await waitFor(() => expect(mockFinishQuestions).toHaveBeenCalledTimes(1));
    expect(await readOnboardingDraft()).toEqual(expect.objectContaining({ status: 'completed' }));
    expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('stays put and can be retried when finishing fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockCompleteOnboarding.mockRejectedValueOnce(new Error('storage full'));
    seedDraft({ stepId: 'accent-color' });
    const screen = await renderReady();
    fireEvent.press(await screen.findByText('Skip'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('Skip'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in'));
  });

  it('tracks the first question once the welcome screen is left, then each next one', async () => {
    const screen = await renderReady();
    expect(mockTrackStepView).not.toHaveBeenCalled();
    await startQuestions(screen);
    expect(mockTrackStepView).toHaveBeenLastCalledWith({ stepIndex: 0, stepId: 'region' });
    fireEvent.press(screen.getByText('Skip'));
    expect(mockTrackStepView).toHaveBeenLastCalledWith({ stepIndex: 1, stepId: 'display-name' });
  });
});
