/** Fallback suggestions, in display order. */
export const CURATED: readonly string[] = ['🎁', '🧦', '🕯️', '☕', '📖', '🍫', '🍷', '🧸'];

const MAX_SUGGESTIONS = 8;

/**
 * Keyword → emoji. Keys are lowercase single words; plural forms are matched by stripping
 * a trailing "es"/"s" when the exact word is not a key.
 */
const KEYWORDS: Readonly<Record<string, string>> = {
  // Cozy things
  sock: '🧦',
  slipper: '🥿',
  scarf: '🧣',
  mitten: '🧤',
  glove: '🧤',
  beanie: '🧢',
  cap: '🧢',
  hat: '🎩',
  sweater: '🧥',
  jacket: '🧥',
  coat: '🧥',
  blanket: '🛋️',
  throw: '🛋️',
  pillow: '🛋️',
  candle: '🕯️',
  lamp: '💡',
  light: '💡',
  // Drinks
  coffee: '☕',
  mug: '☕',
  espresso: '☕',
  tea: '🍵',
  wine: '🍷',
  beer: '🍺',
  whiskey: '🥃',
  whisky: '🥃',
  bourbon: '🥃',
  champagne: '🍾',
  prosecco: '🍾',
  cocktail: '🍸',
  // Food
  chocolate: '🍫',
  candy: '🍬',
  cookie: '🍪',
  cake: '🎂',
  cheese: '🧀',
  fondue: '🧀',
  popcorn: '🍿',
  honey: '🍯',
  jam: '🍯',
  sauce: '🌶️',
  spicy: '🌶️',
  pepper: '🌶️',
  nut: '🥜',
  bread: '🍞',
  pizza: '🍕',
  // Kitchen and home
  pan: '🍳',
  skillet: '🍳',
  kitchen: '🍳',
  knife: '🔪',
  plant: '🪴',
  succulent: '🌵',
  cactus: '🌵',
  flower: '💐',
  bouquet: '💐',
  soap: '🧼',
  lotion: '🧴',
  bath: '🛁',
  umbrella: '☂️',
  clock: '⏰',
  tool: '🧰',
  toolkit: '🧰',
  wrench: '🔧',
  // Reading and making
  book: '📖',
  novel: '📖',
  cookbook: '📖',
  notebook: '📓',
  journal: '📓',
  calendar: '📅',
  pen: '🖊️',
  art: '🎨',
  paint: '🎨',
  yarn: '🧶',
  // Games and fun
  game: '🎲',
  dice: '🎲',
  puzzle: '🧩',
  cards: '🃏',
  lego: '🧱',
  teddy: '🧸',
  plush: '🧸',
  toy: '🧸',
  robot: '🤖',
  controller: '🎮',
  videogame: '🎮',
  ornament: '🎄',
  tree: '🎄',
  snowman: '⛄',
  // Tech, music, film
  headphone: '🎧',
  earbud: '🎧',
  speaker: '🔊',
  music: '🎵',
  vinyl: '💿',
  record: '💿',
  camera: '📷',
  phone: '📱',
  charger: '🔌',
  watch: '⌚',
  movie: '🎬',
  film: '🎬',
  ticket: '🎟️',
  lottery: '🎟️',
  // Accessories, money, pets, sport
  jewelry: '💍',
  ring: '💍',
  necklace: '📿',
  bag: '👜',
  tote: '👜',
  wallet: '👛',
  sunglass: '🕶️',
  glass: '🥂',
  card: '💳',
  giftcard: '💳',
  cash: '💵',
  money: '💵',
  dog: '🐶',
  cat: '🐱',
  pet: '🐾',
  golf: '⛳',
  ball: '⚽',
  football: '🏈',
  basketball: '🏀',
  baseball: '⚾',
  tennis: '🎾',
  yoga: '🧘',
};

function lookup(word: string): string | undefined {
  const exact = KEYWORDS[word];
  if (exact) return exact;
  if (word.length > 3 && word.endsWith('es')) {
    const hit = KEYWORDS[word.slice(0, -2)];
    if (hit) return hit;
  }
  if (word.length > 2 && word.endsWith('s')) return KEYWORDS[word.slice(0, -1)];
  return undefined;
}

/**
 * Up to 8 suggestions for a gift label: keyword matches in the order the words appear,
 * then the CURATED list, without duplicates. Unknown or empty labels give CURATED.
 */
export function suggestEmoji(label: string): string[] {
  const out: string[] = [];
  const push = (e: string): void => {
    if (out.length < MAX_SUGGESTIONS && !out.includes(e)) out.push(e);
  };
  const words = label.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const word of words) {
    const hit = lookup(word);
    if (hit) push(hit);
  }
  for (const e of CURATED) push(e);
  return out;
}
