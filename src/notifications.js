const DISPLAY_DURATION_MS = 10000;
const EXIT_DURATION_MS = 220;

export function createNotificationCenter() {
  const container = document.createElement('div');
  container.className = 'notification-center';
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'Уведомления');
  document.body.append(container);
  const stackedNotifications = new Map();

  function show({
    title,
    message,
    detail = '',
    image = '',
    icon = '',
    stack = null,
  }) {
    if (stack) {
      const existing = stackedNotifications.get(stack.key);
      if (existing) {
        existing.count += 1;
        const stackedContent = stack.format(existing.count);
        existing.messageElement.textContent = stackedContent.message;
        existing.detailElement.textContent = stackedContent.detail;
        scheduleRemoval(existing);
        return;
      }
    }

    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.setAttribute('role', 'status');
    notification.setAttribute('aria-live', 'polite');

    const iconElement = document.createElement('div');
    iconElement.className = 'notification-icon';
    iconElement.setAttribute('aria-hidden', 'true');
    if (image) {
      const imageElement = document.createElement('img');
      imageElement.src = image;
      imageElement.alt = '';
      iconElement.append(imageElement);
    } else {
      iconElement.textContent = icon || '✓';
    }

    const content = document.createElement('div');
    content.className = 'notification-content';

    const stackContent = stack ? stack.format(1) : null;
    const titleElement = document.createElement('div');
    titleElement.className = 'notification-title';
    titleElement.textContent = title;

    const messageElement = document.createElement('div');
    messageElement.className = 'notification-message';
    messageElement.textContent = stackContent?.message ?? message;

    content.append(titleElement, messageElement);
    let detailElement = null;
    const displayedDetail = stackContent?.detail ?? detail;
    if (displayedDetail) {
      detailElement = document.createElement('div');
      detailElement.className = 'notification-detail';
      detailElement.textContent = displayedDetail;
      content.append(detailElement);
    }

    const timer = document.createElement('div');
    timer.className = 'notification-timer';
    timer.setAttribute('aria-hidden', 'true');
    notification.append(iconElement, content, timer);
    container.append(notification);

    const notificationState = {
      count: 1,
      detailElement,
      messageElement,
      notification,
      stack,
      timer,
      timeoutId: null,
      exitTimeoutId: null,
    };
    if (stack) {
      stackedNotifications.set(stack.key, notificationState);
    }
    scheduleRemoval(notificationState);
  }

  function scheduleRemoval(state) {
    window.clearTimeout(state.timeoutId);
    window.clearTimeout(state.exitTimeoutId);
    state.notification.classList.remove('notification-leaving');
    state.timer.style.animation = 'none';
    state.timer.offsetHeight;
    state.timer.style.animation = '';

    state.timeoutId = window.setTimeout(() => {
      state.notification.classList.add('notification-leaving');
      state.exitTimeoutId = window.setTimeout(() => {
        state.notification.remove();
        if (state.stack && stackedNotifications.get(state.stack.key) === state) {
          stackedNotifications.delete(state.stack.key);
        }
      }, EXIT_DURATION_MS);
    }, DISPLAY_DURATION_MS);
  }

  return { show };
}
