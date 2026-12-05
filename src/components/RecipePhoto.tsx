import { httpsUrl } from "../lib/pestle";
import type { Recipe } from "../types";

export function RecipePhoto({ recipe, eager = false }: { recipe: Recipe; eager?: boolean }) {
  const src = recipe.fromLink
    ? "/images/imported-placeholder.svg"
    : recipe.imported
      ? httpsUrl(recipe.photo ?? "")
      : `/images/${recipe.id}.webp`;
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
