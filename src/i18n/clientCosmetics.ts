import type { Lang } from './dict'
const en = {
  lead: 'Browse real models and textures bundled with the client. This public preview does not grant ownership or equip anything.',
  choose: 'Client cosmetic', preview: 'Client item preview', loading: 'Loading client model…', ready: 'Client model ready',
  error: '3D rendering is unavailable here. The real texture is shown below instead.',
  static: 'Static item-only preview, first animation frame. No in-game physics, animation or player attachment parity.',
  rotate: 'Rotate client item', reset: 'Reset item rotation',
  empty: 'No approved, complete assets of this type are available in this snapshot.',
  excluded: 'Items with explicit third-party author credits and incomplete model/texture pairs are excluded.',
}
type Copy = Record<keyof typeof en, string>
const ua: Copy = {
  lead: 'Переглядай справжні моделі й текстури з клієнта. Це публічне прев’ю не видає прав власності й нічого не вдягає.',
  choose: 'Косметика клієнта', preview: 'Прев’ю речі з клієнта', loading: 'Завантажуємо модель клієнта…', ready: 'Модель клієнта готова',
  error: '3D-рендер тут недоступний. Натомість нижче показана справжня текстура.',
  static: 'Статичне прев’ю окремої речі, перший кадр анімації. Без відповідності ігровій фізиці, анімації чи кріпленню на гравці.',
  rotate: 'Обертати річ клієнта', reset: 'Скинути обертання речі',
  empty: 'У цьому знімку немає погоджених повних ресурсів цього типу.',
  excluded: 'Речі з явним зазначенням стороннього автора та неповні пари модель/текстура виключено.',
}
const ru: Copy = {
  lead: 'Смотри настоящие модели и текстуры из клиента. Это публичное превью не выдаёт права владения и ничего не надевает.',
  choose: 'Косметика клиента', preview: 'Превью вещи из клиента', loading: 'Загружаем модель клиента…', ready: 'Модель клиента готова',
  error: '3D-рендер здесь недоступен. Вместо него ниже показана настоящая текстура.',
  static: 'Статичное превью отдельной вещи, первый кадр анимации. Без соответствия игровой физике, анимации или креплению на игроке.',
  rotate: 'Вращать вещь клиента', reset: 'Сбросить вращение вещи',
  empty: 'В этом снимке нет согласованных полных ресурсов этого типа.',
  excluded: 'Вещи с явно указанным сторонним автором и неполные пары модель/текстура исключены.',
}
export const CLIENT_COSMETICS_COPY: Record<Lang, Copy> = { en, ua, ru }
