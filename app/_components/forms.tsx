'use client';

import { useId, useState } from 'react';
import { useFormStatus } from 'react-dom';

const inputClass =
  'block w-full rounded-xl border bg-sand-25 px-3.5 py-2.5 text-sm text-sand-900 placeholder:text-sand-400 outline-none transition-colors focus:border-clay-500 focus:ring-4 focus:ring-clay-100 disabled:bg-sand-100 disabled:text-sand-500';

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
};

export function Field({ label, error, hint, className, ...input }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-sand-700">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy}
        className={`${inputClass} ${error ? 'border-clay-500' : 'border-sand-200'}`}
        {...input}
      />
      <FieldNote id={id} error={error} hint={hint} />
    </div>
  );
}

export function PasswordField({ label, error, hint, className, ...input }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-sand-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={`${inputClass} pr-16 ${error ? 'border-clay-500' : 'border-sand-200'}`}
          {...input}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute inset-y-0 right-2 my-auto h-7 rounded-lg px-2 text-xs font-medium text-sand-500 hover:bg-sand-100 hover:text-sand-800"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      <FieldNote id={id} error={error} hint={hint} />
    </div>
  );
}

function FieldNote({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error)
    return (
      <p id={`${id}-error`} className="mt-1.5 text-xs text-clay-700">
        {error}
      </p>
    );
  if (hint)
    return (
      <p id={`${id}-hint`} className="mt-1.5 text-xs text-sand-500">
        {hint}
      </p>
    );
  return null;
}

const buttonStyles = {
  primary: 'bg-clay-600 text-sand-25 hover:bg-clay-700',
  dark: 'bg-sand-900 text-sand-25 hover:bg-sand-800',
  secondary: 'border border-sand-200 bg-sand-25 text-sand-800 hover:bg-sand-100',
  danger: 'bg-[#a3362a] text-sand-25 hover:bg-[#8a2c22]',
};

export function SubmitButton({
  children,
  pendingText,
  variant = 'primary',
  className = '',
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: keyof typeof buttonStyles;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-medium transition-colors disabled:opacity-60 ${buttonStyles[variant]} ${className}`}
    >
      {pending ? pendingText ?? 'Saving…' : children}
    </button>
  );
}

export function FormAlert({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={`rounded-xl px-3.5 py-2.5 text-sm ${
        error ? 'bg-clay-50 text-clay-700' : 'bg-[#eef3e6] text-[#46602a]'
      }`}
    >
      {error ?? success}
    </p>
  );
}

export function Card({
  title,
  description,
  children,
  tone = 'default',
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <section
      className={`rounded-2xl border bg-sand-25 p-5 sm:p-6 ${
        tone === 'danger' ? 'border-clay-200' : 'border-sand-200'
      }`}
    >
      <h2 className={`font-semibold ${tone === 'danger' ? 'text-clay-700' : ''}`}>{title}</h2>
      {description && <p className="mt-1 text-sm text-sand-500">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
