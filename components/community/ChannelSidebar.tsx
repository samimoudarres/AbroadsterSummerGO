import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../../constants/theme';
import type {
  ChannelSlug,
  ChatCommunity,
  ChatProfile,
  DmThread,
  TripChannel,
} from '../../data/chatTypes';
import { chatRepo, subscribeChat } from '../../lib/chat/repository';
import { tripChatTitle } from '../../lib/trips/dates';
import { Avatar } from '../common/Avatar';
import { PHONE_SAFE_INSETS, PHONE_WIDTH } from '../layout/PhoneShell';
import { TourTarget } from '../onboarding/TourTarget';

const DRAWER_WIDTH = Math.round(PHONE_WIDTH * 0.68);

interface ChannelSidebarProps {
  open: boolean;
  communities: ChatCommunity[];
  activeCommunityId: string | null;
  activeChannelSlug: ChannelSlug;
  activeTripChannelId?: string | null;
  onClose: () => void;
  onSelectChannel: (communityId: string, slug: ChannelSlug) => void;
  onSelectTripChannel?: (channel: TripChannel) => void;
  onOpenDm: (userId: string) => void;
}

export function ChannelSidebar({
  open,
  communities,
  activeCommunityId,
  activeChannelSlug,
  activeTripChannelId,
  onClose,
  onSelectChannel,
  onSelectTripChannel,
  onOpenDm,
}: ChannelSidebarProps) {
  const x = useSharedValue(-DRAWER_WIDTH);
  const insets = useSafeAreaInsets();
  const topPad =
    (insets.top > 0 ? insets.top : Platform.OS === 'web' ? PHONE_SAFE_INSETS.top : 12) +
    8;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ChatProfile[]>([]);
  const [threads, setThreads] = useState<DmThread[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ChatProfile>>({});
  const [tripChannels, setTripChannels] = useState<TripChannel[]>([]);
  const [keyboardPad, setKeyboardPad] = useState(0);
  const [loadingInbox, setLoadingInbox] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKeyboardPad(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardPad(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    x.value = withTiming(open ? 0 : -DRAWER_WIDTH, { duration: 220 });
  }, [open, x]);

  // Prefetch inbox even when closed so opening the drawer is instant
  useEffect(() => {
    let cancelled = false;
    const load = async (showSpinner: boolean) => {
      if (showSpinner) setLoadingInbox(true);
      try {
        const [list, trips] = await Promise.all([
          chatRepo.listDmThreads(),
          chatRepo.listMyTripChannels(),
        ]);
        const map: Record<string, ChatProfile> = {};
        const missing: string[] = [];
        for (const t of list) {
          if (t.otherProfile) {
            map[t.otherUserId] = t.otherProfile;
          } else {
            missing.push(t.otherUserId);
          }
        }
        // Parallel profile fetch only for threads missing embedded profiles
        if (missing.length) {
          const fetched = await Promise.all(
            missing.map((id) => chatRepo.getProfile(id)),
          );
          fetched.forEach((p, i) => {
            if (p) map[missing[i]] = p;
          });
        }
        if (!cancelled) {
          setThreads(list);
          setProfiles(map);
          setTripChannels(trips);
        }
      } finally {
        if (!cancelled && showSpinner) setLoadingInbox(false);
      }
    };
    void load(false);
    // Chat notify: refresh DMs only (debounced + repo TTL cache).
    let debounceT: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeChat(() => {
      if (debounceT) clearTimeout(debounceT);
      debounceT = setTimeout(() => {
        void (async () => {
          try {
            const list = await chatRepo.listDmThreads();
            if (!cancelled) setThreads(list);
          } catch {
            // ignore transient
          }
        })();
      }, 900);
    });
    return () => {
      cancelled = true;
      if (debounceT) clearTimeout(debounceT);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    // Soft refresh when drawer opens (cached rows already visible)
    let cancelled = false;
    (async () => {
      if (!threads.length) setLoadingInbox(true);
      try {
        const list = await chatRepo.listDmThreads();
        const map: Record<string, ChatProfile> = { ...profiles };
        const missing: string[] = [];
        for (const t of list) {
          if (t.otherProfile) map[t.otherUserId] = t.otherProfile;
          else if (!map[t.otherUserId]) missing.push(t.otherUserId);
        }
        if (missing.length) {
          const fetched = await Promise.all(
            missing.map((id) => chatRepo.getProfile(id)),
          );
          fetched.forEach((p, i) => {
            if (p) map[missing[i]] = p;
          });
        }
        const trips = await chatRepo.listMyTripChannels();
        if (!cancelled) {
          setThreads(list);
          setProfiles(map);
          setTripChannels(trips);
        }
      } finally {
        if (!cancelled) setLoadingInbox(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      const found = await chatRepo.searchUsers(query);
      if (!cancelled) setResults(found);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));

  return (
    <View
      style={[styles.overlay, !open && styles.overlayHidden]}
      pointerEvents={open ? 'auto' : 'none'}
    >
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.drawer, drawerStyle, { paddingTop: topPad }]}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={0}
        >
        <ScrollView
          contentContainerStyle={{ paddingBottom: 40 + keyboardPad }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <TourTarget id="chat.sidebarHeader" pad={8} key={open ? 'open' : 'closed'}>
            <View>
              <Text style={styles.sectionTitle}>Channels</Text>
              {communities.map((c) => {
                const isOpen = expanded[c.id] ?? true;
                return (
                  <View key={c.id} style={styles.communityBlock}>
                    <Pressable
                      style={styles.communityHeader}
                      onPress={() =>
                        setExpanded((e) => ({ ...e, [c.id]: !isOpen }))
                      }
                    >
                      <Ionicons
                        name={isOpen ? 'chevron-down' : 'chevron-forward'}
                        size={16}
                        color={colors.textMuted}
                      />
                      <View style={[styles.dot, { backgroundColor: c.accent }]} />
                      <Text style={styles.communityName} numberOfLines={1}>
                        {c.name}
                      </Text>
                    </Pressable>
                    {isOpen
                      ? (
                          ['general', 'introductions', 'trips', 'roommates'] as ChannelSlug[]
                        ).map((slug) => {
                          const active =
                            activeCommunityId === c.id &&
                            activeChannelSlug === slug;
                          return (
                            <Pressable
                              key={slug}
                              style={[
                                styles.channelRow,
                                active && styles.channelActive,
                              ]}
                              onPress={() => onSelectChannel(c.id, slug)}
                            >
                              <Text style={styles.hash}>#</Text>
                              <Text
                                style={[
                                  styles.channelName,
                                  active && styles.channelNameActive,
                                ]}
                              >
                                {slug.charAt(0).toUpperCase() + slug.slice(1)}
                              </Text>
                            </Pressable>
                          );
                        })
                      : null}
                  </View>
                );
              })}
            </View>
          </TourTarget>

          {tripChannels.length > 0 ? (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 20 }]}>Trips</Text>
              {tripChannels.map((ch) => {
                const active = activeTripChannelId === ch.id;
                return (
                  <Pressable
                    key={ch.id}
                    style={[styles.channelRow, active && styles.channelActive]}
                    onPress={() => onSelectTripChannel?.(ch)}
                  >
                    <Ionicons
                      name="airplane"
                      size={14}
                      color={active ? colors.programBlue : colors.openJoin}
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.channelName,
                        active && styles.channelNameActive,
                      ]}
                      numberOfLines={1}
                    >
                      {ch.name ||
                        tripChatTitle(ch.destinationCity, ch.destinationCountry)}
                    </Text>
                  </Pressable>
                );
              })}
            </>
          ) : null}

          <Text style={[styles.sectionTitle, { marginTop: 20 }]}>AirMail</Text>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search people"
              placeholderTextColor={colors.textMuted}
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
            />
          </View>
          {query.trim()
            ? results.length === 0
              ? (
                  <Text style={styles.emptyAirMail}>No people found</Text>
                )
              : results.map((u) => (
                <Pressable
                  key={u.id}
                  style={styles.dmRow}
                  onPress={() => onOpenDm(u.id)}
                >
                  <Avatar source={u.avatar} name={u.fullName} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dmName} numberOfLines={1}>
                      {u.fullName}
                    </Text>
                    <Text style={styles.dmPreview} numberOfLines={1}>
                      Tap to message
                    </Text>
                  </View>
                </Pressable>
              ))
            : loadingInbox && threads.length === 0
              ? (
                  <View style={styles.inboxLoading}>
                    <ActivityIndicator color={colors.programBlue} />
                  </View>
                )
              : threads.length === 0
              ? (
                  <Text style={styles.emptyAirMail}>
                    No conversations yet — search someone to start AirMail.
                  </Text>
                )
              : threads.map((t) => {
                const u =
                  profiles[t.otherUserId] ??
                  t.otherProfile ?? {
                    id: t.otherUserId,
                    firstName: '',
                    lastName: '',
                    fullName: 'Traveler',
                    avatar: '',
                    homeUniversity: '',
                    studyAbroadProgram: '',
                    homeAccent: '#175864',
                    abroadAccent: '#E8A838',
                  };
                const unread = (t.unreadCount ?? 0) > 0;
                const preview =
                  (t.lastPreview || '').trim() || 'Tap to open conversation';
                return (
                  <Pressable
                    key={t.id}
                    style={styles.dmRow}
                    onPress={() => onOpenDm(u.id)}
                  >
                    <View>
                      <Avatar
                        source={u.avatar}
                        name={u.fullName}
                        size={36}
                      />
                      {unread ? <View style={styles.dmUnreadDot} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.dmName, unread && styles.dmNameUnread]}
                        numberOfLines={1}
                      >
                        {u.fullName || 'Traveler'}
                      </Text>
                      <Text
                        style={[
                          styles.dmPreview,
                          unread && styles.dmPreviewUnread,
                        ]}
                        numberOfLines={1}
                      >
                        {preview}
                      </Text>
                    </View>
                    {unread ? (
                      <View style={styles.dmUnreadCount}>
                        <Text style={styles.dmUnreadCountText}>
                          {(t.unreadCount ?? 0) > 99
                            ? '99+'
                            : String(t.unreadCount)}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
        </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </View>
  );
}

export { DRAWER_WIDTH };

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
    flexDirection: 'row',
  },
  overlayHidden: { opacity: 0 },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  drawer: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    backgroundColor: '#F7F7F8',
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 4, height: 0 },
    elevation: 16,
  },
  sectionTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.textMuted,
    letterSpacing: 0.6,
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  communityBlock: { marginBottom: 12 },
  communityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  communityName: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.black,
    flex: 1,
  },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingLeft: 22,
    borderRadius: 8,
  },
  channelActive: { backgroundColor: 'rgba(0,0,0,0.06)' },
  hash: { color: colors.textMuted, marginRight: 6, fontSize: 15 },
  channelName: { fontSize: 15, color: '#333' },
  channelNameActive: { fontFamily: fonts.bold, color: colors.black },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.black, padding: 0 },
  dmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  dmName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.black,
    flexShrink: 1,
  },
  dmNameUnread: { fontFamily: fonts.extraBold },
  dmPreview: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  dmPreviewUnread: { color: colors.black, fontFamily: fonts.bold },
  dmUnreadDot: {
    position: 'absolute',
    right: -1,
    top: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E53935',
    borderWidth: 1.5,
    borderColor: '#F7F7F8',
  },
  dmUnreadCount: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: '#E53935',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dmUnreadCountText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: fonts.extraBold,
  },
  inboxLoading: { paddingVertical: 16, alignItems: 'center' },
  emptyAirMail: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    paddingVertical: 12,
    paddingHorizontal: 4,
    lineHeight: 18,
  },
});
