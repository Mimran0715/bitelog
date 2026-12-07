'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { addEntry } from 'app/_lib/journal-store';
import type { Attachment, JournalEntry } from 'app/_lib/types';

const MAX_PREVIEW_PX = 1024;

/** Downscale an image to a JPEG data URL so it fits in localStorage. */
async function imagePreview(file: File): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_PREVIEW_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return undefined; // e.g. HEIC in browsers that can't decode it
  }
}

async function toAttachment(file: File): Promise<Attachment> {
  const previewUrl = file.type.startsWith('image/') ? await imagePreview(file) : undefined;
  return { name: file.name, type: file.type, previewUrl };
}

export function Capture({ prompt }: { prompt: string }) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'saved' | 'warning'; message: string } | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const canSubmit = !busy && (text.trim().length > 0 || attachments.length > 0);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const added = await Promise.all(Array.from(files).map(toAttachment));
    setAttachments((current) => [...current, ...added]);
    setBusy(false);
    textRef.current?.focus();
  }

  function submit() {
    if (!canSubmit) return;
    const entry: JournalEntry = {
      id: crypto.randomUUID(),
      text: text.trim(),
      eatenAt: new Date().toISOString(),
      attachments,
      status: 'pending',
      userAdded: true,
    };

    try {
      addEntry(entry);
      setNotice({ kind: 'saved', message: 'Added to today’s journal.' });
    } catch {
      // Storage full: keep the entry, drop the image previews.
      try {
        addEntry({ ...entry, attachments: attachments.map(({ name, type }) => ({ name, type })) });
        setNotice({
          kind: 'warning',
          message: 'Saved, but local storage is full so the photo preview was not kept.',
        });
      } catch {
        setNotice({ kind: 'warning', message: 'Could not save. Local storage is full.' });
        return;
      }
    }

    setText('');
    setAttachments([]);
    textRef.current?.focus();
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-2xl">
        <h1 className="text-center text-3xl font-semibold tracking-tight text-sand-900 sm:text-4xl">
          {prompt}
        </h1>
        <p className="mt-3 text-center text-sm text-sand-500">
          Type it, snap it, or drop a photo. We’ll file it in your journal.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`mt-8 rounded-2xl border bg-sand-25 shadow-sm transition-colors focus-within:border-sand-400 ${
            dragging ? 'border-clay-500 ring-4 ring-clay-100' : 'border-sand-200'
          }`}
        >
          <label htmlFor="meal-text" className="sr-only">
            What you ate
          </label>
          <textarea
            id="meal-text"
            ref={textRef}
            autoFocus
            rows={3}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setNotice(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="e.g. Avocado toast with a poached egg and an oat latte"
            className="block w-full resize-none rounded-t-2xl bg-transparent px-5 pt-5 text-base text-sand-900 placeholder-sand-400 outline-none"
          />

          {attachments.length > 0 && (
            <ul className="flex flex-wrap gap-2 px-5 pt-3">
              {attachments.map((a, i) => (
                <li key={`${a.name}-${i}`} className="group relative">
                  {a.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.previewUrl} alt={a.name} className="h-16 w-16 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-16 w-28 items-center rounded-lg bg-sand-100 px-2 text-xs text-sand-600">
                      <span className="line-clamp-2 break-all">{a.name}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setAttachments((cur) => cur.filter((_, j) => j !== i))}
                    aria-label={`Remove ${a.name}`}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-sand-900 text-xs text-sand-25"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-3">
            <div className="flex gap-1">
              <FileButton label="Take photo" accept="image/*" capture onFiles={addFiles}>
                <CameraIcon />
              </FileButton>
              <FileButton label="Attach file" multiple onFiles={addFiles}>
                <PaperclipIcon />
              </FileButton>
            </div>
            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-full bg-clay-600 px-5 py-2 hover:bg-clay-700 text-sm font-medium text-sand-25 transition-opacity disabled:opacity-30"
            >
              {busy ? 'Adding…' : 'Log it'}
            </button>
          </div>
        </form>

        <div className="mt-4 flex h-6 items-center justify-center text-sm" aria-live="polite">
          {notice ? (
            <span className={notice.kind === 'saved' ? 'text-clay-700' : 'text-amber-700'}>
              {notice.message}{' '}
              <Link href="/journal" className="font-medium underline underline-offset-2">
                View journal
              </Link>
            </span>
          ) : (
            <span className="text-sand-400">Press Enter to log · Shift + Enter for a new line</span>
          )}
        </div>
      </div>
    </div>
  );
}

function FileButton({
  label,
  accept,
  capture,
  multiple,
  onFiles,
  children,
}: {
  label: string;
  accept?: string;
  capture?: boolean;
  multiple?: boolean;
  onFiles: (files: FileList | null) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      title={label}
      className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm text-sand-600 transition-colors hover:bg-sand-100 hover:text-sand-900"
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
      <input
        type="file"
        className="sr-only"
        accept={accept}
        capture={capture ? 'environment' : undefined}
        multiple={multiple}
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
