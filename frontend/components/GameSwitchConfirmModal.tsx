import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTranslation } from '@/contexts/LanguageContext';

interface GameSwitchConfirmModalProps {
  visible: boolean;
  currentGame: string;
  nextGame: string;
  busy: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function GameSwitchConfirmModal({
  visible,
  currentGame,
  nextGame,
  busy,
  error,
  onCancel,
  onConfirm,
}: GameSwitchConfirmModalProps) {
  const { t } = useTranslation();
  const [focusedAction, setFocusedAction] = useState(1);

  useEffect(() => {
    if (!visible || typeof window === 'undefined') return;
    setFocusedAction(1);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (busy) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Tab') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setFocusedAction((current) => current === 0 ? 1 : 0);
      } else if (event.key === 'Escape' || event.key === 'Backspace' || event.key.toLowerCase() === 'b') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onCancel();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (focusedAction === 0) onConfirm();
        else onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [busy, focusedAction, onCancel, onConfirm, visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <View style={styles.backdrop}>
        <Animated.View entering={FadeIn.duration(180)} style={styles.scrim} />
        <Animated.View entering={ZoomIn.duration(260).springify()} style={styles.panel}>
          <View style={styles.headingRow}>
            <View style={styles.headingIcon}>
              <Ionicons name="swap-horizontal" size={25} color="#B9E9FF" />
            </View>
            <View style={styles.headingCopy}>
              <Text style={styles.eyebrow}>{t('gameSwitch.eyebrow')}</Text>
              <Text style={styles.title}>{t('gameSwitch.title')}</Text>
            </View>
          </View>

          <Text style={styles.message}>
            {t('gameSwitch.message', { current: currentGame, next: nextGame })}
          </Text>

          <View style={styles.gamesRow}>
            <View style={styles.gameCard}>
              <Text style={styles.gameCaption}>{t('gameSwitch.current')}</Text>
              <Ionicons name="game-controller-outline" size={21} color="#AAB8C8" />
              <Text style={styles.gameName} numberOfLines={2}>{currentGame}</Text>
            </View>
            <Ionicons name="arrow-forward" size={22} color="#68C7FF" />
            <View style={[styles.gameCard, styles.nextGameCard]}>
              <Text style={styles.gameCaption}>{t('gameSwitch.next')}</Text>
              <Ionicons name="game-controller" size={21} color="#86D7FF" />
              <Text style={styles.gameName} numberOfLines={2}>{nextGame}</Text>
            </View>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.confirmButton, focusedAction === 0 && styles.focusedButton, busy && styles.disabled]}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
            >
              {busy ? (
                <ActivityIndicator size="small" color="#06111D" />
              ) : (
                <Ionicons name="play" size={17} color="#06111D" />
              )}
              <Text style={styles.confirmText}>
                {busy ? t('gameSwitch.closing') : t('gameSwitch.confirm')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.cancelButton, focusedAction === 1 && styles.focusedCancel, busy && styles.disabled]}
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>{t('gameSwitch.cancel')}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.footnote}>{t('gameSwitch.footnote')}</Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 3, 10, 0.72)',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(13, 37, 61, 0.24)',
  },
  panel: {
    width: '100%',
    maxWidth: 620,
    padding: 30,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(115, 199, 255, 0.42)',
    backgroundColor: '#0E1927',
    shadowColor: '#168CE3',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.24,
    shadowRadius: 42,
    elevation: 18,
  },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  headingIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(75, 171, 230, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(122, 205, 255, 0.28)',
  },
  headingCopy: { flex: 1, gap: 3 },
  eyebrow: { color: '#78CFFF', fontSize: 10, fontWeight: '800', letterSpacing: 1.8 },
  title: { color: '#F6FAFF', fontSize: 24, fontWeight: '700', fontFamily: 'SSTMedium' },
  message: { marginTop: 20, color: '#C4D0DC', fontSize: 15, lineHeight: 23, fontFamily: 'SSTRg' },
  gamesRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 22 },
  gameCard: {
    flex: 1,
    minHeight: 112,
    justifyContent: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2C3B4B',
    backgroundColor: '#151F2B',
  },
  nextGameCard: {
    borderColor: 'rgba(104, 199, 255, 0.48)',
    backgroundColor: 'rgba(25, 67, 93, 0.42)',
  },
  gameCaption: { color: '#8FA4B7', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  gameName: { color: '#F1F6FB', fontSize: 14, fontWeight: '700', fontFamily: 'SSTMedium' },
  error: { marginTop: 16, color: '#FFB7B7', fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 26 },
  confirmButton: {
    flex: 1.25,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: '#78D1FF',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  focusedButton: {
    borderColor: '#E8F8FF',
    shadowColor: '#68C7FF',
    shadowOpacity: 0.48,
    shadowRadius: 14,
  },
  confirmText: { color: '#06111D', fontSize: 13, fontWeight: '800', fontFamily: 'SSTMedium' },
  cancelButton: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#3A4B5D',
    backgroundColor: '#1A2634',
  },
  focusedCancel: { borderColor: '#91D8FF', backgroundColor: '#223A4E' },
  cancelText: { color: '#E8F0F6', fontSize: 13, fontWeight: '700', fontFamily: 'SSTMedium' },
  footnote: { marginTop: 15, color: '#76899B', fontSize: 11, textAlign: 'center' },
  disabled: { opacity: 0.58 },
});
