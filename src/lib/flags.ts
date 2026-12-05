// Household sharing is on for everyone for now.
// Set VITE_HOUSEHOLD_PLANS=false to hide it, for example before it becomes a paid feature.
export function householdPlansEnabled(flag: string | boolean | undefined = import.meta.env.VITE_HOUSEHOLD_PLANS): boolean {
  return flag !== "false" && flag !== false;
}
