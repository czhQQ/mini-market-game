import { translateMarkup } from './markup';
import { chineseCopy, chinesePhrases } from './zh-CN';

export const getLanguage = () => 'zh-CN';
export function initializeLanguage(): void {
  document.documentElement.lang = getLanguage();
  document.documentElement.dir = 'ltr';
  document.title = t('Mini Market Manager');
}

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
const dictionary = new Map(
  Object.entries(chineseCopy).map(([key, value]) => [normalize(key), value]),
);
const cache = new Map<string, string>();
const tokens = /\{(\d+)\}/g;
const fixedLength = (text: string) => text.replace(tokens, '').length;
const phrases = chinesePhrases
  .slice()
  .sort((a, b) => fixedLength(b[0]) - fixedLength(a[0]))
  .map(([source, chinese, words = []]) => {
    const order: number[] = [];
    const rule = source
      .split(/(\{\d+\})/)
      .map((part) => {
        if (part[0] !== '{')
          return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        const n = Number(part.slice(1, -1));
        order.push(n);
        return words.indexOf(n) >= 0 ? '(.+?)' : '([+×-]?[0-9][0-9.,/: ]*(?:[KMBT])?)';
      })
      .join('');
    return { regex: new RegExp('^' + rule + '$', 'i'), chinese, order };
  });

function translate(input: string): string {
  const direct = dictionary.get(normalize(input));
  if (direct !== undefined) return direct;
  for (const phrase of phrases) {
    const parts = phrase.regex.exec(input);
    if (parts)
      return phrase.chinese.replace(tokens, (_, n: string) =>
        t(parts[phrase.order.indexOf(Number(n)) + 1]),
      );
  }
  for (const separator of [' · ', ' → ', ' + ', ' and ', '\n']) {
    if (input.includes(separator))
      return input
        .split(separator)
        .map(t)
        .join(separator === ' and ' ? '、' : separator);
  }
  const counted = /^([+×]?[0-9.,/]+)\s+(.+)$/.exec(input);
  if (counted) {
    const item = dictionary.get(normalize(counted[2]));
    if (item) return counted[1] + ' ' + item;
  }
  const duration = /^(\d+(?:\.\d+)?)s$/.exec(input);
  if (duration) return duration[1] + ' 秒';
  return input;
}

/** Translate display text only. Source keys, input bindings and saves remain language-independent. */
export function t(value: string | undefined | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!/[a-z]/i.test(trimmed)) return value;
  const seen = cache.get(trimmed);
  const translated = seen === undefined ? translate(trimmed) : seen;
  if (seen === undefined) {
    if (cache.size >= 1024) cache.clear();
    cache.set(trimmed, translated);
  }
  return value.replace(trimmed, () => translated);
}

export const html = (markup: string) => translateMarkup(markup, t);
export const errorText = (
  message: string,
  fallback = 'The service could not complete the request. Please try again.',
) => t(dictionary.has(normalize(message)) || /[\u4e00-\u9fff]/.test(message) ? message : fallback);
