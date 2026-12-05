import type { HouseholdApi } from "./lib/householdApi";
import type { GroceryStoreId } from "./lib/groceryStores";

export const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export type Recipe = {
  id: string;
  name: string;
  type: MealType;
  minutes: number;
  ingredients: string[];
  steps: string[];
  servings?: number | null;
  chillOvernight?: boolean;
  imported?: boolean;
  fromLink?: boolean;
  photo?: string;
  categories?: string[];
  nutrition?: (number | null)[];
  source?: string;
  description?: string;
  servingSize?: string;
};

export type TemplateMeal = { index: number; id: string; servings: number };
export type WeekTemplate = { name: string; meals: TemplateMeal[] };
export type FoodLogItem = { name: string; values: (number | null)[] };
export type GroceryExtra = { name: string; quantity: string };

export type AppState = {
  personalized: boolean;
  meals: Record<string, string>;
  checked: Record<string, Record<string, boolean>>;
  eaten: Record<string, string>;
  importedRecipes: Record<string, Recipe>;
  portions: Record<string, number>;
  eatenPortions: Record<string, number>;
  templates: Record<string, WeekTemplate>;
  groceryExtras: Record<string, Record<string, GroceryExtra>>;
  groceryHidden: Record<string, Record<string, true>>;
  foodLog: Record<string, Record<string, FoodLogItem>>;
  favorites: Record<string, true>;
  groceryStore: GroceryStoreId;
};

export type Session = { email: string; userId: string };

export type LoadedState = { state: AppState | null; savedAt: string | null };

export type DataStore = {
  mode: "local" | "supabase";
  signUp(email: string, password: string): Promise<Session>;
  signIn(email: string, password: string): Promise<Session>;
  signOut(): Promise<void>;
  currentSession(): Promise<Session | null>;
  load(session: Session): Promise<LoadedState>;
  save(session: Session, state: AppState): Promise<string>;
  // Null when household sharing is turned off, or when this browser has no Supabase account.
  household: HouseholdApi | null;
};
