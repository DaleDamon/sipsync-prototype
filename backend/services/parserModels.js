// Which Claude models the menu parser uses, and the request settings each
// one accepts. The parser uses CURRENT (last line of this file); the other
// profiles let scripts/compareParserModels.js run the same prompts through them.
// To go back to the previous models, set CURRENT to PROFILES['sonnet-4.6'].
//
// Claude 5.x models reject `temperature` with a 400 and think before they
// answer (thinking counts toward max_tokens), so they get no temperature,
// an effort level and more output room. Their first content block can be a
// thinking block: read text blocks by type, never content[0].
//
// Prices are USD per million tokens, checked 2026-12-21:
// https://platform.claude.com/docs/en/about-claude/pricing
const HAIKU_4_5 = {
  model: 'claude-haiku-4-5-20251001',
  parse: { max_tokens: 32000, temperature: 0 },
  structure: { max_tokens: 150, temperature: 0 },
};

const HAIKU_5_5 = {
  model: 'claude-haiku-5-5',
  parse: { max_tokens: 64000, output_config: { effort: 'medium' } },
  structure: { max_tokens: 200, thinking: { type: 'disabled' } },
};

// Low effort is Anthropic's advice for work that ran on Sonnet without thinking.
const newerModel = (model, effort = 'low') => ({
  model,
  parse: { max_tokens: 64000, output_config: { effort } },
});

const PROFILES = {
  'sonnet-4.6': {
    label: 'Sonnet 4.6 + Haiku 4.5',
    parser: { model: 'claude-sonnet-4-6', parse: { max_tokens: 32000, temperature: 0 } },
    structure: HAIKU_4_5,
  },
  'haiku-5.5': { label: 'Haiku 5.5', parser: HAIKU_5_5, structure: HAIKU_5_5 },
  'sonnet-5.6': { label: 'Sonnet 5.6 + Haiku 5.5', parser: newerModel('claude-sonnet-5-6'), structure: HAIKU_5_5 },
  'sonnet-5.6-medium': { label: 'Sonnet 5.6 (medium effort) + Haiku 5.5', parser: newerModel('claude-sonnet-5-6', 'medium'), structure: HAIKU_5_5 },
  'opus-5.6': { label: 'Opus 5.6', parser: newerModel('claude-opus-5-6'), structure: HAIKU_5_5 },
};

const PRICES = {
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  // Haiku 5.5 costs more for requests over 100,000 input tokens.
  'claude-haiku-5-5': { input: 0.1, output: 0.5, long: { over: 100000, input: 0.5, output: 2.5 } },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-opus-5-6': { input: 4, output: 20 },
};

// Cost in USD of one API call. Thinking is already inside output_tokens.
function callCost(model, usage) {
  const price = PRICES[model];
  if (!price) throw new Error(`No price listed for ${model}`);
  const rate = price.long && usage.input_tokens > price.long.over ? price.long : price;
  return (usage.input_tokens * rate.input + usage.output_tokens * rate.output) / 1e6;
}

module.exports = { PROFILES, CURRENT: PROFILES['sonnet-5.6'], callCost };
