/* eslint-disable */
import '@testing-library/jest-native/extend-expect';

// Mock react-i18next
jest.mock('react-i18next', () => {
  const enUS = require('./src/i18n/locales/en-US.json');

  // Helper to get nested translation value
  const getNestedValue = (obj, path, params) => {
    const pluralizedPath =
      typeof params?.count === 'number' ? `${path}_${params.count === 1 ? 'one' : 'other'}` : null;
    const value =
      (pluralizedPath
        ? pluralizedPath.split('.').reduce((current, key) => current?.[key], obj)
        : undefined) ?? path.split('.').reduce((current, key) => current?.[key], obj);
    if (typeof value !== 'string') return path; // Return key if not found

    // Handle interpolation like {{count}}, {{number}}, etc.
    if (params) {
      return value.replace(/\{\{(\w+)\}\}/g, (_, k) => params[k] ?? '');
    }
    return value;
  };

  return {
    useTranslation: () => ({
      t: (key, params) => getNestedValue(enUS, key, params),
      i18n: {
        language: 'en-US',
        changeLanguage: jest.fn(),
      },
    }),
    Trans: ({ children }) => children,
    initReactI18next: {
      type: '3rdParty',
      init: jest.fn(),
    },
  };
});

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Mock react-native-reanimated
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View, Text, Image, ScrollView } = require('react-native');

  const createAnimatedComponent = (comp) => comp;

  return {
    __esModule: true,
    default: {
      View: React.forwardRef((props, ref) => React.createElement(View, { ...props, ref })),
      Text: React.forwardRef((props, ref) => React.createElement(Text, { ...props, ref })),
      Image: React.forwardRef((props, ref) => React.createElement(Image, { ...props, ref })),
      ScrollView: React.forwardRef((props, ref) =>
        React.createElement(ScrollView, { ...props, ref })
      ),
      createAnimatedComponent,
      call: () => {},
    },
    useSharedValue: (init) => {
      const ref = React.useRef(null);
      if (!ref.current) {
        ref.current = { value: init };
      }
      return ref.current;
    },
    useAnimatedStyle: (fn) => (typeof fn === 'function' ? fn() : {}),
    useDerivedValue: (fn) => ({ value: typeof fn === 'function' ? fn() : fn }),
    useAnimatedProps: (fn) => (typeof fn === 'function' ? fn() : {}),
    useAnimatedScrollHandler: () => () => {},
    withTiming: (toValue) => toValue,
    withSpring: (toValue) => toValue,
    withRepeat: (anim) => anim,
    withSequence: (...anims) => anims[0],
    withDelay: (_delay, anim) => anim,
    cancelAnimation: jest.fn(),
    runOnJS: (fn) => fn,
    runOnUI: (fn) => fn,
    Easing: {
      linear: (t) => t,
      ease: (t) => t,
      quad: (t) => t,
      cubic: (t) => t,
      poly: () => (t) => t,
      sin: (t) => t,
      circle: (t) => t,
      exp: (t) => t,
      elastic: () => (t) => t,
      back: () => (t) => t,
      bounce: (t) => t,
      bezier: () => (t) => t,
      in: (fn) => fn,
      out: (fn) => fn,
      inOut: (fn) => fn,
    },
    FadeIn: { duration: () => ({ delay: () => ({}) }) },
    FadeInDown: { duration: () => ({ delay: () => ({}) }) },
    FadeInUp: { duration: () => ({ delay: () => ({}) }) },
    FadeOut: { duration: () => ({ delay: () => ({}) }) },
    FadeOutDown: { duration: () => ({ delay: () => ({}) }) },
    FadeOutUp: { duration: () => ({ delay: () => ({}) }) },
    SlideInRight: { duration: () => ({ delay: () => ({}) }) },
    SlideOutLeft: { duration: () => ({ delay: () => ({}) }) },
    Layout: { duration: () => ({}) },
  };
});

// Mock expo-linear-gradient
jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  return {
    LinearGradient: ({ children, ...props }) =>
      React.createElement('LinearGradient', props, children),
  };
});

// Mock expo-updates
// The `expo` package's setup code can't run under Jest. Only native-module lookups are used from
// it (src/utils/phoneCalendar.ts); no optional module is present unless a test says so.
jest.mock('expo', () => ({
  requireOptionalNativeModule: jest.fn(() => null),
}));

jest.mock('expo-updates', () => ({
  reloadAsync: jest.fn(() => Promise.resolve()),
}));

// Mock expo-sharing
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  shareAsync: jest.fn(() => Promise.resolve()),
}));

// Mock expo-router
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
  useLocalSearchParams: () => ({}),
  useSegments: () => [],
  usePathname: () => '/',
  useFocusEffect: (callback) => {
    const React = require('react');
    React.useEffect(callback, [callback]);
  },
  Link: 'Link',
  Stack: {
    Screen: 'Screen',
  },
}));

// Toggle this flag in tests to simulate a video load failure
global.__EXPO_VIDEO_FORCE_ERROR = false;

// Mock expo-video
jest.mock('expo-video', () => {
  const React = require('react');

  const createMockPlayer = (source) => ({
    source,
    loop: false,
    muted: false,
    play: jest.fn(),
    pause: jest.fn(),
    addListener: jest.fn((eventName, callback) => {
      if (eventName === 'statusChange' && global.__EXPO_VIDEO_FORCE_ERROR) {
        callback({ status: 'error', error: { message: 'Mock video error' } });
      }
      return { remove: jest.fn() };
    }),
  });

  return {
    useVideoPlayer: (source, setup) => {
      const playerRef = React.useRef(null);
      if (!playerRef.current) {
        playerRef.current = createMockPlayer(source);
        if (setup) {
          setup(playerRef.current);
        }
      }
      return playerRef.current;
    },
    VideoView: ({ children, ...props }) => React.createElement('VideoView', props, children),
  };
});

// Mock expo-notifications
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  scheduleNotificationAsync: jest.fn(() => Promise.resolve('notification-id')),
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
  cancelAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve()),
  dismissAllNotificationsAsync: jest.fn(() => Promise.resolve()),
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  AndroidNotificationPriority: {
    HIGH: 'high',
  },
  SchedulableTriggerInputTypes: {
    DATE: 'date',
  },
}));

// Mock expo-device
jest.mock('expo-device', () => ({
  isDevice: true,
}));

// Mock expo-haptics
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

// Mock expo-web-browser
jest.mock('expo-web-browser', () => ({
  WebBrowserResultType: {
    DISMISS: 'dismiss',
  },
  openAuthSessionAsync: jest.fn(),
}));

// Mock expo-blur
jest.mock('expo-blur', () => {
  const React = require('react');
  return {
    BlurView: ({ children, ...props }) => React.createElement('BlurView', props, children),
  };
});

// Mock react-native-purchases
jest.mock('react-native-purchases', () => {
  return {
    __esModule: true,
    default: {
      configure: jest.fn(),
      setLogLevel: jest.fn(),
      getOfferings: jest.fn(() => Promise.resolve({ all: {}, current: null })),
      getCustomerInfo: jest.fn(() => Promise.resolve({ entitlements: { active: {}, all: {} } })),
      purchaseSubscriptionOption: jest.fn(() =>
        Promise.resolve({ customerInfo: { entitlements: { active: {} } } })
      ),
      purchasePackage: jest.fn(() =>
        Promise.resolve({ customerInfo: { entitlements: { active: {} } } })
      ),
      restorePurchases: jest.fn(() => Promise.resolve({ entitlements: { active: {} } })),
      addCustomerInfoUpdateListener: jest.fn(() => jest.fn()),
      removeCustomerInfoUpdateListener: jest.fn(),
      logIn: jest.fn(() => Promise.resolve({ customerInfo: { entitlements: { active: {} } } })),
      logOut: jest.fn(() => Promise.resolve({ customerInfo: { entitlements: { active: {} } } })),
    },
    LOG_LEVEL: {
      DEBUG: 'DEBUG',
      INFO: 'INFO',
      WARN: 'WARN',
      ERROR: 'ERROR',
    },
    PURCHASES_ERROR_CODE: {
      PURCHASE_CANCELLED_ERROR: '1',
    },
  };
});

// Mock expo-store-review (native module — EventEmitter unavailable in Jest)
jest.mock('expo-store-review', () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(false)),
  requestReview: jest.fn(() => Promise.resolve()),
  hasAction: jest.fn(() => Promise.resolve(false)),
}));

// Mock react-native-svg (required for HugeIcons rendering)
jest.mock('react-native-svg', () => {
  const React = require('react');
  const createMockComponent = (name) => (props) => React.createElement(name, props, props.children);

  return {
    __esModule: true,
    default: createMockComponent('Svg'),
    Svg: createMockComponent('Svg'),
    SvgXml: createMockComponent('SvgXml'),
    Circle: createMockComponent('Circle'),
    Ellipse: createMockComponent('Ellipse'),
    G: createMockComponent('G'),
    Text: createMockComponent('Text'),
    TSpan: createMockComponent('TSpan'),
    TextPath: createMockComponent('TextPath'),
    Path: createMockComponent('Path'),
    Polygon: createMockComponent('Polygon'),
    Polyline: createMockComponent('Polyline'),
    Line: createMockComponent('Line'),
    Rect: createMockComponent('Rect'),
    Use: createMockComponent('Use'),
    Image: createMockComponent('Image'),
    Symbol: createMockComponent('Symbol'),
    Defs: createMockComponent('Defs'),
    LinearGradient: createMockComponent('LinearGradient'),
    RadialGradient: createMockComponent('RadialGradient'),
    Stop: createMockComponent('Stop'),
    ClipPath: createMockComponent('ClipPath'),
    Pattern: createMockComponent('Pattern'),
    Mask: createMockComponent('Mask'),
  };
});

// Mock react-native-google-auth
jest.mock('react-native-google-auth', () => ({
  GoogleAuth: {
    configure: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    getCurrentUser: jest.fn(),
    hasPlayServices: jest.fn(() => Promise.resolve(true)),
  },
  GoogleAuthScopes: {},
}));

// Mock Firebase Auth
jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(() => ({
    currentUser: { uid: 'test-user-id', email: 'test@example.com' },
  })),
  onAuthStateChanged: jest.fn((auth, callback) => {
    callback({ uid: 'test-user-id', email: 'test@example.com' });
    return jest.fn();
  }),
  updateProfile: jest.fn(() => Promise.resolve()),
  signInWithEmailAndPassword: jest.fn(),
  createUserWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
}));

// Mock Firebase Firestore
jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  setDoc: jest.fn(),
  serverTimestamp: jest.fn(() => '__serverTimestamp__'),
  updateDoc: jest.fn(),
  deleteDoc: jest.fn(),
  deleteField: jest.fn(() => '__deleteField__'),
  writeBatch: jest.fn(() => ({
    set: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    commit: jest.fn(() => Promise.resolve()),
  })),
  runTransaction: jest.fn(),
  arrayUnion: jest.fn((value) => `__arrayUnion__${value}`),
  arrayRemove: jest.fn((value) => `__arrayRemove__${value}`),
  onSnapshot: jest.fn(() => jest.fn()),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  Timestamp: {
    now: jest.fn(() => ({ toDate: () => new Date() })),
    fromDate: jest.fn((date) => ({ toDate: () => date })),
  },
}));

// Mock the internal firebase config
jest.mock('@/src/firebase/config', () => ({
  auth: {
    currentUser: { uid: 'test-user-id', email: 'test@example.com' },
  },
  db: {},
  functions: {},
}));

// Mock AccentColorProvider context
jest.mock('@/src/context/AccentColorProvider', () => ({
  AccentColorProvider: ({ children }) => children,
  AccentColorContext: require('react').createContext(null),
  useAccentColor: () => ({
    accentColor: '#6B46C1',
    isAccentReady: true,
    setAccentColor: jest.fn(),
  }),
  SUPPORTED_ACCENT_COLORS: [],
}));

// Selectively suppress known expected warnings
// This preserves real errors for debugging while filtering noise
const originalWarn = console.warn;
const originalError = console.error;

const SUPPRESSED_WARNINGS = [
  'ReactNative: Reanimated',
  'Animated: `useNativeDriver`',
  'componentWillReceiveProps has been renamed',
  'componentWillMount has been renamed',
];

global.console = {
  ...console,
  warn: (...args) => {
    const message = args[0]?.toString() || '';
    if (!SUPPRESSED_WARNINGS.some((w) => message.includes(w))) {
      originalWarn.apply(console, args);
    }
  },
  error: (...args) => {
    const message = args[0]?.toString() || '';
    // Only suppress specific known test environment errors
    const SUPPRESSED_ERRORS = [
      'Warning: ReactDOM.render is no longer supported',
      'act(...) is not supported in production builds',
      'react-test-renderer is deprecated',
    ];
    if (!SUPPRESSED_ERRORS.some((e) => message.includes(e))) {
      originalError.apply(console, args);
    }
  },
};

// Mock __DEV__ for production-like testing
global.__DEV__ = false;

// Freeze the default test clock so fixed "future" fixture dates stay stable over time.
const RealDate = Date;
const FIXED_TEST_NOW = new RealDate('2026-01-15T12:00:00.000Z').getTime();

class FixedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) {
      super(FIXED_TEST_NOW);
      return;
    }

    super(...args);
  }

  static now() {
    return FIXED_TEST_NOW;
  }
}

FixedDate.parse = RealDate.parse;
FixedDate.UTC = RealDate.UTC;

global.Date = FixedDate;

// Mock react-native-webview
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: React.forwardRef((props, ref) =>
      React.createElement(View, { ...props, ref, testID: props.testID || 'webview' })
    ),
    WebView: React.forwardRef((props, ref) =>
      React.createElement(View, { ...props, ref, testID: props.testID || 'webview' })
    ),
  };
});

// Mock react-native-youtube-bridge
jest.mock('react-native-youtube-bridge', () => {
  const React = require('react');
  const { View } = require('react-native');

  const mockPlayer = {
    play: jest.fn(),
    pause: jest.fn(),
    stop: jest.fn(),
    seekTo: jest.fn(),
    setVolume: jest.fn(),
    getVolume: jest.fn(() => Promise.resolve(100)),
    mute: jest.fn(),
    unMute: jest.fn(),
    isMuted: jest.fn(() => Promise.resolve(false)),
  };

  return {
    __esModule: true,
    useYouTubePlayer: jest.fn((source, config) => mockPlayer),
    useYouTubeEvent: jest.fn((player, event, callback) => {
      return undefined;
    }),
    YoutubeView: React.forwardRef((props, ref) =>
      React.createElement(View, { ...props, ref, testID: props.testID || 'youtube-view' })
    ),
    PlayerState: {
      UNSTARTED: -1,
      ENDED: 0,
      PLAYING: 1,
      PAUSED: 2,
      BUFFERING: 3,
      CUED: 5,
    },
    ERROR_CODES: {
      INVALID_PARAM: 2,
      HTML5_PLAYER_ERROR: 5,
      VIDEO_NOT_FOUND: 100,
      EMBED_NOT_ALLOWED: 101,
      EMBED_NOT_ALLOWED_DISGUISE: 150,
      BRIDGE_MESSAGE_PARSE_ERROR: 1000,
      NATIVE_WEBVIEW_LOAD_ERROR: 1001,
      INVALID_VIDEO_ID: 1002,
      FAILED_TO_LOAD_API: 1003,
      UNKNOWN_ERROR: 1004,
    },
  };
});

// Mock react-native-safe-area-context
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
    SafeAreaProvider: ({ children }) => children,
    SafeAreaConsumer: ({ children }) => children({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaView: React.forwardRef((props, ref) => React.createElement(View, { ...props, ref })),
  };
});

// Track real timers per test file so a stray timeout armed in one file can
// never fire during a later file in the same worker (jest-circus would
// attribute the resulting unhandled rejection to whatever test is running).
// Only real timers are tracked: scopes using jest.useFakeTimers() bypass this
// wrapper entirely, and jest.useRealTimers() restores it, because it restores
// whatever globals were in place when fake timers were enabled.
const pendingRealTimers = new Set();
const nativeSetTimeout = global.setTimeout.bind(global);
const nativeClearTimeout = global.clearTimeout.bind(global);

global.setTimeout = (fn, ms, ...args) => {
  const id = nativeSetTimeout(fn, ms, ...args);
  pendingRealTimers.add(id);
  return id;
};

global.clearTimeout = (id) => {
  pendingRealTimers.delete(id);
  return nativeClearTimeout(id);
};

afterAll(() => {
  for (const id of pendingRealTimers) {
    try {
      nativeClearTimeout(id);
    } catch {
      // Best-effort: the timer may already have fired.
    }
  }
  pendingRealTimers.clear();
});
