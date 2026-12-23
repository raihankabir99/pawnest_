export const SUPPORTED_MODELS = [
  {
    id: 'gemini-1.5-flash',
    provider: 'gemini',
    name: 'Gemini 1.5 Flash',
    costTier: 'economical',
    contextWindow: 1048576,
    multilingual: true,
    reasoning: false,
    toolCalling: true,
  },
  {
    id: 'gemini-2.5-flash',
    provider: 'gemini',
    name: 'Gemini 2.5 Flash',
    costTier: 'economical',
    contextWindow: 1048576,
    multilingual: true,
    reasoning: true,
    toolCalling: true,
  },
  {
    id: 'gpt-4o-mini',
    provider: 'openai',
    name: 'GPT-4o mini',
    costTier: 'economical',
    contextWindow: 128000,
    multilingual: true,
    reasoning: false,
    toolCalling: true,
  },
  {
    id: 'gpt-4o',
    provider: 'openai',
    name: 'GPT-4o',
    costTier: 'standard',
    contextWindow: 128000,
    multilingual: true,
    reasoning: true,
    toolCalling: true,
  },
  {
    id: 'claude-3-haiku',
    provider: 'anthropic',
    name: 'Claude 3 Haiku',
    costTier: 'economical',
    contextWindow: 200000,
    multilingual: true,
    reasoning: false,
    toolCalling: true,
  },
  {
    id: 'claude-3-5-sonnet',
    provider: 'anthropic',
    name: 'Claude 3.5 Sonnet',
    costTier: 'standard',
    contextWindow: 200000,
    multilingual: true,
    reasoning: true,
    toolCalling: true,
  },
];

export function selectOptimalModel(availableModels, criteria) {
  if (!Array.isArray(availableModels) || availableModels.length === 0) return null;

  if (criteria.preferredModel) {
    const found = availableModels.find((m) => m.id === criteria.preferredModel);
    if (found) return found;
  }

  let eligible = availableModels;
  if (criteria.requiresMultilingual) {
    const multi = availableModels.filter((m) => m.multilingual);
    if (multi.length > 0) eligible = multi;
  }

  const isComplex =
    criteria.complexity === 'complex' ||
    (criteria.question && criteria.question.length > 300) ||
    /(compare|analyse|complex|مقارنة|تحليل)/i.test(criteria.question || '');

  if (isComplex && !criteria.economicalFirst) {
    const standard = eligible.filter((m) => m.costTier === 'standard');
    if (standard.length > 0) return standard[0];
  }

  const economical = eligible.filter((m) => m.costTier === 'economical');
  if (economical.length > 0) return economical[0];

  return eligible[0] ?? availableModels[0];
}
