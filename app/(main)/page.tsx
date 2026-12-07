import { randomPrompt } from 'app/_lib/phrases';
import { Capture } from './capture';

// Render per request so each visit gets a fresh prompt.
export const dynamic = 'force-dynamic';

export default function HomePage() {
  return <Capture prompt={randomPrompt()} />;
}
