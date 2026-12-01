import type { BotCategory } from '../../lib/botStore';

export interface BotForm {
  question: string;
  answer: string;
  keywords: string;
  category: BotCategory;
}

export const EMPTY_BOT_FORM: BotForm = {
  question: '',
  answer: '',
  keywords: '',
  category: 'General',
};
