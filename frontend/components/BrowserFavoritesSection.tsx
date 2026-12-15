import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from '@/contexts/LanguageContext';
import {
  BROWSER_FAVORITES_EVENT,
  BROWSER_FAVORITES_KEY,
  parseBrowserFavorites,
} from '../services/browserNavigation';

type FavoriteSite = { title: string; url: string };

function readFavorites(): FavoriteSite[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseBrowserFavorites(window.localStorage.getItem(BROWSER_FAVORITES_KEY));
  } catch (error) {
    console.error('[Browser] Could not read favorites:', error);
    return [];
  }
}

export default function BrowserFavoritesSection({
  onOpen,
}: {
  onOpen: (url: string) => void;
}) {
  const { t } = useTranslation();
  const [favorites, setFavorites] = useState<FavoriteSite[]>(readFavorites);

  const refreshFavorites = useCallback(() => setFavorites(readFavorites()), []);

  useEffect(() => {
    window.addEventListener(BROWSER_FAVORITES_EVENT, refreshFavorites);
    window.addEventListener('storage', refreshFavorites);
    return () => {
      window.removeEventListener(BROWSER_FAVORITES_EVENT, refreshFavorites);
      window.removeEventListener('storage', refreshFavorites);
    };
  }, [refreshFavorites]);

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Ionicons name="star" size={18} color="#7DEBFF" />
        <Text style={styles.title}>{t('browser.libraryFavorites')}</Text>
      </View>
      {favorites.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>
          {favorites.map((favorite) => (
            <TouchableOpacity
              key={favorite.url}
              style={styles.site}
              onPress={() => onOpen(favorite.url)}
              accessibilityRole="button"
              accessibilityLabel={`${t('browser.openFavorite')}: ${favorite.title}`}
            >
              <Ionicons name="globe-outline" size={17} color="#7DEBFF" />
              <Text style={styles.siteName} numberOfLines={1}>{favorite.title}</Text>
              <Ionicons name="open-outline" size={14} color="#8396A8" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : (
        <Text style={styles.empty}>{t('browser.noFavorites')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 48, paddingVertical: 16, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: { color: '#E8F0F7', fontSize: 16, fontWeight: '700' },
  list: { gap: 10, paddingRight: 20 },
  site: { maxWidth: 240, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, borderRadius: 13, backgroundColor: '#142130', borderWidth: 1, borderColor: '#2A3B4D' },
  siteName: { flexShrink: 1, color: '#DDE8F0', fontSize: 13, fontWeight: '600' },
  empty: { color: '#8E9EAD', fontSize: 13 },
});
