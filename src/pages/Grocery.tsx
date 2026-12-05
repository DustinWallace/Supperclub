import { useState, type FormEvent } from "react";
import { Dialog } from "../components/Dialog";
import { WeekBar } from "../components/WeekBar";
import { useApp } from "../context/AppState";
import { weekName } from "../lib/dates";
import {
  groceryView,
  hideGroceryItem,
  removeGroceryExtra,
  restoreGroceryItem,
  saveGroceryExtra,
  setGroceryChecked,
} from "../lib/grocery";
import { formatGroceryShare, groupGroceryRows } from "../lib/groceryShare";
import { GROCERY_STORES, grocerySearchUrl, groceryStoreName, isGroceryStore } from "../lib/groceryStores";
import { weekMeals } from "../lib/plan";

export function Grocery() {
  const { state, update, notify, week, setWeek, byId } = useApp();
  const [editing, setEditing] = useState<{ id?: string } | null>(null);
  const meals = weekMeals(state, week, byId);
  const view = groceryView(state, week, meals);
  const groups = groupGroceryRows(view.rows);
  const checkedCount = view.rows.filter((row) => row.checked).length;
  const storeName = groceryStoreName(state.groceryStore);

  async function shareList() {
    const text = formatGroceryShare(view.rows);
    const payload = { title: "Grocery list", text };
    if (typeof navigator.share === "function") {
      try {
        const allowed = typeof navigator.canShare !== "function" || navigator.canShare(payload);
        if (allowed) {
          await navigator.share(payload);
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      notify("Could not copy the list");
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Grocery list</h1>
        <p>Ingredients scaled to your planned servings.</p>
      </div>
      <section className="grocery" aria-label="Weekly grocery checklist">
        <WeekBar label={`${checkedCount}/${view.rows.length} checked`} week={week} onWeek={setWeek} />
        <div className="tools">
          <button className="btn primary" type="button" onClick={() => setEditing({})}>
            + Add item
          </button>
          <button className="btn" type="button" onClick={() => void shareList()}>
            Share
          </button>
          <button className="btn" type="button" onClick={() => window.print()}>
            Print
          </button>
          <label className="store-picker">
            Shop at
            <select
              value={state.groceryStore}
              onChange={(event) => {
                const groceryStore = event.target.value;
                if (!isGroceryStore(groceryStore)) return;
                update((current) => ({ ...current, groceryStore }));
              }}
            >
              {GROCERY_STORES.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {view.rows.length ? (
          <ul className="list grocery-screen">
            {view.rows.map((row) => (
              <li key={row.key}>
                <label>
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={(event) =>
                      update((current) => setGroceryChecked(current, view.weekKey, row.key, event.target.checked))
                    }
                  />
                  <span>{row.name}</span>
                  <small>{row.quantity}</small>
                </label>
                <div className="grocery-actions">
                  <a
                    className="shop-link"
                    href={grocerySearchUrl(state.groceryStore, row.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Search ${storeName} for ${row.name}`}
                  >
                    Find at {storeName}
                  </a>
                  {row.extraId ? (
                    <button className="btn" type="button" onClick={() => setEditing({ id: row.extraId })}>
                      Edit
                    </button>
                  ) : null}
                  <button
                    className="btn"
                    type="button"
                    onClick={() =>
                      update((current) =>
                        row.extraId
                          ? removeGroceryExtra(current, view.weekKey, row.extraId)
                          : hideGroceryItem(current, view.weekKey, row.key),
                      )
                    }
                  >
                    {row.extraId ? "Remove" : "Have it"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-state">Add a grocery item or plan meals to build your list.</p>
        )}
        {view.hiddenItems.length ? (
          <details>
            <summary>Already have ({view.hiddenItems.length})</summary>
            <ul className="list">
              {view.hiddenItems.map((item) => (
                <li key={item.key}>
                  <span>{item.name}</span>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => update((current) => restoreGroceryItem(current, view.weekKey, item.key))}
                  >
                    Put back on list
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="grocery-print">
          <p>{weekName(week)}</p>
          {groups.length ? (
            groups.map((group) => (
              <section key={group.aisle}>
                <h2>{group.aisle}</h2>
                <ul>
                  {group.rows.map((row) => (
                    <li key={row.key}>
                      <input
                        type="checkbox"
                        checked={row.checked}
                        onChange={() => undefined}
                        tabIndex={-1}
                      />
                      <span>{row.name}</span>
                      {row.quantity ? <small>{row.quantity}</small> : null}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p>Nothing to buy this week.</p>
          )}
        </div>
      </section>
      {editing ? (
        <GroceryItemDialog
          weekKey={view.weekKey}
          id={editing.id}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function GroceryItemDialog({ weekKey, id, onClose }: { weekKey: string; id?: string; onClose: () => void }) {
  const { state, update } = useApp();
  const previous = id ? state.groceryExtras[weekKey]?.[id] : undefined;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    const quantity = String(data.get("quantity") ?? "").trim();
    update(
      (current) => saveGroceryExtra(current, weekKey, id || crypto.randomUUID(), name, quantity),
      "Grocery item saved",
    );
    onClose();
  }

  return (
    <Dialog title={previous ? "Edit grocery item" : "Add a grocery item"} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Item
          <input name="name" required maxLength={100} defaultValue={previous?.name ?? ""} placeholder="Paper towels" />
        </label>
        <label>
          Quantity
          <input name="quantity" maxLength={50} defaultValue={previous?.quantity ?? ""} placeholder="1 pack" />
        </label>
        <button className="btn primary" type="submit">
          Save item
        </button>
      </form>
    </Dialog>
  );
}
