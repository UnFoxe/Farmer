export function createOrdersUI({
  dialog,
  backdrop,
  cardsElement,
  getOrders,
  getWarehouseCount,
  resources,
  getPlayerLevel,
  onAccept,
  onDeliver,
}) {
  const closeButton = dialog.querySelector('#close-orders');

  function render() {
    cardsElement.replaceChildren();

    getOrders().forEach((order, index) => {
      const card = document.createElement('article');
      card.className = `order-card${order.accepted ? ' accepted' : ''}`;

      const heading = document.createElement('div');
      heading.className = 'order-card-heading';
      const title = document.createElement('h2');
      title.textContent = `Заказ ${index + 1}`;
      const level = document.createElement('span');
      level.className = 'order-level';
      level.textContent = `Доступно · ур. ${getPlayerLevel()}`;
      heading.append(title, level);

      const requirements = document.createElement('div');
      requirements.className = 'order-requirements';
      order.items.forEach((required) => {
        const resource = resources[required.resourceName];
        const count = getWarehouseCount(required.resourceName);
        const item = document.createElement('div');
        item.className = `order-requirement${order.accepted && count < required.count ? ' insufficient' : ''}`;

        const image = document.createElement('img');
        image.className = 'order-resource-image';
        image.src = resource.image;
        image.alt = '';

        const name = document.createElement('span');
        name.className = 'order-resource-name';
        name.textContent = resource.name;

        const amount = document.createElement('span');
        amount.className = 'order-resource-count';
        amount.textContent = order.accepted ? `${count} / ${required.count}` : `× ${required.count}`;
        item.append(image, name, amount);
        requirements.append(item);
      });

      const rewards = document.createElement('div');
      rewards.className = 'order-rewards';
      rewards.innerHTML = `
        <span><b>+${order.rewardMoney}</b> ₽</span>
        <span><b>+${order.rewardExperience}</b> ★ опыта</span>
      `;

      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'order-action';
      if (!order.accepted) {
        action.textContent = 'Принять заказ';
        action.addEventListener('click', () => onAccept(order.id));
      } else {
        const canDeliver = order.items.every((item) => (
          getWarehouseCount(item.resourceName) >= item.count
        ));
        action.textContent = canDeliver ? 'Сдать заказ' : 'Соберите ресурсы';
        action.disabled = !canDeliver;
        action.addEventListener('click', () => onDeliver(order.id));
      }

      card.append(heading, requirements, rewards, action);
      cardsElement.append(card);
    });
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
    isOpen: () => dialog.open,
  };
}
