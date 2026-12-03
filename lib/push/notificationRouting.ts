import { Platform } from 'react-native';
import type { NotificationNav } from '../../components/home/NotificationsScreen';
import {
  bootstrapNotificationOpens,
  peekPendingNotificationNav,
  startNotificationOpenListener,
  subscribeNotificationNav,
} from './notificationOpen';

export { notificationDataToNav } from './notificationNavMap';

type NavHandler = (nav: NotificationNav) => void;

/**
 * Listen for notification taps (foreground / background / cold start).
 * Uses a module-level pending queue so lazy AppShell / StrictMode remounts
 * still receive the navigation after mount.
 */
export function startNotificationResponseRouting(
  onNavigate: NavHandler,
): () => void {
  if (Platform.OS === 'web') return () => {};

  void bootstrapNotificationOpens();
  const stopListener = startNotificationOpenListener();

  const deliver = (nav: NotificationNav) => {
    try {
      onNavigate(nav);
    } catch {
      // ignore
    }
  };

  const unsub = subscribeNotificationNav(deliver);

  // Late flushes — AppShell may mount after the OS response was captured.
  const t1 = setTimeout(() => {
    const pending = peekPendingNotificationNav();
    if (pending) deliver(pending);
  }, 350);
  const t2 = setTimeout(() => {
    const pending = peekPendingNotificationNav();
    if (pending) deliver(pending);
  }, 1200);
  const t3 = setTimeout(() => {
    const pending = peekPendingNotificationNav();
    if (pending) deliver(pending);
  }, 2500);

  return () => {
    unsub();
    stopListener();
    clearTimeout(t1);
    clearTimeout(t2);
    clearTimeout(t3);
  };
}
