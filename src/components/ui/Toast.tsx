import {
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  HIT_SLOP,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

/** A button on the toast, such as Undo. Pressing it runs `onPress` and hides the toast. */
export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

export interface ToastRef {
  /** The second argument is a duration in ms, or options with a duration and an action. */
  show: (message: string, durationOrOptions?: number | ToastOptions) => void;
}

const DEFAULT_DURATION_MS = 2000;
// Long enough to read the message and reach the button.
const ACTION_DURATION_MS = 4000;

/**
 * The accent color, or the default red outside the provider (early boot, screen tests). The hook
 * runs on every render either way, so the hook order never changes.
 */
const useToastAccentColor = (): string => {
  try {
    return useAccentColor().accentColor;
  } catch {
    return COLORS.primary;
  }
};

const Toast = forwardRef<ToastRef, {}>((props, ref) => {
  const accentColor = useToastAccentColor();
  const [message, setMessage] = useState('');
  const [action, setAction] = useState<ToastAction | null>(null);
  const [visible, setVisible] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);

  useImperativeHandle(ref, () => ({
    show: (msg: string, durationOrOptions?: number | ToastOptions) => {
      const options =
        typeof durationOrOptions === 'number'
          ? { duration: durationOrOptions }
          : (durationOrOptions ?? {});
      const nextAction = options.action ?? null;
      const duration = options.duration ?? (nextAction ? ACTION_DURATION_MS : DEFAULT_DURATION_MS);

      // A toast still on screen is replaced; stopping it must not hide the new one.
      animationRef.current?.stop();

      setMessage(msg);
      setAction(nextAction);
      setVisible(true);

      // Reset position
      opacity.setValue(0);
      translateY.setValue(20);

      const animation = Animated.sequence([
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 1,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 8,
          }),
        ]),
        Animated.delay(duration),
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 20,
            duration: 300,
            useNativeDriver: true,
          }),
        ]),
      ]);
      animationRef.current = animation;
      animation.start((result) => {
        if (result?.finished && animationRef.current === animation) {
          animationRef.current = null;
          setVisible(false);
        }
      });
    },
  }));

  const handleActionPress = () => {
    const pressedAction = action;
    animationRef.current?.stop();
    animationRef.current = null;
    setVisible(false);
    pressedAction?.onPress();
  };

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
      // Only a toast with a button takes touches; a plain one never blocks the screen.
      pointerEvents={action ? 'box-none' : 'none'}
    >
      <View style={[styles.content, action && styles.contentWithAction]}>
        <Text style={[styles.text, action && styles.textWithAction]}>{message}</Text>
        {action && (
          <Pressable
            onPress={handleActionPress}
            hitSlop={HIT_SLOP.m}
            accessibilityRole="button"
            testID="toast-action"
          >
            <Text style={[styles.actionText, { color: accentColor }]}>{action.label}</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
});

Toast.displayName = 'Toast';

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: SPACING.xl,
    left: SPACING.l,
    right: SPACING.l,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  content: {
    backgroundColor: COLORS.surfaceLight,
    padding: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  contentWithAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.l,
  },
  text: {
    color: COLORS.text,
    fontSize: FONT_SIZE.m,
  },
  textWithAction: {
    flexShrink: 1,
  },
  actionText: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
});

export default Toast;
