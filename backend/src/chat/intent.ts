// Cheap intent hint used without a model: the mock model routes with it, and
// the chat loop uses it to decide whether a failed message should still be
// offered as an entry to save.

const QUESTION_START = /^(how|what|when|which|did|do|does|was|were|is|are|have|has|show|list|tell|any|can|could|why|where|who)\b/i;

export function looksLikeQuestion(text: string) {
  const t = text.trim();
  return t.endsWith('?') || QUESTION_START.test(t);
}
