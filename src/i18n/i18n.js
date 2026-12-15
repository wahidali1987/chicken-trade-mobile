import { translations } from './translations';

export const DEFAULT_LANGUAGE = 'hinglish';

export function translate(language, key) {
  const dict = translations[language] || translations[DEFAULT_LANGUAGE];
  return dict[key] ?? translations[DEFAULT_LANGUAGE][key] ?? key;
}
