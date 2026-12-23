// A picture for every dinner on the widget. A dish typed as free text ("Sandwich") has no photo of its own, so it borrows one
// from the household's own recipes; when nothing fits, the widget shows an emoji. Nothing is asked of an outside service.

export interface DishPhoto { title: string; path: string }

const fold = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Dinners that are not a dish: a recipe that happens to contain the word would be the wrong picture. */
const notADish = new Set(['rester', 'ude at spise', 'takeaway', 'juleaften', 'nytårsaften', 'aftensidé']);

/** Words before these say what the dish is: "Vegetar lasagne med spinat" is a lasagne. */
const mainDish = (title: string) => title.split(/ (?:med|i|på|ala|a la|og|uden) /)[0].split(' ').at(-1)!;

/**
 * The photo of the dish most like this one, or null. First the whole name, then its main word. A title fits when it has the
 * word on its own or as the last part of a compound ("Flæskestegssandwich" is a sandwich); the shortest title wins, as it
 * has the least else in it.
 */
export function pictureFor(title: string, photos: readonly DishPhoto[]): string | null {
  const wanted = fold(title);
  if (notADish.has(wanted)) return null;
  const all = photos.map((p) => ({ title: fold(p.title), path: p.path }))
    .sort((a, b) => a.title.length - b.title.length || a.title.localeCompare(b.title));
  for (const text of new Set([wanted, mainDish(wanted)])) {
    if (text.length < 4) continue;
    const hit = all.find((p) => p.title === text) ?? all.find((p) => `${p.title} `.includes(`${text} `));
    if (hit) return hit.path;
  }
  return null;
}

/** First match wins, so what the dish is comes before what is in it ("Kyllingesuppe" is a soup). */
const emojis: [RegExp, string][] = [
  [/juleaften|julefrokost|nytår/, '🎄'],
  [/^rester/, '🍱'],
  [/^ude at spise|restaurant/, '🍷'],
  [/takeaway|take away/, '🥡'],
  [/sandwich|toast|banh mi|smørrebrød|rugbrød/, '🥪'],
  [/burger(?!suppe)/, '🍔'],
  [/pizza/, '🍕'],
  [/hotdog|hot dog|pølse/, '🌭'],
  [/taco(?!suppe|salat)|quesadilla|taquito|nacho/, '🌮'],
  [/burrito|wrap|tortilla|enchilada|pita/, '🌯'],
  [/nudel|nudler|ramen|\bpho\b|udon|chow mein/, '🍜'],
  [/suppe|gryde|chili|simre/, '🍲'],
  [/salat|salad|bowl/, '🥗'],
  [/pasta|spaghetti|lasagne|gnocchi|carbonara|orzo|kødsauce|kødsovs/, '🍝'],
  [/sushi|sashimi/, '🍣'],
  [/karry|curry|ris\b|risret|risotto/, '🍛'],
  [/pandekage|vaf(fel|ler)/, '🥞'],
  [/tærte|\bpie\b/, '🥧'],
  [/rejer|skaldyr/, '🦐'],
  [/fisk|laks|torsk|rødspætte|tun\b/, '🐟'],
  [/kylling|chicken|\band\b|andelår|andebryst/, '🍗'],
  [/bøf|steak|steg|oksekød|mørbrad|frikadelle|flæsk|svine|lam\b/, '🥩'],
  [/æg|omelet/, '🍳'],
];

export const emojiFor = (title: string) => emojis.find(([re]) => re.test(fold(title)))?.[1] ?? '🍽️';
