/**
 * Text normalisation for Aseel's matcher.
 *
 * Kept in its own module so both the knowledge matcher and the catalogue
 * answer engine tokenise a query exactly the same way. Unicode-aware on
 * purpose: an Arabic question tokenises like an English one instead of being
 * thrown away, and Arabic letter variants are folded so spelling differences
 * do not cost a match.
 */

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'do', 'does', 'you', 'your', 'i', 'we', 'to', 'of', 'for', 'and',
  'or', 'in', 'on', 'it', 'me', 'my', 'can', 'could', 'please', 'hello', 'hi', 'with', 'have',
  'has', 'what', 'how', 'which', 'that', 'this', 'be', 'would', 'should', 'need', 'want', 'about',
  'from', 'at', 'as', 'if', 'there', 'tell', 'get', 'any', 'much', 'many',
  // Arabic function words. "كم" (how much) is deliberately absent: it is the
  // strongest price signal a visitor can send.
  'من', 'في', 'هل', 'على', 'عن', 'الى', 'إلى', 'هذا', 'هذه', 'هو', 'هي', 'انا', 'أنا', 'مع',
  'لي', 'لك', 'ان', 'أن', 'او', 'أو', 'ثم', 'كان', 'هناك',
]);

/** Combining marks + Arabic tashkeel, stripped before matching. */
const COMBINING = /[\u0300-\u036f\u064b-\u0652]/g;

export function botTokens(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(COMBINING, '')
    .toLowerCase()
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0649/g, '\u064a')
    .replace(/\u0629/g, '\u0647')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}

export { STOP_WORDS };
