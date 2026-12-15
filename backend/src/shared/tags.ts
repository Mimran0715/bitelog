// Tag vocabulary. The model is asked to prefer these tags so analytics can
// group them, and the mock analyzer uses the keyword lists to fake extraction.

export const TAG_KEYWORDS: Record<string, string[]> = {
  dairy: ['milk', 'cheese', 'yogurt', 'yoghurt', 'butter', 'cream', 'latte', 'cappuccino', 'ice cream', 'parmesan', 'pizza'],
  gluten: ['bread', 'toast', 'pasta', 'noodle', 'ramen', 'pizza', 'sourdough', 'bagel', 'wrap', 'tortilla', 'cereal', 'granola', 'croissant', 'beer', 'sandwich'],
  caffeine: ['coffee', 'espresso', 'latte', 'cappuccino', 'tea', 'matcha', 'cola', 'soda', 'energy drink', 'americano'],
  alcohol: ['beer', 'wine', 'cocktail', 'vodka', 'whiskey', 'gin', 'tequila', 'sake'],
  'added sugar': ['soda', 'candy', 'cake', 'cookie', 'donut', 'ice cream', 'chocolate', 'syrup', 'honey', 'pastry'],
  'high sodium': ['ramen', 'chips', 'fries', 'pizza', 'soy sauce', 'pickles', 'bacon', 'instant noodles'],
  spicy: ['spicy', 'chili', 'hot sauce', 'jalapeño', 'jalapeno', 'sriracha', 'curry'],
  fried: ['fried', 'fries', 'tempura', 'nuggets', 'chips', 'donut'],
  'high protein': ['chicken', 'salmon', 'tuna', 'eggs', 'egg', 'steak', 'beef', 'tofu', 'protein', 'greek yogurt', 'turkey', 'shrimp', 'lentils'],
  fiber: ['oats', 'oatmeal', 'beans', 'lentils', 'broccoli', 'salad', 'apple', 'berries', 'blueberries', 'whole grain', 'brown rice'],
  'plant-based': ['tofu', 'lentils', 'beans', 'salad', 'vegan', 'chickpeas', 'tempeh'],
  'refined carbs': ['white bread', 'pasta', 'pizza', 'white rice', 'bagel', 'croissant', 'noodle'],
};

export const KNOWN_TAGS = [...Object.keys(TAG_KEYWORDS), 'late meal'];

/** Local time at or after this counts as a late meal (added by the server, not the model). */
export const LATE_MEAL_FROM = '20:00';

export function tagsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  return Object.entries(TAG_KEYWORDS)
    .filter(([, words]) => words.some((w) => new RegExp(`\\b${w}`).test(lower)))
    .map(([tag]) => tag);
}
