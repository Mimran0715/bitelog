'use client';

import { useEffect, useRef, useState } from 'react';
import { DISCLAIMER } from 'backend/src/shared/schema';
import { ApiError } from 'app/_lib/api';
import { useJournal } from 'app/_lib/journal';
import { blobToBase64, PhotoError, resizeToJpeg } from 'app/_lib/image';
import { usePreferences } from 'app/_lib/preferences-store';
import type { Draft } from 'app/_lib/types';
import { DraftCard } from './draft-card';

// The landing page: one chat box for everything. "I had ramen for lunch"
// comes back as an editable draft to confirm; "how many days this week did I
// have caffeine after 3pm?" comes back as an answer from your own data.

type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** Local preview of the photo sent with this message (or the one a draft is about). */
  photoUrl?: string;
  draft?: Draft;
  error?: boolean;
};

/** How many earlier messages go with each request (the API trims further). */
const HISTORY = 8;

/** Guests get one photo per tab session (the API also allows one per IP a day). */
const DEMO_PHOTO_USED_KEY = 'bitelog-demo-photo-used';
const DEMO_PHOTO_NOTICE =
  'Try one photo in the demo. It’s analyzed by Google Gemini’s free tier, which may use it to improve Google’s products, so please don’t include people or anything personal.';
const DEMO_PHOTO_USED = 'That was your demo photo. The full app analyzes a photo with every meal.';

const EXAMPLES = [
  'Two eggs on sourdough and a black coffee at 8',
  'How many days this week did I have caffeine after 3pm?',
  'How am I doing on my sleep goal?',
];

export function Chat({ prompt }: { prompt: string }) {
  const journal = useJournal();
  const { showNutrition } = usePreferences();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<{ blob: Blob; previewUrl: string } | null>(null);
  const [busy, setBusy] = useState<null | 'resizing' | 'uploading' | 'thinking'>(null);
  const [photoError, setPhotoError] = useState<string>();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const demo = journal.mode === 'demo';
  const [demoPhotoUsed, setDemoPhotoUsed] = useState(false);
  const photosLocked = demo && demoPhotoUsed;

  // Read after mounting: sessionStorage doesn't exist during server rendering.
  useEffect(() => {
    setDemoPhotoUsed(sessionStorage.getItem(DEMO_PHOTO_USED_KEY) === '1');
  }, []);

  function markDemoPhotoUsed() {
    sessionStorage.setItem(DEMO_PHOTO_USED_KEY, '1');
    setDemoPhotoUsed(true);
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const canSend = !busy && journal.ready && (text.trim().length > 0 || photo !== null);

  async function pickPhoto(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setPhotoError(undefined);
    setBusy('resizing');
    try {
      setPhoto(await resizeToJpeg(file));
    } catch (err) {
      setPhotoError(err instanceof PhotoError ? err.message : 'Couldn’t read that photo.');
    } finally {
      setBusy(null);
      textRef.current?.focus();
    }
  }

  async function send(message = text.trim()) {
    if (busy || !journal.ready || (!message && !photo)) return;
    const sending = photo;
    const history = messages
      .filter((m) => !m.error && m.text)
      .slice(-HISTORY)
      .map(({ role, text }) => ({ role, text }));

    setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'user', text: message, photoUrl: sending?.previewUrl }]);
    setText('');
    setPhoto(null);

    try {
      let photoKey: string | undefined;
      let inlinePhoto: string | undefined;
      if (sending && demo) {
        // Guests can't upload to S3: the demo photo goes inline with the message and isn't stored.
        inlinePhoto = await blobToBase64(sending.blob);
        markDemoPhotoUsed();
      } else if (sending) {
        setBusy('uploading');
        photoKey = await journal.api.uploadPhoto(sending.blob);
      }
      setBusy('thinking');
      const res = await journal.api.chat({
        messages: [...history, { role: 'user', text: message }],
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        photoKey,
        photo: inlinePhoto,
      });
      setMessages((m) => [
        ...m,
        { id: crypto.randomUUID(), role: 'assistant', text: res.reply, draft: res.draft, photoUrl: sending?.previewUrl },
      ]);
    } catch (err) {
      const text = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'assistant', text, error: true }]);
    } finally {
      setBusy(null);
      textRef.current?.focus();
    }
  }

  const empty = messages.length === 0;
  const photoHint = !demo ? undefined : photosLocked ? DEMO_PHOTO_USED : 'Try one photo in the demo';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`flex-1 overflow-y-auto px-4 ${empty ? 'flex items-center' : 'py-6'}`}>
        <div className="mx-auto w-full max-w-2xl">
          {empty ? (
            <div className="py-10 text-center">
              <h1 className="text-3xl font-semibold tracking-tight text-sand-900 sm:text-4xl">{prompt}</h1>
              <p className="mt-3 text-sm text-sand-500">
                Tell me what you ate, snap a photo, or ask about your journal.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => send(ex)}
                    disabled={!journal.ready || !!busy}
                    className="rounded-full border border-sand-200 bg-sand-25 px-3 py-1.5 text-sm text-sand-700 hover:bg-sand-100 disabled:opacity-50"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="space-y-4" aria-live="polite">
              {messages.map((m) => (
                <li key={m.id} className={m.role === 'user' ? 'flex flex-col items-end' : ''}>
                  {m.role === 'user' ? (
                    <div className="max-w-[85%] space-y-2">
                      {m.photoUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.photoUrl} alt="Your photo" className="ml-auto h-32 w-32 rounded-2xl object-cover" />
                      )}
                      {m.text && (
                        <p className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-sand-900 px-4 py-2.5 text-sand-25">
                          {m.text}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="max-w-full">
                      <p
                        className={`inline-block whitespace-pre-wrap rounded-2xl rounded-bl-md border px-4 py-2.5 ${
                          m.error ? 'border-clay-200 bg-clay-50 text-clay-700' : 'border-sand-200 bg-sand-25 text-sand-900'
                        }`}
                      >
                        {m.text}
                      </p>
                      {m.draft && (
                        <DraftCard
                          draft={m.draft}
                          photoUrl={m.photoUrl}
                          showNutrition={showNutrition}
                          demo={demo}
                          onSave={journal.saveDraft}
                        />
                      )}
                    </div>
                  )}
                </li>
              ))}
              {busy === 'uploading' || busy === 'thinking' ? (
                <li className="text-sm text-sand-500">{busy === 'uploading' ? 'Uploading photo…' : 'Thinking…'}</li>
              ) : null}
            </ol>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="mx-auto w-full max-w-2xl rounded-2xl border border-sand-200 bg-sand-25 shadow-sm focus-within:border-sand-400"
        >
          <label htmlFor="chat-text" className="sr-only">
            Message
          </label>
          <textarea
            id="chat-text"
            ref={textRef}
            autoFocus
            rows={2}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="e.g. Avocado toast with a poached egg and an oat latte"
            className="block w-full resize-none rounded-t-2xl bg-transparent px-4 pt-3.5 text-base text-sand-900 placeholder-sand-400 outline-none"
          />

          {demo && (photo || demoPhotoUsed) && (
            <p className="px-4 pt-2 text-xs text-sand-500">{photo ? DEMO_PHOTO_NOTICE : DEMO_PHOTO_USED}</p>
          )}

          {photo && (
            <div className="px-4 pt-2">
              <span className="relative inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.previewUrl} alt="Photo to send" className="h-16 w-16 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  aria-label="Remove photo"
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-sand-900 text-xs text-sand-25"
                >
                  ×
                </button>
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-2">
            <div className="flex gap-1">
              <PhotoButton label="Take photo" capture disabled={photosLocked || !!busy} onFiles={pickPhoto} hint={photoHint}>
                <CameraIcon />
              </PhotoButton>
              <PhotoButton label="Add photo" disabled={photosLocked || !!busy} onFiles={pickPhoto} hint={photoHint}>
                <PaperclipIcon />
              </PhotoButton>
            </div>
            <button
              type="submit"
              disabled={!canSend}
              className="rounded-full bg-clay-600 px-5 py-2 text-sm font-medium text-sand-25 transition-opacity hover:bg-clay-700 disabled:opacity-30"
            >
              {busy === 'resizing' ? 'Preparing…' : 'Send'}
            </button>
          </div>
        </form>
        <p className="mx-auto mt-2 max-w-2xl text-center text-xs text-sand-400">
          {photoError ? <span className="text-clay-700">{photoError} </span> : null}
          {journal.error ? <span className="text-clay-700">{journal.error} </span> : null}
          {DISCLAIMER} Enter to send, Shift + Enter for a new line.
        </p>
      </div>
    </div>
  );
}

function PhotoButton({
  label,
  capture,
  disabled,
  hint,
  onFiles,
  children,
}: {
  label: string;
  capture?: boolean;
  disabled: boolean;
  /** Tooltip that replaces the label, e.g. the demo's photo allowance. */
  hint?: string;
  onFiles: (files: FileList | null) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      title={hint ?? label}
      className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-sand-600 transition-colors ${
        disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:bg-sand-100 hover:text-sand-900'
      }`}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
      <input
        type="file"
        className="sr-only"
        accept="image/*"
        capture={capture ? 'environment' : undefined}
        disabled={disabled}
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinejoin="round" d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.3l1.4-2h7.6l1.4 2h2.3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function PaperclipIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m20 11.5-7.6 7.6a5 5 0 0 1-7.1-7.1l8.3-8.3a3.3 3.3 0 0 1 4.7 4.7l-8.3 8.3a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6" />
    </svg>
  );
}
