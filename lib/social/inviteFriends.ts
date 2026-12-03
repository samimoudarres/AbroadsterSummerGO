/**
 * Shared invite copy for the welcome notification + share sheet.
 */
import { Share, Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { APP_STORE_URL } from '../trips/inviteLinks';
import { trackCoreFourInviteEvent } from './coreFourInvite';

export const INVITE_FRIENDS_KIND = 'invite_friends';

export const INVITE_SHARE_MESSAGE =
  `Let’s make our next trip on Abroadster! Sign up and check out my profile! ${APP_STORE_URL}`;

export function inviteNotificationSeed(userId: string) {
  return {
    user_id: userId,
    kind: INVITE_FRIENDS_KIND,
    title: 'Invite your friends',
    body: 'Create your first trip and bring your people onto Abroadster.',
    data: {
      action: 'invite_friends',
      appStoreUrl: APP_STORE_URL,
    },
  };
}

export function coreFourShareMessage(city: string, inviteCode?: string | null): string {
  const c = (city || '').trim() || 'your city';
  const code = (inviteCode || '').trim();
  if (code) {
    return `Be the Core Four of ${c} with me on Abroadster! Download the app and use my invite code ${code.toUpperCase()} when you join: ${APP_STORE_URL}`;
  }
  return `Be the Core Four of ${c} with me on Abroadster — download and join: ${APP_STORE_URL}`;
}

export function resolveInviteShareMessage(data?: Record<string, unknown> | null): string {
  const fromData =
    typeof data?.shareMessage === 'string' ? data.shareMessage.trim() : '';
  if (fromData) return fromData;
  const city = typeof data?.city === 'string' ? data.city.trim() : '';
  const code =
    typeof data?.inviteCode === 'string'
      ? data.inviteCode
      : typeof data?.invite_code === 'string'
        ? data.invite_code
        : null;
  if (data?.campaign === 'core_four_invite' && city) {
    return coreFourShareMessage(city, code);
  }
  return INVITE_SHARE_MESSAGE;
}

function isCoreFourData(data?: Record<string, unknown> | null): boolean {
  return data?.campaign === 'core_four_invite';
}

/**
 * Copy link + open the native iOS/Android share sheet.
 * Tracks Core Four share outcomes when applicable.
 */
export async function presentInviteShare(opts?: {
  message?: string;
  title?: string;
  data?: Record<string, unknown> | null;
  source?: string;
}): Promise<void> {
  const message = (opts?.message || INVITE_SHARE_MESSAGE).trim();
  const title = opts?.title || 'Invite friends to Abroadster';
  const data = opts?.data ?? null;
  const coreFour = isCoreFourData(data);

  try {
    await Clipboard.setStringAsync(message);
    if (coreFour) {
      void trackCoreFourInviteEvent('link_copied', {
        source: opts?.source ?? 'share_sheet',
        city: data?.city,
      });
    }
  } catch {
    // still try share sheet
  }

  if (coreFour) {
    void trackCoreFourInviteEvent('share_sheet_opened', {
      source: opts?.source ?? 'share_sheet',
      city: data?.city,
    });
  }

  try {
    const result = await Share.share(
      Platform.OS === 'ios' ? { message, title } : { message, title },
    );
    if (coreFour) {
      if (result.action === Share.sharedAction) {
        void trackCoreFourInviteEvent('share_completed', {
          source: opts?.source ?? 'share_sheet',
          activityType: result.activityType ?? null,
          city: data?.city,
        });
      } else if (result.action === Share.dismissedAction) {
        void trackCoreFourInviteEvent('share_dismissed', {
          source: opts?.source ?? 'share_sheet',
          city: data?.city,
        });
      }
    }
    if (
      result.action === Share.dismissedAction &&
      !(await Clipboard.getStringAsync())
    ) {
      await Clipboard.setStringAsync(message);
    }
  } catch {
    try {
      await Clipboard.setStringAsync(message);
      if (coreFour) {
        void trackCoreFourInviteEvent('link_copied', {
          source: opts?.source ?? 'share_fallback',
          city: data?.city,
        });
      }
    } catch {
      // ignore
    }
    Alert.alert('Copied', 'Invite link copied to your clipboard.');
  }
}

/**
 * Intermediate popup: explain, then Copy link or open native share overlay.
 */
export function promptInviteShare(opts?: {
  city?: string | null;
  message?: string | null;
  headline?: string | null;
  body?: string | null;
  data?: Record<string, unknown> | null;
  source?: string;
}): void {
  const data = {
    campaign: 'core_four_invite',
    ...(opts?.data ?? {}),
    ...(opts?.city ? { city: opts.city } : {}),
  } as Record<string, unknown>;
  const city = (opts?.city || (typeof data.city === 'string' ? data.city : '') || '').trim();
  const message =
    (opts?.message || '').trim() ||
    resolveInviteShareMessage(data);
  const headline =
    (opts?.headline || '').trim() ||
    (city ? `Share Abroadster in ${city}` : 'Share Abroadster with friends');
  const body =
    (opts?.body || '').trim() ||
    (city
      ? `Invite 3 friends in ${city}. Copy the link or open the share sheet to send it any way you want.`
      : 'Invite your friends. Copy the link or open the share sheet to send it any way you want.');

  void trackCoreFourInviteEvent('share_prompt_shown', {
    source: opts?.source ?? 'prompt',
    city: city || null,
  });

  Alert.alert(headline, body, [
    { text: 'Not now', style: 'cancel' },
    {
      text: 'Copy link',
      onPress: () => {
        void Clipboard.setStringAsync(message)
          .then(() => {
            void trackCoreFourInviteEvent('link_copied', {
              source: opts?.source ?? 'prompt_copy',
              city: city || null,
            });
            Alert.alert('Copied', 'Invite link copied to your clipboard.');
          })
          .catch(() => {});
      },
    },
    {
      text: 'Share',
      onPress: () => {
        void presentInviteShare({
          message,
          title: headline,
          data,
          source: opts?.source ?? 'prompt_share',
        });
      },
    },
  ]);
}
