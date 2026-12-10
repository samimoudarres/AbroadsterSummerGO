import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts } from '../../constants/theme';
import type { ChatProfile, ChatTrip } from '../../data/chatTypes';
import { chatRepo } from '../../lib/chat/repository';
import { usePhoneTopPad } from '../../lib/layout/safeArea';
import { Avatar } from '../common/Avatar';

export interface PublishTentativeTripSheetProps {
  visible: boolean;
  trip: ChatTrip | null;
  onClose: () => void;
  onPublished: (trip: ChatTrip) => void;
}

export function PublishTentativeTripSheet({
  visible,
  trip,
  onClose,
  onPublished,
}: PublishTentativeTripSheetProps) {
  const topPad = usePhoneTopPad(0);

  const [notifyFriends, setNotifyFriends] = useState(true);
  const [openToJoin, setOpenToJoin] = useState(true);
  const [feedVisibility, setFeedVisibility] = useState<'friends' | 'anyone'>(
    'friends',
  );
  const [maxMembers, setMaxMembers] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<ChatProfile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const excludeIds = useMemo(() => {
    if (!trip) return [];
    return [
      ...trip.memberIds,
      ...(trip.pendingInviteeIds ?? []),
    ];
  }, [trip]);

  useEffect(() => {
    if (!visible || !trip) {
      setQuery('');
      setSelected(new Set());
      setNotifyFriends(true);
      setOpenToJoin(true);
      setFeedVisibility('friends');
      setMaxMembers(trip?.maxMembers ?? null);
      return;
    }
    setMaxMembers(trip.maxMembers ?? null);
    setFeedVisibility(trip.feedVisibility === 'anyone' ? 'anyone' : 'friends');
    setSelected(new Set(trip.pendingInviteeIds ?? []));
  }, [visible, trip]);

  useEffect(() => {
    if (!visible || !trip) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const q = query.trim();
        const raw = q
          ? await chatRepo.searchUsers(q)
          : await chatRepo.suggestTripInvitees();
        const excluded = new Set(excludeIds);
        const filtered = raw.filter((u) => !excluded.has(u.id));
        if (!cancelled) setPeople(filtered);
      } catch {
        if (!cancelled) setPeople([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, trip, query, excludeIds]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const confirmPublish = async () => {
    if (!trip || publishing) return;
    setPublishing(true);
    try {
      const published = await chatRepo.publishTentativeTrip({
        tripId: trip.id,
        openToJoin,
        feedVisibility,
        maxMembers,
        notifyFriends,
        inviteeIds: [...selected],
      });
      onPublished(published);
      onClose();
      Alert.alert(
        'Trip published',
        openToJoin
          ? feedVisibility === 'anyone'
            ? 'Your trip is live — anyone can see it and request to join.'
            : 'Your trip is live — friends can request to join.'
          : 'Your trip is live — invitees and link holders can join.',
      );
    } catch (e: any) {
      Alert.alert('Couldn’t publish', e?.message ?? 'Please try again.');
    } finally {
      setPublishing(false);
    }
  };

  const placeLabel = trip
    ? `${trip.destinationCity}${trip.destinationCountry ? `, ${trip.destinationCountry}` : ''}`
  : '';

  return (
    <Modal
      visible={visible && Boolean(trip)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: topPad }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.side}>
            <Ionicons name="close" size={26} color={colors.black} />
          </Pressable>
          <Text style={styles.title}>Publish trip</Text>
          <View style={styles.side} />
        </View>

        {trip ? (
          <View style={styles.tripBanner}>
            <Ionicons name="airplane" size={18} color={colors.openJoin} />
            <Text style={styles.tripBannerText} numberOfLines={1}>
              {placeLabel}
            </Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Notify friends</Text>
              <Text style={styles.rowSub}>Let friends know this trip is live</Text>
            </View>
            <Switch
              value={notifyFriends}
              onValueChange={setNotifyFriends}
              trackColor={{ false: '#D1D1D6', true: '#34C759' }}
              thumbColor={colors.white}
              ios_backgroundColor="#D1D1D6"
            />
          </View>
        </View>

        <View style={styles.cardRow}>
          <Ionicons name="people" size={20} color={colors.programBlue} />
          <Text style={[styles.rowTitle, { flex: 1 }]}>Max travelers</Text>
          <Pressable
            onPress={() =>
              setMaxMembers((n) => (n == null ? 8 : Math.max(2, n - 1)))
            }
            style={styles.stepper}
          >
            <Ionicons name="remove" size={16} color={colors.black} />
          </Pressable>
          <Text style={styles.stepperValue}>{maxMembers ?? '—'}</Text>
          <Pressable
            onPress={() => setMaxMembers((n) => (n == null ? 4 : Math.min(40, n + 1)))}
            style={styles.stepper}
          >
            <Ionicons name="add" size={16} color={colors.black} />
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>Who can request</Text>
        <View style={styles.segment}>
          <Pressable
            style={[styles.segmentItem, openToJoin && styles.segmentOn]}
            onPress={() => setOpenToJoin(true)}
          >
            <Text style={[styles.segmentText, openToJoin && styles.segmentTextOn]}>
              Anyone can request
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segmentItem, !openToJoin && styles.segmentOn]}
            onPress={() => setOpenToJoin(false)}
          >
            <Text style={[styles.segmentText, !openToJoin && styles.segmentTextOn]}>
              Private
            </Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>Who can see this</Text>
        <View style={styles.segment}>
          <Pressable
            style={[
              styles.segmentItem,
              feedVisibility === 'anyone' && styles.segmentOn,
            ]}
            onPress={() => setFeedVisibility('anyone')}
          >
            <Text
              style={[
                styles.segmentText,
                feedVisibility === 'anyone' && styles.segmentTextOn,
              ]}
            >
              Anyone
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segmentItem,
              feedVisibility === 'friends' && styles.segmentOn,
            ]}
            onPress={() => setFeedVisibility('friends')}
          >
            <Text
              style={[
                styles.segmentText,
                feedVisibility === 'friends' && styles.segmentTextOn,
              ]}
            >
              Friends only
            </Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>Invite friends</Text>
        <View style={styles.searchRow}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search people…"
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
          />
        </View>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.brandTeal} />
          </View>
        ) : (
          <FlatList
            data={people}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={styles.empty}>
                {query.trim() ? 'No people found' : 'No suggestions yet'}
              </Text>
            }
            renderItem={({ item }) => {
              const on = selected.has(item.id);
              return (
                <Pressable style={styles.row} onPress={() => toggle(item.id)}>
                  <Avatar source={item.avatar} name={item.fullName} size={44} />
                  <View style={styles.meta}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.fullName}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {item.studyAbroadProgram || item.homeUniversity || ''}
                    </Text>
                  </View>
                  <View style={[styles.selectBtn, on && styles.selectBtnOn]}>
                    <Text style={[styles.selectText, on && styles.selectTextOn]}>
                      {on ? 'Selected' : 'Select'}
                    </Text>
                  </View>
                </Pressable>
              );
            }}
          />
        )}

        <View style={styles.footer}>
          <Pressable
            style={[styles.confirmBtn, publishing && styles.confirmBtnOff]}
            disabled={publishing}
            onPress={() => void confirmPublish()}
          >
            {publishing ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <>
                <Ionicons name="airplane" size={20} color={colors.white} />
                <Text style={styles.confirmText}>Confirm publish</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  side: { width: 40, alignItems: 'center' },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.black,
  },
  tripBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(23,88,100,0.08)',
  },
  tripBannerText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.programBlue,
  },
  section: {
    marginHorizontal: 16,
    marginTop: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowTitle: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.black },
  rowSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  cardRow: {
    marginHorizontal: 16,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#F7FAFF',
  },
  stepper: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EEF2F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    minWidth: 24,
    textAlign: 'center',
  },
  sectionLabel: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.openJoin,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  segment: {
    marginHorizontal: 16,
    flexDirection: 'row',
    backgroundColor: '#F3F4F4',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  segmentOn: { backgroundColor: colors.programBlue },
  segmentText: { fontFamily: fonts.bold, fontSize: 12, color: colors.textMuted },
  segmentTextOn: { color: colors.white },
  searchRow: {
    marginHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F3F4F4',
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.black,
    padding: 0,
  },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 120 },
  empty: {
    textAlign: 'center',
    marginTop: 40,
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  meta: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.black },
  sub: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  selectBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.brandTeal,
  },
  selectBtnOn: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.divider,
  },
  selectText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
  },
  selectTextOn: { color: colors.black },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    paddingBottom: 28,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  confirmBtn: {
    backgroundColor: colors.brandTeal,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  confirmBtnOff: { opacity: 0.6 },
  confirmText: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.white,
  },
});