import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fonts } from '../../constants/theme';
import {
  markReviewAskCompleted,
  presentNativeStoreReview,
  setReviewSoftPromptHandler,
  type ReviewMoment,
} from '../../lib/reviews/appStoreReview';

/**
 * Soft, iOS-style sheet: “How are you liking Abroadster?”
 * 4–5 stars → native App Store review UI (or write-review deep link).
 * 1–3 stars → thank-you dismiss (don’t send unhappy users to the store).
 */
export function AppStoreReviewPrompt() {
  const [visible, setVisible] = useState(false);
  const [stars, setStars] = useState(0);
  const [phase, setPhase] = useState<'rate' | 'thanks'>('rate');

  useEffect(() => {
    const handler = (_moment: ReviewMoment) => {
      setStars(0);
      setPhase('rate');
      setVisible(true);
    };
    setReviewSoftPromptHandler(handler);
    return () => setReviewSoftPromptHandler(null);
  }, []);

  const close = useCallback(() => {
    setVisible(false);
    setStars(0);
    setPhase('rate');
  }, []);

  const onSelectStar = useCallback(
    async (n: number) => {
      setStars(n);
      void markReviewAskCompleted();
      if (n >= 4) {
        setPhase('thanks');
        // Brief beat so the selection feels intentional, then native review.
        setTimeout(() => {
          setVisible(false);
          void presentNativeStoreReview();
        }, 450);
      } else {
        setPhase('thanks');
        setTimeout(close, 900);
      }
    },
    [close],
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View style={styles.card} accessibilityRole="summary">
          {phase === 'rate' ? (
            <>
              <Text style={styles.title}>How are you liking Abroadster?</Text>
              <Text style={styles.subtitle}>
                Tap a star to rate your experience.
              </Text>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((n) => {
                  const filled = n <= stars;
                  return (
                    <Pressable
                      key={n}
                      onPress={() => void onSelectStar(n)}
                      accessibilityRole="button"
                      accessibilityLabel={`${n} star${n === 1 ? '' : 's'}`}
                      hitSlop={8}
                      style={styles.starHit}
                    >
                      <Text style={[styles.star, filled && styles.starFilled]}>
                        {filled ? '★' : '☆'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable onPress={close} hitSlop={10} style={styles.notNow}>
                <Text style={styles.notNowText}>Not now</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.title}>
                {stars >= 4 ? 'Thanks for the love' : 'Thanks for the feedback'}
              </Text>
              <Text style={styles.subtitle}>
                {stars >= 4
                  ? 'If a review sheet appears, it helps other students find Abroadster.'
                  : 'We’re always improving the semester experience.'}
              </Text>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 40, 48, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.white,
    borderRadius: 16,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.brandTeal,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textMuted,
    textAlign: 'center',
  },
  starsRow: {
    marginTop: 18,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  starHit: {
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  star: {
    fontSize: 36,
    color: '#C9C2B8',
  },
  starFilled: {
    color: '#F5B301',
  },
  notNow: {
    marginTop: 14,
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  notNowText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.textMuted,
  },
});
