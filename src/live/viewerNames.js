// The name a viewer gets on screen. A rude one becomes "A viewer": they still get their spot.
// Everything here is matched on the letters people try to hide words in ("f.u.c.k", "sh1t", "biiitch").

const MAX = 18;
const HIDDEN = 'A viewer';

// found anywhere in a word: nothing harmless contains these
const ANYWHERE = [
  'fuck', 'fuk', 'nigg', 'faggot', 'bitch', 'whore', 'cunt', 'dildo', 'blowjob', 'handjob', 'hitler', 'pedoph', 'retard', 'asshole', 'motherf', 'jizz',
  'tangina', 'putangin', 'tarantado', 'kantot', 'hindot', 'jakol', 'pokpok', 'burat', 'kingina',
];
// only as a word of its own, because real names and words contain them (Cassandra, Porntip, Slutsky, Hancock, Shital)
const WHOLE = [
  'shit', 'shits', 'shitty', 'bullshit', 'ass', 'arse', 'dick', 'dicks', 'cock', 'cocks', 'pussy', 'cum', 'tits', 'titties', 'boob', 'boobs', 'penis', 'vagina', 'anal', 'anus',
  'slut', 'sluts', 'porn', 'pornhub', 'pornstar', 'sex', 'sexy', 'xxx', 'horny', 'milf', 'nude', 'nudes', 'rape', 'raper', 'rapist', 'molester', 'pedo', 'incest',
  'fag', 'fags', 'dyke', 'tranny', 'kike', 'spic', 'chink', 'coon', 'gook', 'nazi', 'kkk', 'kys', 'fck', 'stfu',
  'puta', 'pota', 'gago', 'gaga', 'ulol', 'titi', 'tite', 'puke', 'pekpek', 'bayag', 'iyot', 'bilat', 'leche', 'inutil', 'puki',
];
const SCUNTHORPE = /scunthorpe/;

// each letter may be repeated: "fuuuck"
const loose = (w) => w.replace(/(.)/g, '$1+');
const RUDE = new RegExp(`${ANYWHERE.map(loose).join('|')}|(?<![a-z])(?:${WHOLE.map(loose).join('|')})(?![a-z])`);

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' };

export function isRude(name) {
  const base = String(name || '')
    .normalize('NFKD')
    .replace(/\p{M}|\p{Cf}/gu, '')
    .replace(/(\p{Ll})(?=\p{Lu}\p{Ll})/gu, '$1 ') // "BigAss" is two words
    .toLowerCase();
  // with the digits as letters, and without them ("ass69")
  const leet = base.replace(/\S+/g, (w) => (/[a-z]/.test(w) ? w.replace(/[0134578@$!|]/g, (c) => LEET[c]) : w));
  return [leet, base.replace(/\d+/g, ' ')].some((t) => {
    // letters written apart: "f u c k", "f.u.c.k"
    const joined = t.replace(/(?<![a-z])([a-z])[^a-z]+(?=[a-z](?![a-z]))/g, '$1');
    return [t, joined].some((x) => RUDE.test(x) && !SCUNTHORPE.test(x));
  });
}

const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const split = (t) => (parts ? Array.from(parts.segment(t), (s) => s.segment) : [...t]);
/** Stacked accents would spill over the lines above and below. */
const calm = (letter) => letter.replace(/(\p{M}{2})\p{M}+/gu, '$1');

/** One plain line: no hidden or control characters, and emoji made of several parts stay whole. */
export const oneLine = (text) =>
  String(text || '')
    .replace(/(?<!\p{Extended_Pictographic}\uFE0F?|\p{Emoji_Modifier})\u200d|\u200d(?!\p{Extended_Pictographic})/gu, ' ')
    .replace(/(?:(?!\u200d)[\p{C}\s])+/gu, ' ')
    .trim();

/** Tidy, short and safe to show on a stream. */
export function nameOnScreen(name) {
  const raw = String(name || '').slice(0, 300); // a name of a whole page would hold up the stream
  const tidy = oneLine(raw);
  if (!tidy) return 'Someone';
  if (isRude(tidy) || isRude(raw)) return HIDDEN; // both: a hidden character can split a rude word in two
  // whole letters only: an emoji made of several parts, or a letter with its accents, is never cut in half
  const letters = split(tidy);
  if (letters.length <= MAX) return letters.map(calm).join('');
  return `${letters.slice(0, MAX - 1).map(calm).join('').trim()}…`;
}
