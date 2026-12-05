# Supperclub

Supperclub is a weekly meal planner. You pick breakfast, lunch, and dinner, and it builds a grocery list and a nutrition tally from those meals.

You can run it on your own computer right away. Accounts stay in the browser until you connect a free [Supabase](https://supabase.com) project. Supabase is the login and database. The site itself is a static React app, so it can be hosted on [Vercel](https://vercel.com).

## Try it on your computer

You need Node.js 20 or newer. In this folder, install the dependencies and start the app:

```bash
npm install
npm run dev
```

`npm install` downloads the libraries the app uses. `npm run dev` starts a local website and prints a link, usually http://localhost:5173.

Open that link. Choose **Create one**, enter any email and a password of at least 6 characters, and you are in. The password is only stored in this browser (as a hash). Nothing is sent to a server yet.

The first week starts with a sample plan: chipotle-style chicken bowls for weekday lunch, plus three dinners. You can change every slot.

## Run the tests

```bash
npm test
```

That checks the grocery math, store search links, the nutrition totals, the week templates, and backup files. It does not open a browser.

```bash
npx playwright install chromium
npm run test:e2e
```

The second command installs a test browser once, then signs in and plans a meal the way a person would.

`npm run build` makes the production site in the `dist` folder. `npm run preview` serves that folder locally.

## What the five tabs do

- **Meal Plan** is a Monday–Sunday grid. Click a slot to add, change, or remove a meal, and to log how much you ate. **Week templates** can save this week or apply “Five lunches, three dinners.” **Prep five lunches** fills Monday through Friday.
- **Recipes** has 106 recipes with photos, search, a meal filter, and category chips. **Import from Pestle** reads a Pestle cookbook export (a JSON file, often named `.pestle`).
- **Grocery List** adds up ingredients for the week, scaled to the servings you planned. Check an item off, mark **Have it** if it is already in the kitchen, or add something extra. **Shop at** picks Walmart, Target, Kroger, Instacart, or Amazon Fresh. Walmart is the default. **Find at** opens that store’s search for the item. The choice is saved with the rest of your data, so a backup keeps it too.
- **Nutrition** shows planned macros beside what you logged. **Log food** is for meals that are not in the plan, such as eating out.
- **My Data** downloads your data as a JSON file and can restore that file later.

## How the code is organized

The folders are small on purpose.

- `src/pages` is one file per tab.
- `src/lib` is the math, with no React in it: groceries, nutrition, templates, and backups. The tests live next to those files.
- `src/data/recipes.json` is the recipe library, copied from the original Supperclub planner. Photos are in `public/images`.
- `src/lib/store.ts` saves your account. With no Supabase settings, it uses the browser. With settings, it uses Supabase.
- `supabase/migrations` is the database table.

## Save data in Supabase

Supabase gives each person a login and a private row in a database. Do this once:

1. Create a free project at https://supabase.com/dashboard.
2. In the project, open **SQL Editor**, click **New query**, and paste each file in `supabase/migrations`, oldest first. Run each one once. The first file creates a `user_state` table. Row level security is on, so a signed-in person can only read and write their own row. The household file adds shared plans. It does not change rows that are already in `user_state`. If you skip it, the site still works and each person keeps a private plan.
3. Open **Authentication**, then **Providers**, and make sure **Email** is on. Open **Authentication** → **Sign In / Providers** → **Email** (or **Authentication** → **Providers** → **Email**) and turn **Confirm email** off while you are learning. If it stays on, Supabase will not sign someone in until they click a link in their inbox.
4. Open **Project Settings** → **API**. Copy the project URL and the `anon` public key. The anon key is safe to put in the website. Do not copy the `service_role` key. That one bypasses the security rules.
5. In this folder, copy the example environment file and fill in those two values:

```bash
cp .env.example .env
```

```
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

6. Stop `npm run dev` if it is running, and start it again. Vite only reads `.env` when it starts. Sign up with a real email address you can access. The plan now saves to Supabase, so the same account works in another browser.

If you prefer the Supabase command-line tool later, the same SQL file is a normal migration. You do not need that tool to follow the steps above.

## Put it on the internet with Vercel

The site is static files. Vercel builds them and hosts them. This does not require a paid account.

1. Push this project to GitHub.
2. In the Vercel dashboard, choose **Add New** → **Project** and import the repository.
3. Vercel should detect Vite. The build command is `npm run build`. The output folder is `dist`.
4. Before the first deploy, open **Environment Variables** and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production (and Preview, if you want branch deploys to talk to Supabase too). Vite copies those values into the JavaScript **during the build**. Adding them later requires a new deploy.
5. Deploy. Open the URL Vercel gives you and create an account.

Leave the Supabase variables unset on a deploy and the site still runs. Accounts then stay in that browser only.

## Households

Two people can share one weekly meal plan, the grocery list (checked items, things you already have, and extras), and imported recipes. Nutrition logs, the preferred store, favorites, templates, and the account stay private.

On **My Data**, create a household and make an invite link. Email invites are not built yet. The link fits one household, lasts 7 days, and the owner can revoke it. Anyone with the link can join until then.

Edits show up for the other person within a few seconds. If you both change the same meal slot, the later save wins. Other slots are kept.

Leave, or be removed, and you keep a copy of the shared plan as your own. Your nutrition log stays yours. If the owner leaves while other people are still members, the person who joined first becomes the owner. If the owner is the last person, the household is deleted.

Set `VITE_HOUSEHOLD_PLANS=false` in `.env` to hide households. The flag is on when that line is missing, so it can be turned off later if sharing becomes a paid feature.

A person who is not in a household still uses one private `user_state` row, the same as before.

## Pestle import

Pestle’s export is a JSON array of recipes in its recipe format (the same shape as schema.org `Recipe`: `name`, `recipeIngredient`, `recipeInstructions`, `recipeCategory`, `recipeYield`, `nutrition`, and so on). A `.json` file with that array works too. The importer follows that format. It keeps https photo links and does not download the pictures.

## Recipe photos

Supperclub ships with 106 recipes. The first 96, including their photos, come from the original planner. Nutrition figures are estimates from typical ingredient amounts, not lab tests.
