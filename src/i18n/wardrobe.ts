import type { Lang } from './dict'
const ua = {
  tryOn: 'Примірка', onMe: 'На мені', stage: 'Гравець у вибраній косметиці',
  stageLoading: 'Завантажуємо 3D…', stageError: '3D-прев’ю недоступне в цьому браузері.',
  hint: 'Тягни гравця, щоб покрутити. Натисни на плитку, щоб приміряти або зняти.',
  front: 'Спереду', back: 'Ззаду', rotate: 'Обертання',
  tried: 'Приміряно', nothingTried: 'Поки нічого не приміряно — вибери плитку праворуч.',
  wearAll: 'Вдягнути образ', revert: 'Скинути до вдягнутого', clear: 'Зняти все',
  same: 'Образ уже вдягнено.', loginToSave: 'Увійди, щоб вдягнути образ на акаунт і в гру.', login: 'Увійти',
  worn: 'Вдягнено', wornNow: 'Що на тобі зараз', wornHint: 'Це бачать інші гравці Lunarix у грі.',
  nothing: 'Порожньо', remove: 'Зняти', unknown: 'Річ із гри (без прев’ю на сайті)',
  items: '{n} шт.', empty: 'У цій вкладці поки немає речей.',
  skin: 'Свій скін', skinHint: 'PNG 64×64 · лишається в цьому браузері', slim: 'Вузькі руки', resetSkin: 'Базовий скін',
  skinError: 'Потрібен PNG 64×64 до 1 МБ.',
  sync: 'Збережений образ лаунчер застосує під час наступного запуску гри. Зміни, зроблені в грі, з’являються тут автоматично.',
}
type Copy = Record<keyof typeof ua, string>
const en: Copy = {
  tryOn: 'Try on', onMe: 'On me', stage: 'Player wearing the selected cosmetics',
  stageLoading: 'Loading 3D…', stageError: '3D preview is unavailable in this browser.',
  hint: 'Drag the player to turn. Tap a tile to try it on or take it off.',
  front: 'Front', back: 'Back', rotate: 'Rotation',
  tried: 'Trying on', nothingTried: 'Nothing tried on yet — pick a tile on the right.',
  wearAll: 'Wear this look', revert: 'Back to what I wear', clear: 'Take everything off',
  same: 'You already wear this look.', loginToSave: 'Log in to wear this look on your account and in the game.', login: 'Log in',
  worn: 'Worn', wornNow: 'What you wear now', wornHint: 'Other Lunarix players see this in the game.',
  nothing: 'Empty', remove: 'Take off', unknown: 'Game item (no web preview)',
  items: '{n} items', empty: 'No items in this tab yet.',
  skin: 'My skin', skinHint: '64×64 PNG · stays in this browser', slim: 'Slim arms', resetSkin: 'Base skin',
  skinError: 'Use a 64×64 PNG up to 1 MB.',
  sync: 'The launcher applies a saved look on the next game launch. Changes made in the game show up here automatically.',
}
const ru: Copy = {
  tryOn: 'Примерка', onMe: 'На мне', stage: 'Игрок в выбранной косметике',
  stageLoading: 'Загружаем 3D…', stageError: '3D-превью недоступно в этом браузере.',
  hint: 'Тяни игрока, чтобы покрутить. Нажми на плитку, чтобы примерить или снять.',
  front: 'Спереди', back: 'Сзади', rotate: 'Вращение',
  tried: 'Примерено', nothingTried: 'Пока ничего не примерено — выбери плитку справа.',
  wearAll: 'Надеть образ', revert: 'Вернуть надетое', clear: 'Снять всё',
  same: 'Этот образ уже надет.', loginToSave: 'Войди, чтобы надеть образ на аккаунт и в игру.', login: 'Войти',
  worn: 'Надето', wornNow: 'Что на тебе сейчас', wornHint: 'Это видят другие игроки Lunarix в игре.',
  nothing: 'Пусто', remove: 'Снять', unknown: 'Вещь из игры (без превью на сайте)',
  items: '{n} шт.', empty: 'В этой вкладке пока нет вещей.',
  skin: 'Свой скин', skinHint: 'PNG 64×64 · остаётся в этом браузере', slim: 'Узкие руки', resetSkin: 'Базовый скин',
  skinError: 'Нужен PNG 64×64 до 1 МБ.',
  sync: 'Сохранённый образ лаунчер применит при следующем запуске игры. Изменения, сделанные в игре, появляются здесь автоматически.',
}
export const WARDROBE_COPY: Record<Lang, Copy> = { ua, en, ru }
