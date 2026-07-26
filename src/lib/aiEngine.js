import { GROQ_API_KEY, GROQ_BASE_URL, AI_MODELS, PERSONALITY_PROMPTS } from './aiConfig';

function buildGameState(playerHand, communityCards, pot, playerChips, aiChips, phase, lastAction) {
  const handStr = playerHand.map(c => `${c.rank}${c.suit}`).join(', ');
  const communityStr = communityCards.length > 0
    ? communityCards.map(c => `${c.rank}${c.suit}`).join(', ')
    : 'None yet';

  return `POKER GAME STATE:
Phase: ${phase}
Your Hand: ${handStr}
Community Cards: ${communityStr}
Pot: ${pot} XLM
Your Chips: ${aiChips} XLM
Opponent Chips: ${playerChips} XLM
${lastAction ? `Opponent last action: ${lastAction}` : ''}

You must respond with ONLY one of these actions (no explanation):
- FOLD
- CALL
- RAISE [amount]

Example responses: "CALL" or "RAISE 20" or "FOLD"`;
}

export async function getAIDecision(modelId, playerHand, communityCards, pot, playerChips, aiChips, phase, lastAction) {
  const model = AI_MODELS[modelId];
  if (!model) {
    return { action: 'call', amount: 0 };
  }

  const systemPrompt = PERSONALITY_PROMPTS[model.personality];
  const gameState = buildGameState(playerHand, communityCards, pot, playerChips, aiChips, phase, lastAction);

  const startTime = Date.now();

  try {
    const response = await fetch(GROQ_BASE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: model.id,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: gameState },
        ],
        temperature: 0.3,
        max_tokens: 30,
        top_p: 0.9,
      }),
    });

    if (!response.ok) {
      console.error('Groq API error:', response.status);
      return { action: 'call', amount: 0 };
    }

    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content?.trim() || '';
    const content = raw.toUpperCase();
    const ms = data.usage?.prompt_tokens; // for timing reference

    const parsed = parseAIResponse(content, aiChips);
    return { ...parsed, raw, latencyMs: Date.now() - startTime };
  } catch (err) {
    console.error('AI decision failed:', err);
    return { action: 'call', amount: 0, raw: `[error: ${err.message}]`, latencyMs: Date.now() - startTime };
  }
}

function parseAIResponse(content, aiChips) {
  if (content.includes('FOLD')) {
    return { action: 'fold', amount: 0 };
  }

  if (content.includes('RAISE')) {
    const match = content.match(/RAISE\s+(\d+)/);
    const amount = match ? Math.min(parseInt(match[1]), aiChips) : Math.min(20, aiChips);
    return { action: 'raise', amount };
  }

  return { action: 'call', amount: 0 };
}
