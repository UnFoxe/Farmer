export function createOrdersUI({
  dialog,
  backdrop,
  cardsElement,
  getOrders,
  getWarehouseCount,
  resources,
  getPlayerLevel,
  getBoardRefreshAt,
  onDeliver,
}) {
  const closeButton = dialog.querySelector('#close-orders');
  const refreshTimer = dialog.querySelector('#orders-refresh-timer');

  function formatRemainingTime(timestamp) {
    const remaining = Math.max(0, timestamp - Date.now());
    const totalSeconds = Math.ceil(remaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function updateTimers() {
    if (refreshTimer) {
      refreshTimer.textContent = formatRemainingTime(getBoardRefreshAt());
    }
    dialog.querySelectorAll('[data-order-deadline]').forEach((timer) => {
      timer.textContent = formatRemainingTime(Number(timer.dataset.orderDeadline));
    });
  }

  function render() {
    cardsElement.replaceChildren();

    getOrders().forEach((order, index) => {
      const card = document.createElement('article');
      card.className = `order-card${order.urgent ? ' urgent' : ''}`;

      const heading = document.createElement('div');
      heading.className = 'order-card-heading';
      const title = document.createElement('h2');
      const level = document.createElement('span');
      level.className = 'order-level';

      if (order.cooldownUntil) {
        card.classList.add('cooldown');
        title.textContent = 'Заказ сдан';
        level.classList.add('order-cooldown-timer');
        level.textContent = 'Новый заказ через ';
        const timer = document.createElement('span');
        timer.dataset.orderDeadline = String(order.cooldownUntil);
        level.append(timer);
        heading.append(title, level);
        card.append(heading);
        cardsElement.append(card);
        return;
      }

      title.textContent = order.urgent ? 'Срочный заказ' : `Заказ ${index + 1}`;
      if (order.urgent) {
        level.classList.add('order-urgent-timer');
        level.textContent = 'Срочный · осталось ';
        const timer = document.createElement('span');
        timer.dataset.orderDeadline = String(order.expiresAt);
        level.append(timer);
      } else {
        level.textContent = `Доступно · ур. ${getPlayerLevel()}`;
      }
      heading.append(title, level);

      const requirements = document.createElement('div');
      requirements.className = 'order-requirements';
      order.items.forEach((required) => {
        const resource = resources[required.resourceName];
        const count = getWarehouseCount(required.resourceName);
        const item = document.createElement('div');
        item.className = `order-requirement${count < required.count ? ' insufficient' : ''}`;

        const image = document.createElement('img');
        image.className = 'order-resource-image';
        image.src = resource.image;
        image.alt = '';

        const name = document.createElement('span');
        name.className = 'order-resource-name';
        name.textContent = resource.name;

        const amount = document.createElement('span');
        amount.className = 'order-resource-count';
        amount.textContent = `${count} / ${required.count}`;
        item.append(image, name, amount);
        requirements.append(item);
      });

      const rewards = document.createElement('div');
      rewards.className = 'order-rewards';
      [
        {
          iconClass: 'coin-icon',
          icon: '₽',
          label: 'Монеты',
          amount: order.rewardMoney,
        },
        {
          iconClass: 'order-reward-xp-icon',
          icon: '★',
          label: 'Опыт',
          amount: order.rewardExperience,
        },
      ].forEach((reward) => {
        const rewardCard = document.createElement('div');
        rewardCard.className = 'order-reward';
        rewardCard.setAttribute('role', 'group');
        rewardCard.setAttribute('aria-label', `${reward.label}: ${reward.amount}`);

        const icon = document.createElement('span');
        icon.className = `order-reward-icon ${reward.iconClass}`;
        icon.textContent = reward.icon;
        icon.setAttribute('aria-hidden', 'true');

        const amount = document.createElement('b');
        amount.className = 'order-reward-value';
        amount.textContent = String(reward.amount);

        rewardCard.append(icon, amount);
        rewards.append(rewardCard);
      });

      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'order-action';
      const canDeliver = order.items.every((item) => (
        getWarehouseCount(item.resourceName) >= item.count
      ));
      action.textContent = canDeliver ? 'Сдать заказ' : 'Соберите ресурсы';
      action.disabled = !canDeliver;
      action.addEventListener('click', () => onDeliver(order.id));

      card.append(heading, requirements, rewards, action);
      cardsElement.append(card);
    });
    updateTimers();
  }

  function open() {
    render();
    dialog.show();
    backdrop.classList.add('visible');
  }

  function close() {
    if (dialog.open) {
      dialog.close();
    }
    backdrop.classList.remove('visible');
  }

  function toggle() {
    if (dialog.open) {
      close();
    } else {
      open();
    }
  }

  closeButton.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      close();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (!dialog.open) {
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
  }, true);

  return {
    open,
    close,
    toggle,
    render,
    updateTimers,
    isOpen: () => dialog.open,
  };
}
