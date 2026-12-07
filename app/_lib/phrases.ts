export const prompts = [
  'What did you eat today?',
  "What's on your plate?",
  "What's been fueling you today?",
  'Tell me about your last meal.',
  'Anything tasty lately?',
  'What was your last bite?',
  "What's cooking?",
  'How did you nourish yourself today?',
  'Snack, meal, or treat? What was it?',
  'What have you eaten since last time?',
];

export function randomPrompt(): string {
  return prompts[Math.floor(Math.random() * prompts.length)];
}
