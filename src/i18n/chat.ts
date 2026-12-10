export const chatCopy = {
  ua: {
    title: 'Глобальний чат', intro: 'Спілкуйся з гравцями Lunarix. Не публікуй особисті дані.',
    login: 'Увійти для спілкування', demo: 'Демо: повідомлення лише в цій вкладці. Це не живий чат.',
    empty: 'Поки порожньо. Почни розмову!', label: 'Повідомлення', send: 'Надіслати', refresh: 'Оновити', loading: 'Завантаження…',
    hint: 'До 500 символів • останні 100 повідомлень • оновлення кожні 8 с', retry: 'Текст збережено. Повтори надсилання; дубль не створиться.',
    backend_pending: 'Чат ще не підключено: безпечний бекенд очікує окремого погодження.',
    not_authenticated: 'Увійди знову.', second_factor_required: 'Підтвердь другий фактор у кабінеті.', profile_required: 'Спочатку встанови ім’я у профілі.',
    invalid_message: 'Введи 1–500 символів без керівних кодів.', rate_limited: 'Зачекай трохи перед наступним повідомленням.', nonce_conflict: 'Цю спробу вже використано. Зміни текст.', generic: 'Не вдалося зв’язатися з чатом. Спробуй ще раз.',
  },
  en: {
    title: 'Global chat', intro: 'Talk with Lunarix players. Keep personal information private.',
    login: 'Sign in to chat', demo: 'Demo: messages stay in this tab only. This is not live chat.',
    empty: 'No messages yet. Start a conversation!', label: 'Message', send: 'Send', refresh: 'Refresh', loading: 'Loading…',
    hint: 'Up to 500 characters • latest 100 messages • refreshes every 8 s', retry: 'Text saved. Retry sending; it will not create a duplicate.',
    backend_pending: 'Chat is not connected yet: the secure backend needs separate approval.',
    not_authenticated: 'Please sign in again.', second_factor_required: 'Complete your second factor in your account.', profile_required: 'Set a profile username first.',
    invalid_message: 'Enter 1–500 characters without control codes.', rate_limited: 'Wait a moment before sending again.', nonce_conflict: 'This attempt was already used. Edit the text.', generic: 'Could not reach chat. Please try again.',
  },
  ru: {
    title: 'Глобальный чат', intro: 'Общайся с игроками Lunarix. Не публикуй личные данные.',
    login: 'Войти для общения', demo: 'Демо: сообщения только в этой вкладке. Это не живой чат.',
    empty: 'Пока пусто. Начни разговор!', label: 'Сообщение', send: 'Отправить', refresh: 'Обновить', loading: 'Загрузка…',
    hint: 'До 500 символов • последние 100 сообщений • обновление каждые 8 с', retry: 'Текст сохранён. Повтори отправку; дубль не создастся.',
    backend_pending: 'Чат ещё не подключён: безопасный бэкенд ждёт отдельного согласования.',
    not_authenticated: 'Войди снова.', second_factor_required: 'Подтверди второй фактор в кабинете.', profile_required: 'Сначала установи имя в профиле.',
    invalid_message: 'Введи 1–500 символов без управляющих кодов.', rate_limited: 'Подожди немного перед следующим сообщением.', nonce_conflict: 'Эта попытка уже использована. Измени текст.', generic: 'Не удалось связаться с чатом. Попробуй снова.',
  },
} as const
