import {
  KERNEL_ART,
  POPCORN_ART,
  REMOTE_ART,
  SODA_ART,
  type SnackArt,
} from '@/src/components/onboarding/welcomeSnacksArt';
import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';

const WIDTH = 260;
const HEIGHT = 200;
/** On shorter screens the artwork shrinks, so the title and buttons keep their room. */
const FULL_SIZE_SCREEN_HEIGHT = 760;
const MIN_SCALE = 0.65;

interface Piece {
  id: string;
  art: SnackArt;
  width: number;
  left: number;
  top: number;
  rotation: number;
  delay: number;
  /** Where it starts from, so everything comes out from behind the popcorn. */
  fromX: number;
  fromY: number;
  /** How far it keeps drifting up and down afterwards, and how long one way takes. */
  drift: number;
  driftDuration: number;
}

// Drawn in this order: the popcorn stands in front of the drink and the remote.
const PIECES: Piece[] = [
  {
    id: 'soda',
    art: SODA_ART,
    width: 88,
    left: 18,
    top: 30,
    rotation: -12,
    delay: 200,
    fromX: 60,
    fromY: 30,
    drift: 3,
    driftDuration: 2300,
  },
  {
    id: 'remote',
    art: REMOTE_ART,
    width: 62,
    left: 184,
    top: 22,
    rotation: 16,
    delay: 300,
    fromX: -60,
    fromY: 30,
    drift: 4,
    driftDuration: 2700,
  },
  {
    id: 'popcorn',
    art: POPCORN_ART,
    width: 156,
    left: 52,
    top: 4,
    rotation: 0,
    delay: 0,
    fromX: 0,
    fromY: 40,
    drift: 0,
    driftDuration: 0,
  },
  {
    id: 'kernel-left',
    art: KERNEL_ART,
    width: 24,
    left: 40,
    top: 2,
    rotation: -20,
    delay: 550,
    fromX: 60,
    fromY: 60,
    drift: 6,
    driftDuration: 1500,
  },
  {
    id: 'kernel-top',
    art: KERNEL_ART,
    width: 16,
    left: 122,
    top: -22,
    rotation: 10,
    delay: 650,
    fromX: 0,
    fromY: 60,
    drift: 7,
    driftDuration: 1800,
  },
  {
    id: 'kernel-right',
    art: KERNEL_ART,
    width: 20,
    left: 176,
    top: -8,
    rotation: 35,
    delay: 600,
    fromX: -50,
    fromY: 60,
    drift: 6,
    driftDuration: 1650,
  },
];

function Snack({ piece }: { piece: Piece }) {
  const { art, width, left, top, rotation, delay, fromX, fromY, drift, driftDuration } = piece;
  const height = (width * art.height) / art.width;
  const entrance = useSharedValue(0);
  const float = useSharedValue(0);

  useEffect(() => {
    entrance.value = withDelay(delay, withSpring(1, { damping: 11, stiffness: 110 }));
    if (drift > 0) {
      float.value = withDelay(
        delay + 600,
        withRepeat(
          withTiming(1, { duration: driftDuration, easing: Easing.inOut(Easing.quad) }),
          -1,
          true
        )
      );
    }
  }, [delay, drift, driftDuration, entrance, float]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, entrance.value * 2),
    transform: [
      { translateX: (1 - entrance.value) * fromX },
      { translateY: (1 - entrance.value) * fromY - float.value * drift },
      { rotate: `${entrance.value * rotation}deg` },
      { scale: 0.4 + entrance.value * 0.6 },
    ],
  }));

  return (
    <Animated.View style={[styles.piece, { left, top, width, height }, animatedStyle]}>
      <SvgXml xml={art.xml} width={width} height={height} />
    </Animated.View>
  );
}

/** Popcorn, a drink and a TV remote. Decoration only, so screen readers skip it. */
export function WelcomeSnacks() {
  const { height: screenHeight } = useWindowDimensions();
  const scale = Math.max(MIN_SCALE, Math.min(1, screenHeight / FULL_SIZE_SCREEN_HEIGHT));

  return (
    <View
      style={{ width: WIDTH * scale, height: HEIGHT * scale }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      testID="welcome-snacks"
    >
      <View style={[styles.canvas, { transform: [{ scale }] }]}>
        {PIECES.map((piece) => (
          <Snack key={piece.id} piece={piece} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    width: WIDTH,
    height: HEIGHT,
    transformOrigin: 'top left',
  },
  piece: {
    position: 'absolute',
  },
});
