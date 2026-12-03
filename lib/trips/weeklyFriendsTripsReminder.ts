import { Platform } from 'react-native';
import { ensureNotificationPermission } from './push';

/** Stable id so we can cancel/reschedule without stacking duplicates. */
export const WEEKLY_FRIENDS_TRIPS_NOTIF_ID = 'abroadster-weekly-friends-trips';

export async function cancelWeeklyFriendsTripsReminder(): Promise<void> {
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelScheduledNotificationAsync(
      WEEKLY_FRIENDS_TRIPS_NOTIF_ID,
    );
  } catch {
    // may not exist yet
  }
}

/**
 * Schedule a repeating local notification every Monday at 12:00 device-local time.
 * Tap opens Trips → this weekend’s friend trips (see notificationRouting).
 * On-device only — no Node cron / server scheduler required.
 *
 * Only schedules when the user is currently in their study-abroad semester
 * (or has no semester set). Future terms like Spring 2027 stay cancelled until
 * that window starts; opening the app after the semester begins re-arms it.
 */
export async function ensureWeeklyFriendsTripsReminder(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    // Always clear first so ineligible users don't keep an old schedule.
    await cancelWeeklyFriendsTripsReminder();

    const { initChat, chatRepo } = await import('../chat/repository');
    await initChat();
    const me = await chatRepo.getMe();
    const { isStudyingAbroadNow } = await import('../semesters');
    if (!isStudyingAbroadNow(me.semester ?? null)) {
      return;
    }

    const ok = await ensureNotificationPermission();
    if (!ok) return;
    const Notifications = await import('expo-notifications');

    await Notifications.scheduleNotificationAsync({
      identifier: WEEKLY_FRIENDS_TRIPS_NOTIF_ID,
      content: {
        title: 'Where’s everyone going?',
        body: 'See where your friends are traveling this weekend',
        data: {
          kind: 'friends_weekend_trips',
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        // Expo: 1 = Sunday … 2 = Monday
        weekday: 2,
        hour: 12,
        minute: 0,
      },
    });
  } catch {
    // Permission / OS scheduling failures should never block the app.
  }
}
