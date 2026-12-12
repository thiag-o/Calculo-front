// Vertical "notifications" (ADR 0003).
// Bell: alerts, executions with errors and pending approvals.
// This file is the vertical's public interface; the rest of the folder is private.

// The bell (E7-27), placed by the module in the shell content bar and at the end of the embedded tab row. The links
// leave through the navigation callbacks, so this vertical does not import module/.
export { NotificationBell } from './NotificationBell';
export type { NotificationBellProps } from './NotificationBell';

// Opens the bell of the same module from another screen (the **Ver todos** of "Precisa de você", E11-25).
export { useOpenNotificationBell } from './openBell';

// The cache keys of the alerts (`['notifications', …]`) and the refresh interval.
export { NEEDS_ACTION_KEY, NOTIFICATIONS_KEY, NOTIFICATION_LIST_KEY, NOTIFICATIONS_REFRESH_MS } from './queries';

// The alerts still waiting for the person (`needs_action=true`) and marking one read, for "Precisa de você" of the Início
// (E11-25), with the dot of each kind, where an alert leads and the action of each pending kind.
export { useMarkNotificationRead, useNeedsActionNotifications, useOlderNeedsAction } from './queries';
export type { Notification, NotificationList, OlderSearchOutcome } from './queries';
export { KIND_TONE, alertDestination, needsActionLabel } from './presentation';
export type { AlertDestination } from './presentation';
