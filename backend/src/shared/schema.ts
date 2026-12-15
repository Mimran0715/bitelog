import { z } from 'zod';

// One place that defines the shape of every record the API accepts or returns.
// The model's tool output is validated against these too, so a malformed
// model response is caught here instead of being written to the database.
// Dependency-light on purpose: the frontend imports this file in Phase 3.

export const LocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
export const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm (24h)');
export const Confidence = z.number().min(0).max(1);

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack', 'drink', 'unknown'] as const;
export const MealType = z.enum(MEAL_TYPES);

export const METRICS = ['skin', 'sleep', 'energy'] as const;
export const Metric = z.enum(METRICS);
export type Metric = z.infer<typeof Metric>;

export const Nutrition = z.object({
  calories: z.number().min(0).max(5000),
  protein: z.number().min(0).max(500),
  carbs: z.number().min(0).max(1000),
  fat: z.number().min(0).max(500),
});

const Tag = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(30);

/**
 * What the model extracts from one message (text and/or photo).
 * Every field carries its own confidence (0-1) so the UI can highlight guesses.
 */
export const Extraction = z.object({
  items: z
    .array(z.object({ name: z.string().trim().min(1).max(80), quantity: z.string().trim().max(40).optional() }))
    .max(20),
  mealType: MealType,
  localDate: LocalDate,
  localTime: LocalTime.nullable(),
  tags: z.array(Tag).max(12),
  symptoms: z.array(z.string().trim().min(1).max(60)).max(10),
  notes: z.string().trim().max(500).nullable(),
  nutrition: Nutrition.nullable(),
  confidence: z.object({
    items: Confidence,
    mealType: Confidence,
    time: Confidence,
    tags: Confidence,
    nutrition: Confidence,
  }),
});
export type Extraction = z.infer<typeof Extraction>;

/**
 * A proposed entry shown in the confirmation card. Nothing is saved until the
 * user posts it (possibly edited) to POST /food-entries.
 */
export const Draft = Extraction.extend({
  text: z.string().max(1000),
  timezone: z.string().min(1).max(64),
  photoKey: z.string().max(200).optional(),
  /** True when the model output failed validation or the model was unavailable. */
  needsReview: z.boolean(),
  reviewReason: z.string().max(200).optional(),
  /** Raw model output kept for debugging when validation failed (truncated). */
  rawModelOutput: z.string().max(4000).optional(),
  modelId: z.string().max(100),
});
export type Draft = z.infer<typeof Draft>;

/** A saved entry. `id` sorts by time: `<UTC yyyymmddThhmmssZ>-<random>`. */
export const FoodEntry = Draft.extend({
  id: z.string(),
  eatenAt: z.string(), // ISO 8601, UTC
  createdAt: z.string(),
  photoUrl: z.string().optional(), // short-lived presigned GET, added on read
});
export type FoodEntry = z.infer<typeof FoodEntry>;

const Rating = z.number().int().min(1).max(5);
export const CheckIn = z.object({ date: LocalDate, skin: Rating, sleep: Rating, energy: Rating });
export type CheckIn = z.infer<typeof CheckIn>;

export const GoalInput = z.object({
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).default(''),
  metric: Metric,
  /** Rating (1-5) the metric should reach. */
  target: Rating,
  /** Window of days the goal is measured over. */
  days: z.number().int().min(1).max(90),
});
export const Goal = GoalInput.extend({ id: z.string() });
export type Goal = z.infer<typeof Goal>;

// ---- Chat API ----

export const ChatRequest = z.object({
  /** Short history, oldest first; the last item is the new user message. */
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1000) }))
    .min(1)
    .max(20),
  photoKey: z.string().max(200).optional(),
  /** IANA timezone from the browser, e.g. America/Chicago. */
  timezone: z.string().min(1).max(64),
});
export type ChatRequest = z.infer<typeof ChatRequest>;

/** Same limit as a signed-in upload (MAX_UPLOAD_BYTES); the browser resizes to ~1024px first. */
export const DEMO_PHOTO_MAX_BYTES = 2_000_000;

/**
 * POST /demo/chat. Guests can't upload to S3, so a demo photo travels inline
 * as a base64 JPEG and is never stored. The server limits it to one per IP a
 * day plus a global daily cap.
 */
export const DemoChatRequest = ChatRequest.extend({
  photo: z
    .string()
    .max(Math.ceil(DEMO_PHOTO_MAX_BYTES / 3) * 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'photo must be base64')
    .optional(),
});
export type DemoChatRequest = z.infer<typeof DemoChatRequest>;

export type ChatResponse = {
  reply: string;
  /** Present when the model called log_entry: show the confirmation card. */
  draft?: Draft;
  /** Tool data the reply was grounded in, for the UI to show if it wants. */
  data?: unknown;
  disclaimer: string;
};

export const DISCLAIMER =
  'BiteLog describes patterns in your own logs. It is not medical advice.';

// ---- Scheduled summaries (Phase 4) ----

export const SUMMARY_PERIODS = ['daily', 'weekly'] as const;
export const SummaryPeriod = z.enum(SUMMARY_PERIODS);
export type SummaryPeriod = z.infer<typeof SummaryPeriod>;

/**
 * A summary written by the scheduled job. The numbers in `stats` are computed
 * in code (summarize()); the model only turns them into `text`.
 */
export type PeriodSummary = {
  period: SummaryPeriod;
  /** Local dates covered, inclusive. */
  from: string;
  to: string;
  timezone: string;
  text: string;
  /** 'model' = written by the LLM; 'template' = the fallback text (model unavailable or over its cap). */
  source: 'model' | 'template';
  modelId: string;
  stats: {
    meals: number;
    daysLogged: number;
    days: number;
    topTags: { tag: string; count: number; days: number }[];
    goals: { id: string; title: string; metric: Metric; target: number; windowDays: number; daysMet: number; daysCheckedIn: number }[];
  };
  createdAt: string;
};
