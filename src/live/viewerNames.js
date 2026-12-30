// The name a viewer gets on screen. A rude one becomes "A viewer": they still get their spot.
// Everything here is matched on the letters people try to hide words in ("f.u.c.k", "sh1t", "biiitch").

const MAX = 18;
const HIDDEN = 'A viewer';

// found anywhere in a word: nothing harmless contains these
const ANYWHERE = [
  'fuck', 'fuk', 'nigg', 'faggot', 'bitch', 'whore', 'cunt', 'dildo', 'blowjob', 'handjob', 'hitler', 'pedoph', 'retard', 'asshole', 'motherf', 'jizz',
  'tangina', 'putangin', 'tarantado', 'kantot', 'hindot', 'jakol', 'pokpok', 'burat', 'kingina', 'putang ina', 'tang ina',
  'madarchod', 'bhenchod', 'behenchod', 'chutiya', 'hurensohn', 'arschloch', 'ngentot', 'caralho', 'buceta', 'pendejo', 'maricon', 'chingad', 'hijueputa', 'encule',
];
// only as a word of its own, because real names and words contain them (Cassandra, Porntip, Slutsky, Hancock, Shital)
const WHOLE = [
  'shit', 'shits', 'shitty', 'bullshit', 'ass', 'arse', 'dick', 'dicks', 'cock', 'cocks', 'pussy', 'cum', 'tits', 'titties', 'boob', 'boobs', 'penis', 'vagina', 'anal', 'anus',
  'slut', 'sluts', 'porn', 'pornhub', 'pornstar', 'sex', 'sexy', 'xxx', 'horny', 'milf', 'nude', 'nudes', 'rape', 'raper', 'rapist', 'molester', 'pedo', 'incest',
  'fag', 'fags', 'dyke', 'tranny', 'kike', 'spic', 'chink', 'coon', 'gook', 'nazi', 'kkk', 'kys', 'fck', 'stfu',
  'puta', 'pota', 'gago', 'gaga', 'ulol', 'titi', 'tite', 'puke', 'pekpek', 'bayag', 'iyot', 'bilat', 'leche', 'inutil', 'puki',
  'verga', 'mierda', 'cabron', 'joder', 'kontol', 'memek', 'bangsat', 'fotze', 'wichser', 'salope', 'connard', 'pute', 'viado', 'cyka', 'blyat', 'pizdec',
];
// what people throw at others: insults and threats are more than one word
const MEAN = /\b(?:kill (?:yo)?ur ?sel(?:f|ves)|(?:i(?: wi|')?ll|gonna|going to) (?:kill|rape|beat) (?:yo)?u|hang (?:yo)?ur ?self|neck (?:yo)?ur ?self|go (?:and )?die|(?:hope|wish) (?:yo)?u die|drink bleach|mamatay ka|patayin (?:kita|ka)|papatayin (?:kita|ka)|(?:bobo|tanga|gago|ulol|inutil|pangit) (?:mo|ka|nyo|niyo)|ang (?:bobo|tanga|pangit) (?:mo|nyo|niyo))\b/;
// the same in its own letters
// (no look-behind in this file: an iPhone before iOS 16.4 can't even open a page that has one)
const CYRILLIC = /(?:^|[^\p{L}])(?:сук[аи]|ху[йяеи]\p{L}*|пизд\p{L}*|бля(?:ть|дь)?|пид[оа]р\p{L}*|еба(?:ть|л|н)\p{L}*)(?!\p{L})/u;
// letters of other alphabets that look like ours, to write a rude word that a filter doesn't see
const LOOKS = { а: 'a', в: 'b', с: 'c', е: 'e', ё: 'e', н: 'h', і: 'i', ї: 'i', ј: 'j', к: 'k', м: 'm', о: 'o', р: 'p', ѕ: 's', т: 't', у: 'y', х: 'x', ԁ: 'd', ɡ: 'g', α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ı: 'i' };
const unmask = (t) => t.replace(/[\p{L}\p{N}]+/gu, (w) => (/[a-z]/.test(w) && /[^\x00-\x7f]/.test(w) ? w.replace(/[^\x00-\x7f]/g, (c) => LOOKS[c] || c) : w));
// small capitals, and letters in black circles or boxes
const SMALL = Object.fromEntries([...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ'].map((c, i) => [c, 'abcdefghijklmnopqrstuvwyz'[i]]));
const plainLetters = (t) =>
  t.replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ]/gu, (c) => SMALL[c]).replace(/[\u{1F150}-\u{1F169}\u{1F170}-\u{1F189}]/gu, (c) => String.fromCharCode(97 + ((c.codePointAt(0) - 0x1f150) % 32)));
const SCUNTHORPE = /scunthorpe/;

// each letter may be repeated: "fuuuck"
const loose = (w) => w.replace(/(.)/g, '$1+');
const SPLIT_UP = new RegExp(ANYWHERE.filter((w) => w !== 'fuk' && !w.includes(' ')).map(loose).join('|')); // for "fu_ck"; "raf_uk" is a name
const RUDE = new RegExp(`${ANYWHERE.map(loose).join('|')}|(?:^|[^a-z])(?:${WHOLE.map(loose).join('|')})(?![a-z])`);

// a web address, also "mysite dot com"
export const LINK = /https?:|www\.|\S@\S+\.\S|[\p{L}\p{N}-]+\s?(?:\.|\(?\bdot\b\)?)\s?(?:com|net|org|io|gg|tv|co|me|ly|xyz|info|biz|app|link|live|shop|site|online|club|top|ru|ph|uk|us|be|cc|gl|to)(?![\p{L}\p{N}])|\w\.\w+\/\S/iu;
// in a name only the plain ones: "J.Me" is a name
const AD = /https?:|www\.|[\p{L}\p{N}-]+\s?(?:\.|\(?\bdot\b\)?)\s?(?:com|net|org|xyz|info|app|link|live|shop|site|online|club|top|gg)(?![\p{L}\p{N}])/iu;

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' };

export function isRude(name) {
  const text = plainLetters(String(name || ''));
  if (/\p{Ll}\p{Lu}\p{Ll}/u.test(text) && isRude(text.toLowerCase())) return true; // "FuCk", which is cut in two below
  const handle = text.normalize('NFKD').replace(/\p{M}|\p{Cf}/gu, '').toLowerCase();
  if (/[a-z][._-]+[a-z]/.test(handle) && (MEAN.test(handle.replace(/[._-]+/g, ' ')) || SPLIT_UP.test(handle.replace(/[._-]+/g, '')))) return true;
  if (CYRILLIC.test(text.normalize('NFC').toLowerCase())) return true;
  const base = unmask(
    text
      .normalize('NFKD')
      .replace(/\p{M}|\p{Cf}/gu, '')
      .replace(/(\p{Ll})(?=\p{Lu}\p{Ll})/gu, '$1 ') // "BigAss" is two words
      .toLowerCase(),
  );
  // with the digits as letters, and without them ("ass69")
  const leet = base.replace(/\S+/g, (w) => (/[a-z]/.test(w) ? w.replace(/[0134578@$!|]/g, (c) => LEET[c]) : w));
  return [leet, base.replace(/\d+/g, ' ')].some((t) => {
    // letters written apart: "f u c k", "f.u.c.k"
    const joined = t.replace(/(^|[^a-z])([a-z](?:[^a-z]+[a-z](?![a-z]))+)/g, (_, a, b) => a + b.replace(/[^a-z]+/g, ''));
    return [t, joined].some((x) => (RUDE.test(x) && !SCUNTHORPE.test(x)) || MEAN.test(x));
  });
}

const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const split = (t) => (parts ? Array.from(parts.segment(t), (s) => s.segment) : [...t]);
/** Stacked accents would spill over the lines above and below. */
const calm = (letter) => letter.replace(/(\p{M}{2})\p{M}+/gu, '$1');

/** One plain line: no hidden or control characters, and emoji made of several parts stay whole. */
export const oneLine = (text) =>
  String(text || '')
    .replace(/\u200d/g, (z, i, s) => (/(?:\p{Extended_Pictographic}\uFE0F?|\p{Emoji_Modifier})$/u.test(s.slice(0, i)) && /^\p{Extended_Pictographic}/u.test(s.slice(i + 1)) ? z : ' '))
    .replace(/(?:(?!\u200d)[\p{C}\s])+/gu, ' ')
    .trim();

/** Tidy, short and safe to show on a stream. */
export function nameOnScreen(name) {
  const raw = String(name || '').slice(0, 300); // a name of a whole page would hold up the stream
  const tidy = oneLine(raw);
  if (!tidy) return 'Someone';
  if (AD.test(tidy) || isRude(tidy) || isRude(raw)) return HIDDEN; // both: a hidden character can split a rude word in two
  // whole letters only: an emoji made of several parts, or a letter with its accents, is never cut in half
  const letters = split(tidy);
  if (letters.length <= MAX) return letters.map(calm).join('');
  return `${letters.slice(0, MAX - 1).map(calm).join('').trim()}…`;
}
