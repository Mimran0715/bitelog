export type Analysis = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  components: string[];
  tags: string[];
  confidence: number;
};

export type Attachment = {
  name: string;
  type: string;
  /** Downscaled JPEG data URL for images; absent for other files. */
  previewUrl?: string;
};

export type JournalEntry = {
  id: string;
  text: string;
  /** ISO timestamp (UTC). Group by the browser's local day. */
  eatenAt: string;
  attachments: Attachment[];
  status: 'pending' | 'complete';
  analysis?: Analysis;
  /** True for entries the user logged (stored locally), false for seed data. */
  userAdded?: boolean;
};

export type Metric = 'skin' | 'sleep' | 'energy';

export type CheckIn = {
  /** Local day key, YYYY-MM-DD. */
  day: string;
} & Record<Metric, number>;

export type Goal = {
  id: string;
  title: string;
  description: string;
  metric: Metric;
  /** Rating (1-5) the metric should reach. */
  target: number;
  /** Window of days the goal is measured over. */
  days: number;
};
