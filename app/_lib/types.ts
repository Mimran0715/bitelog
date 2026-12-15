// The API's data shapes, imported from the backend so there is one source of truth.
export type {
  CheckIn,
  ChatResponse,
  Draft,
  FoodEntry,
  Goal,
  PeriodSummary,
} from 'backend/src/shared/schema';

export type Metric = 'skin' | 'sleep' | 'energy';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink' | 'unknown';
