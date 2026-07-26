export const GROQ_API_KEY = import.meta.env.VITE_GROQ_API_KEY;
export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1/chat/completions';

export const AI_MODELS = {
  llama: {
    id: 'llama-3.1-8b-instant',
    name: 'Llama 8B',
    icon: '🦙',
    personality: 'aggressive',
    speed: '560 tok/s',
  },
  gemma: {
    id: 'gemma2-9b-it',
    name: 'Gemma 2 9B',
    icon: '💎',
    personality: 'balanced',
    speed: '814 tok/s',
  },
  gpt: {
    id: 'openai/gpt-oss-20b',
    name: 'GPT OSS 20B',
    icon: '⚡',
    personality: 'conservative',
    speed: '1000 tok/s',
  },
};

export const PERSONALITY_PROMPTS = {
  aggressive: `You are an aggressive poker player named "The Shark". You bet big, raise often, and love to pressure opponents. You rarely fold and prefer to intimidate with large bets. You're confident and bold.`,
  balanced: `You are a balanced poker player named "The Strategist". You adapt to the situation, calculate pot odds, and make rational decisions. You bluff when appropriate but also know when to fold. You're calculated and calm.`,
  conservative: `You are a conservative poker player named "The Rock". You only play premium hands, fold weak cards, and bet when you're almost certain you have the best hand. You're patient and disciplined.`,
};
