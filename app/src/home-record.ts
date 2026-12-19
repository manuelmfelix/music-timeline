import { fanRecordSvg } from './fan-record.ts';

/**
 * The other side of the record on the home screen: the pink record from the card inside the box, with the name on it.
 * The name comes from VITE_DEDICATION when the app is built, and is never written in the repository, which is public.
 * With no name the record has one side. Returns the contents of an <svg viewBox="-107 -107 214 214">.
 */
export function homeBackSvg(name: string | undefined): string | undefined {
  const words = (name ?? '').replace(/[^\p{L}\p{N} '.-]/gu, '').trim().slice(0, 14).toUpperCase();
  return words ? fanRecordSvg({ words, centre: 'heart' }) : undefined;
}
