import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts } from '../../constants/theme';
import type { ChatProfile } from '../../data/chatTypes';
import { chatRepo, isOwnSender } from '../../lib/chat/repository';
import { Avatar } from '../common/Avatar';

interface MembersSheetProps {
  visible: boolean;
  title: string;
  communityId: string | null;
  memberIds?: string[];
  onClose: () => void;
  onSelectUser: (user: ChatProfile) => void;
}

export function MembersSheet({
  visible,
  title,
  communityId,
  memberIds,
  onClose,
  onSelectUser,
}: MembersSheetProps) {
  const [members, setMembers] = useState<ChatProfile[]>([]);
  const [friendMap, setFriendMap] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [meId, setMeId] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const me = await chatRepo.getMe();
        let list: ChatProfile[] = [];
        if (memberIds) {
          const profiles = await Promise.all(
            memberIds.map((id) => chatRepo.getProfile(id)),
          );
          list = profiles.filter(Boolean) as ChatProfile[];
        } else if (communityId) {
          list = await chatRepo.getCommunityMembers(communityId);
        }
        const flags: Record<string, boolean> = {};
        await Promise.all(
          list.map(async (u) => {
            flags[u.id] = await chatRepo.isFriend(u.id);
          }),
        );
        if (!cancelled) {
          setMeId(me.id);
          setMembers(list);
          setFriendMap(flags);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, communityId, memberIds]);

  if (!visible) return null;

  const countLabel =
    !loading && members.length > 0 ? ` · ${members.length}` : '';

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
            {countLabel}
          </Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </Pressable>
        </View>
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.brandTeal} />
          </View>
        ) : (
          <ScrollView style={{ maxHeight: 420 }}>
            {members.length === 0 ? (
              <Text style={styles.empty}>No members yet.</Text>
            ) : (
              members.map((user) => {
                const isMe = isOwnSender(user.id, meId);
                const isFriend = Boolean(friendMap[user.id]);
                return (
                  <View key={user.id} style={styles.row}>
                    <Pressable
                      style={styles.userHit}
                      onPress={() => onSelectUser(user)}
                    >
                      <Avatar
                        source={user.avatar}
                        name={user.fullName}
                        size={44}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.name} numberOfLines={1}>
                          {user.fullName}
                          {isMe ? ' (you)' : ''}
                        </Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          {[user.homeUniversity, user.studyAbroadProgram]
                            .filter(Boolean)
                            .join(' · ') || 'Abroadster'}
                        </Text>
                      </View>
                    </Pressable>
                    {!isMe && !isFriend ? (
                      <Pressable
                        style={styles.addBtn}
                        disabled={busyId === user.id}
                        onPress={() => {
                          void (async () => {
                            setBusyId(user.id);
                            try {
                              await chatRepo.addFriend(user.id);
                              setFriendMap((m) => ({
                                ...m,
                                [user.id]: true,
                              }));
                            } finally {
                              setBusyId(null);
                            }
                          })();
                        }}
                      >
                        <Text style={styles.addText}>Add friend</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 92,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D0D0D0',
    marginTop: 8,
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    gap: 12,
  },
  title: { flex: 1, fontFamily: fonts.extraBold, fontSize: 18 },
  loading: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 28,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  userHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.black },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  addBtn: {
    backgroundColor: colors.programBlue,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addText: { color: colors.white, fontFamily: fonts.bold, fontSize: 12 },
});
