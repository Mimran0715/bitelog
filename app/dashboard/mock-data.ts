export type MealEntry = {
  id: string;
  meal: string;
  time: string;
  imageLabel: string;
  confidence: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  components: string[];
  tags: string[];
  energyAfter: number;
  moodAfter: number;
  sleepImpact: string;
  notes: string;
};

export type Insight = {
  title: string;
  detail: string;
  signal: string;
  tone: 'positive' | 'watch' | 'neutral';
};

export const mealEntries: MealEntry[] = [
  {
    id: 'meal_1042',
    meal: 'Salmon rice bowl',
    time: 'Today, 12:35 PM',
    imageLabel: 'Phone photo',
    confidence: 94,
    calories: 620,
    protein: 42,
    carbs: 58,
    fat: 24,
    components: ['salmon', 'brown rice', 'avocado', 'cucumber', 'sesame dressing'],
    tags: ['high protein', 'omega-3', 'balanced'],
    energyAfter: 8,
    moodAfter: 8,
    sleepImpact: 'No disruption reported',
    notes: 'Steady energy and no afternoon crash.',
  },
  {
    id: 'meal_1041',
    meal: 'Spicy ramen',
    time: 'Yesterday, 8:10 PM',
    imageLabel: 'Library upload',
    confidence: 88,
    calories: 780,
    protein: 25,
    carbs: 92,
    fat: 32,
    components: ['noodles', 'pork broth', 'egg', 'chili oil', 'scallions'],
    tags: ['high sodium', 'late meal', 'spicy'],
    energyAfter: 5,
    moodAfter: 6,
    sleepImpact: 'Woke once overnight',
    notes: 'Felt thirsty and slept lighter than usual.',
  },
  {
    id: 'meal_1040',
    meal: 'Greek yogurt parfait',
    time: 'Yesterday, 9:05 AM',
    imageLabel: 'Camera capture',
    confidence: 91,
    calories: 410,
    protein: 27,
    carbs: 46,
    fat: 13,
    components: ['greek yogurt', 'blueberries', 'granola', 'honey', 'chia'],
    tags: ['breakfast', 'fiber', 'low effort'],
    energyAfter: 7,
    moodAfter: 7,
    sleepImpact: 'Not applicable',
    notes: 'Good focus through the morning.',
  },
];

export const insights: Insight[] = [
  {
    title: 'Protein-forward meals correlate with better energy',
    detail:
      'Meals above 25g protein are followed by an average energy score of 7.6 in this mock sample.',
    signal: '+18% energy',
    tone: 'positive',
  },
  {
    title: 'Late spicy dinners may be affecting sleep',
    detail:
      'Two evening entries with chili oil or heavy broth were followed by lighter sleep notes.',
    signal: '2 signals',
    tone: 'watch',
  },
  {
    title: 'Breakfast fiber looks useful for focus',
    detail:
      'Entries with fruit, seeds, or whole grains show fewer reported mid-morning dips.',
    signal: 'stable mood',
    tone: 'neutral',
  },
];

export const weeklyTrend = [
  { day: 'Mon', energy: 72, mood: 68, sleep: 78 },
  { day: 'Tue', energy: 64, mood: 62, sleep: 70 },
  { day: 'Wed', energy: 76, mood: 75, sleep: 74 },
  { day: 'Thu', energy: 58, mood: 61, sleep: 55 },
  { day: 'Fri', energy: 82, mood: 79, sleep: 80 },
  { day: 'Sat', energy: 69, mood: 73, sleep: 68 },
  { day: 'Sun', energy: 74, mood: 71, sleep: 76 },
];

export const placeholderTables = {
  foodLogs: [
    ['id', 'user_id', 'image_url', 'analysis_status', 'created_at'],
    ['meal_1042', 'user_demo', '/mock/salmon-bowl.jpg', 'analyzed', '2026-05-06 12:35'],
    ['meal_1041', 'user_demo', '/mock/spicy-ramen.jpg', 'analyzed', '2026-05-05 20:10'],
    ['meal_1040', 'user_demo', '/mock/parfait.jpg', 'analyzed', '2026-05-05 09:05'],
  ],
  mealComponents: [
    ['meal_id', 'component', 'confidence', 'portion_estimate'],
    ['meal_1042', 'salmon', '0.96', '5 oz'],
    ['meal_1042', 'brown rice', '0.91', '1 cup'],
    ['meal_1041', 'chili oil', '0.84', '1 tbsp'],
  ],
};
