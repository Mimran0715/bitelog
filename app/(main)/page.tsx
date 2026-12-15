import { randomPrompt } from 'app/_lib/phrases';
import { Chat } from './chat';

// Render per request so each visit gets a fresh prompt.
export const dynamic = 'force-dynamic';

export default function HomePage() {
  return <Chat prompt={randomPrompt()} />;
}
