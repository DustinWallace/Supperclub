import { useEffect, useState } from "react";
import { Bookmark } from "../pages/Bookmark";
import { Grocery } from "../pages/Grocery";
import { MealPlan } from "../pages/MealPlan";
import { MyData } from "../pages/MyData";
import { Nutrition } from "../pages/Nutrition";
import { Recipes } from "../pages/Recipes";
import { Brand } from "./Brand";

const links = [
  ["planner", "Meal Plan", "#planner"],
  ["recipes", "Recipes", "#recipes"],
  ["groceries", "Grocery List", "#groceries"],
  ["nutrition", "Nutrition", "#nutrition"],
  ["data", "My Data", "#data"],
] as const;

type Route = (typeof links)[number][0] | "bookmark";

function currentRoute(): Route {
  const name = location.hash.slice(1);
  if (name === "bookmark") return "bookmark";
  if (name.startsWith("save=")) return "recipes";
  return links.some((link) => link[0] === name) ? (name as Route) : "planner";
}

export function Shell() {
  const [route, setRoute] = useState<Route>(currentRoute);

  useEffect(() => {
    const onChange = () => setRoute(currentRoute());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <Brand />
          <nav aria-label="Main navigation">
            {links.map(([id, label, href]) => (
              <a key={id} href={href} data-nav={id} className={route === id ? "active" : undefined} aria-current={route === id ? "page" : undefined}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main id="main">
        {route === "bookmark" ? (
          <Bookmark />
        ) : route === "recipes" ? (
          <Recipes />
        ) : route === "groceries" ? (
          <Grocery />
        ) : route === "nutrition" ? (
          <Nutrition />
        ) : route === "data" ? (
          <MyData />
        ) : (
          <MealPlan />
        )}
      </main>
    </>
  );
}
