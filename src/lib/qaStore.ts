import { useSyncExternalStore } from 'react';
import type { ProductQuestion, QuestionStatus } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { supabase } from './supabase';

const EVENT = 'pawnest:questions';

let cache: ProductQuestion[] | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function snapshot(): ProductQuestion[] {
  if (!cache) {
    const stored = driver.read<ProductQuestion[]>(STORAGE_KEYS.questions, []);
    cache = Array.isArray(stored)
      ? stored.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];
  }
  return cache;
}

function persist(next: ProductQuestion[]): void {
  cache = next.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  driver.write(STORAGE_KEYS.questions, cache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

export function readQuestions(): ProductQuestion[] {
  return snapshot();
}

export function subscribeQuestions(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.questions) {
      cache = null;
      listener();
    }
  };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useQuestions(): ProductQuestion[] {
  return useSyncExternalStore(subscribeQuestions, readQuestions, readQuestions);
}

export async function pullQuestions(includeModeration = false): Promise<ProductQuestion[] | null> {
  if (!supabase) return null;
  const query = supabase
    .from('product_questions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);

  const { data, error } = includeModeration ? await query : await query.eq('status', 'published');
  if (error || !data) return null;

  const remote: ProductQuestion[] = (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    remoteId: String(row.id),
    targetType: row.target_type === 'bird' ? 'bird' : 'product',
    targetId: String(row.target_id ?? ''),
    authorName: String(row.author_name ?? ''),
    question: String(row.question ?? ''),
    answer: typeof row.answer === 'string' ? row.answer : undefined,
    answeredBy: typeof row.answered_by === 'string' ? row.answered_by : undefined,
    answeredAt: typeof row.answered_at === 'string' ? row.answered_at : undefined,
    status:
      row.status === 'published' || row.status === 'hidden' ? row.status : 'pending',
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  }));

  const byKey = new Map<string, ProductQuestion>();
  for (const item of snapshot()) {
    byKey.set(item.remoteId ?? item.id, item);
  }
  for (const item of remote) {
    byKey.set(item.id, item);
  }
  persist([...byKey.values()]);
  return remote;
}

export async function submitProductQuestion(input: {
  targetType: 'product' | 'bird';
  targetId: string;
  authorName: string;
  question: string;
}): Promise<{ item: ProductQuestion; synced: boolean }> {
  const created: ProductQuestion = {
    id: `qa-${Date.now()}`,
    targetType: input.targetType,
    targetId: input.targetId,
    authorName: input.authorName.trim(),
    question: input.question.trim(),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  persist([created, ...snapshot()]);

  if (!supabase) return { item: created, synced: false };

  const { error } = await supabase.from('product_questions').insert({
    target_type: created.targetType,
    target_id: created.targetId,
    author_name: created.authorName,
    question: created.question,
    status: 'pending',
  });

  return { item: created, synced: !error };
}

export async function answerProductQuestion(
  id: string,
  answer: string,
  answeredBy = 'PawNest Care Team',
  status: QuestionStatus = 'published',
): Promise<boolean> {
  const now = new Date().toISOString();
  let remoteId: string | undefined;
  const next = snapshot().map((item) => {
    if (item.id !== id) return item;
    remoteId = item.remoteId;
    return {
      ...item,
      answer: answer.trim() || undefined,
      answeredBy: answer.trim() ? answeredBy.trim() : undefined,
      answeredAt: answer.trim() ? now : undefined,
      status,
    };
  });
  persist(next);

  if (!supabase || !remoteId) return false;
  const { error } = await supabase
    .from('product_questions')
    .update({
      answer: answer.trim() || null,
      answered_by: answer.trim() ? answeredBy.trim() : null,
      answered_at: answer.trim() ? now : null,
      status,
    })
    .eq('id', remoteId);
  return !error;
}

export async function setQuestionStatus(id: string, status: QuestionStatus): Promise<boolean> {
  let remoteId: string | undefined;
  const next = snapshot().map((item) => {
    if (item.id !== id) return item;
    remoteId = item.remoteId;
    return { ...item, status };
  });
  persist(next);

  if (!supabase || !remoteId) return false;
  const { error } = await supabase.from('product_questions').update({ status }).eq('id', remoteId);
  return !error;
}

export async function deleteProductQuestion(id: string): Promise<boolean> {
  const target = snapshot().find((item) => item.id === id);
  persist(snapshot().filter((item) => item.id !== id));

  if (!supabase || !target?.remoteId) return false;
  const { error } = await supabase.from('product_questions').delete().eq('id', target.remoteId);
  return !error;
}
