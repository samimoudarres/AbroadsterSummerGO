import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { chatRepo } from '../../lib/chat/repository';
import type { CatalogInstitution } from '../../lib/schools/catalog';
import {
  countMembersForHomeSchool,
  countMembersForProgram,
  isUsInstitution,
  searchInstitutionsLocal,
  searchProgramsLocal,
  type CatalogProgram,
} from '../../lib/schools/catalog';
import { toImageSource } from '../../lib/images';

export type SchoolPickerResult =
  | { kind: 'institution'; item: CatalogInstitution }
  | { kind: 'program'; item: CatalogProgram }
  | { kind: 'custom'; name: string };

type Props = {
  value?: string;
  placeholder?: string;
  /** Prefer universities, programs, or both */
  mode?: 'institutions' | 'programs' | 'all';
  /** Limit home-school search to US institutions */
  usOnly?: boolean;
  /** Show “N on Abroadster” under each row */
  showMemberCount?: boolean;
  homeUnisForCount?: string[];
  programsForCount?: string[];
  /** Offer “Use ‘…’ as my program” when typing a name that isn’t catalogued. */
  allowCustomProgram?: boolean;
  /** Offer custom home-school row at the bottom when the typed name isn’t listed. */
  allowCustomInstitution?: boolean;
  onSelect: (result: SchoolPickerResult) => void;
};

/**
 * Autocomplete school / program picker for onboarding & profile edit.
 * Programs come from the bundled catalog (+ remote customs when signed in).
 */
export function SchoolPicker({
  value = '',
  placeholder = 'Search schools…',
  mode = 'all',
  usOnly = false,
  showMemberCount = false,
  homeUnisForCount = [],
  programsForCount = [],
  allowCustomProgram = false,
  allowCustomInstitution = false,
  onSelect,
}: Props) {
  const [query, setQuery] = useState(value);
  const [loading, setLoading] = useState(false);
  const [institutions, setInstitutions] = useState<CatalogInstitution[]>([]);
  const [remotePrograms, setRemotePrograms] = useState<CatalogProgram[]>([]);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    let cancelled = false;
    const q = query.trim();
    if (q.length < 2 || mode === 'programs') {
      setInstitutions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      let rows = await chatRepo.searchInstitutions(q, 16);
      if (!rows.length) rows = searchInstitutionsLocal(q, 16);
      if (usOnly) rows = rows.filter(isUsInstitution);
      if (!cancelled) {
        const sorted = [...rows].sort((a, b) => {
          const aUs = isUsInstitution(a) ? 1 : 0;
          const bUs = isUsInstitution(b) ? 1 : 0;
          return aUs - bUs;
        });
        setInstitutions(sorted);
        setLoading(false);
      }
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [mode, query, usOnly]);

  useEffect(() => {
    if (mode === 'institutions') {
      setRemotePrograms([]);
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      setRemotePrograms([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      void chatRepo.searchStudyPrograms(q, 30).then((rows) => {
        if (!cancelled) setRemotePrograms(rows);
      });
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [mode, query]);

  const programs = useMemo(() => {
    if (mode === 'institutions') return [] as CatalogProgram[];
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const local = searchProgramsLocal(q, 30);
    const bySlug = new Map<string, CatalogProgram>();
    for (const p of local) bySlug.set(p.slug, p);
    for (const p of remotePrograms) {
      if (!bySlug.has(p.slug)) bySlug.set(p.slug, p);
    }
    return [...bySlug.values()]
      .sort((a, b) => {
        const aExact = a.name.toLowerCase() === q ? 0 : 1;
        const bExact = b.name.toLowerCase() === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 30);
  }, [mode, query, remotePrograms]);

  const rows: SchoolPickerResult[] = useMemo(() => {
    const out: SchoolPickerResult[] = [];
    if (mode !== 'institutions') {
      for (const item of programs) out.push({ kind: 'program', item });
    }
    if (mode !== 'programs') {
      for (const item of institutions) out.push({ kind: 'institution', item });
    }
    return out;
  }, [institutions, mode, programs]);

  const qTrim = query.trim();
  const exactMatch = rows.some(
    (r) =>
      (r.kind === 'program' || r.kind === 'institution') &&
      r.item.name.toLowerCase() === qTrim.toLowerCase(),
  );
  const showCustomProgram =
    allowCustomProgram &&
    mode !== 'institutions' &&
    qTrim.length >= 2 &&
    !loading &&
    !exactMatch;
  const showCustomInstitution =
    allowCustomInstitution &&
    mode === 'institutions' &&
    qTrim.length >= 2 &&
    !loading &&
    !exactMatch;
  const showCustom = showCustomProgram || showCustomInstitution;

  return (
    <View style={styles.wrap}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        autoCorrect={false}
        autoCapitalize="words"
      />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 12 }} color={colors.programBlue} />
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(item) =>
          item.kind === 'program'
            ? `p-${item.item.slug}`
            : item.kind === 'institution'
              ? `i-${item.item.slug}`
              : `c-${item.name}`
        }
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        nestedScrollEnabled
        ListFooterComponent={
          showCustom ? (
            <Pressable
              style={[
                styles.row,
                showCustomInstitution ? styles.customSchoolRow : styles.customRow,
              ]}
              onPress={() => {
                onSelect({ kind: 'custom', name: qTrim });
              }}
            >
              {showCustomInstitution ? (
                <View style={styles.logoEmpty} />
              ) : (
                <View
                  style={[styles.logoFallback, { backgroundColor: '#175864' }]}
                />
              )}
              <View style={styles.meta}>
                <Text style={styles.name} numberOfLines={2}>
                  {showCustomInstitution
                    ? qTrim
                    : `Use “${qTrim}” as my program`}
                </Text>
                <Text style={styles.sub}>
                  {showCustomInstitution
                    ? 'Not in the list — use what you typed'
                    : 'Not in the list — you’ll pick your city next'}
                </Text>
              </View>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          if (item.kind === 'custom') return null;
          const name = item.item.name;
          const logo = item.item.logo_url;
          const accent = item.item.accent_hex;
          const sub =
            item.kind === 'program'
              ? `${item.item.city}, ${item.item.country}`
              : [item.item.state, item.item.country].filter(Boolean).join(', ');
          const count =
            item.kind === 'program'
              ? countMembersForProgram(name, programsForCount)
              : countMembersForHomeSchool(name, homeUnisForCount);
          return (
            <Pressable
              style={[styles.row, { borderLeftColor: accent }]}
              onPress={() => {
                setQuery(name);
                onSelect(item);
              }}
            >
              {logo ? (
                <Image source={toImageSource(logo)} style={styles.logo} />
              ) : (
                <View style={[styles.logoFallback, { backgroundColor: accent }]} />
              )}
              <View style={styles.meta}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {showMemberCount
                    ? `${sub ? `${sub} · ` : ''}${count} on Abroadster`
                    : sub}
                </Text>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          query.trim().length >= 2 && !loading && !showCustom ? (
            <Text style={styles.empty}>No matches for “{query.trim()}”</Text>
          ) : query.trim().length < 2 ? (
            <Text style={styles.empty}>Type at least 2 letters to search</Text>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  input: {
    borderWidth: 1,
    borderColor: '#E5E5E5',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.black,
    backgroundColor: colors.white,
  },
  list: { maxHeight: 280, marginTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEE',
    borderLeftWidth: 3,
    backgroundColor: colors.white,
  },
  customRow: {
    borderLeftColor: '#175864',
    backgroundColor: '#F3FAFB',
  },
  customSchoolRow: {
    borderLeftColor: '#C8C8C8',
    backgroundColor: '#FAFAFA',
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F2F2F2',
  },
  logoFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  logoEmpty: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F2F2F2',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  meta: { flex: 1 },
  name: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.black,
  },
  sub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  empty: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    padding: 12,
  },
});
