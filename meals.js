'use strict';
/* Offline meal ideas: used when there's no internet, no API key, or the AI is unavailable.
   Most use only everyday Indian kitchen staples. Ingredients starting with * usually
   need buying (not a typical pantry staple). Nutrition is per serving and approximate.
   diet: vegan | veg (has dairy) | egg | fish | meat
   contains: allergens/avoid tags matched against the user's "foods to avoid". */
const BACKUP_MEALS = [
  // ---------- breakfast ----------
  bm('Kanda poha', 'B', 'vegan', [300, 7, 50, 8], 15, ['Poha:1 cup', 'Onion:1', 'Peanuts:2 tbsp', 'Oil, mustard seeds, curry leaves, turmeric:', 'Lemon:½'],
    ['Rinse poha, drain and leave 5 minutes to soften.', 'Fry mustard seeds, curry leaves, peanuts and onion in oil; add turmeric and salt.', 'Mix in poha, cover 2 minutes, finish with lemon and coriander.'], ['peanuts']),
  bm('Rava upma', 'B', 'vegan', [320, 8, 48, 10], 15, ['Suji (rava):½ cup', 'Onion:1', 'Green chilli, ginger:', 'Oil, mustard seeds, curry leaves:'],
    ['Dry-roast suji until fragrant and set aside.', 'Temper mustard seeds, curry leaves, chilli, ginger and onion in oil.', 'Add 1½ cups hot water and salt, then stir in suji and cook 2–3 minutes until fluffy.'], ['gluten']),
  bm('Besan chilla with curd', 'B', 'veg', [330, 16, 34, 13], 15, ['Besan:½ cup', 'Onion:½', 'Tomato:½', 'Curd:½ cup', 'Ajwain, chilli, oil:'],
    ['Whisk besan with water, salt, ajwain, chopped onion, tomato and chilli into a pourable batter.', 'Spread thin on a hot oiled pan; cook both sides until golden.', 'Serve with curd.'], ['dairy']),
  bm('Moong dal chilla', 'B', 'vegan', [300, 16, 40, 8], 20, ['Moong dal (soaked 2 h):½ cup', 'Ginger, green chilli:', 'Onion:½', 'Oil:1 tsp'],
    ['Grind soaked moong dal with ginger, chilli and salt into a smooth batter.', 'Spread on a hot pan, top with onion, drizzle oil.', 'Cook both sides until crisp.'], []),
  bm('Masala omelette with toast', 'B', 'egg', [420, 24, 30, 22], 10, ['Eggs:3', 'Onion:½', 'Tomato:½', 'Bread:2 slices', 'Green chilli, oil:'],
    ['Beat eggs with salt, chopped onion, tomato and chilli.', 'Cook in a little oil until set, fold over.', 'Serve with toasted bread.'], ['egg', 'gluten']),
  bm('Egg bhurji with roti', 'B L D', 'egg', [450, 22, 42, 20], 15, ['Eggs:3', 'Onion:1', 'Tomato:1', 'Atta (for 2 roti):½ cup', 'Turmeric, chilli powder, oil:'],
    ['Sauté onion until soft, add tomato and spices and cook to a masala.', 'Add beaten eggs and scramble until just set.', 'Serve with 2 rotis.'], ['egg', 'gluten']),
  bm('Boiled eggs on toast', 'B', 'egg', [380, 22, 28, 18], 12, ['Eggs:3', 'Bread:2 slices', 'Salt, pepper, chaat masala:'],
    ['Boil eggs 9–10 minutes, cool and peel.', 'Slice over toast and season with salt, pepper and chaat masala.'], ['egg', 'gluten']),
  bm('Oats porridge with peanuts', 'B', 'veg', [380, 15, 52, 12], 10, ['Oats:½ cup', 'Milk:1 cup', 'Peanuts:1 tbsp', 'Jaggery or honey:1 tsp'],
    ['Simmer oats in milk for 4–5 minutes, stirring.', 'Sweeten with jaggery and top with crushed peanuts.'], ['dairy', 'peanuts']),
  bm('Masala oats', 'B', 'vegan', [280, 9, 42, 8], 12, ['Oats:½ cup', 'Onion:½', 'Tomato:½', 'Frozen peas (optional):2 tbsp', 'Spices, oil:'],
    ['Sauté onion, tomato, peas and spices in a little oil.', 'Add oats and 1½ cups water, cook 4–5 minutes until thick.'], []),
  bm('Aloo paratha with curd', 'B L', 'veg', [560, 14, 78, 20], 30, ['Atta:¾ cup', 'Potatoes (boiled):2', 'Green chilli, coriander, spices:', 'Ghee:1 tsp', 'Curd:½ cup'],
    ['Mash potatoes with salt, chilli, coriander and spices.', 'Stuff into rolled atta dough, seal and roll out gently.', 'Cook on a hot tawa with a little ghee; serve with curd.'], ['gluten', 'dairy']),
  bm('Sabudana khichdi', 'B', 'vegan', [420, 7, 70, 13], 20, ['Sabudana (soaked overnight):½ cup', 'Potato:1 small', 'Peanuts (crushed):2 tbsp', 'Cumin, green chilli, oil:'],
    ['Fry cumin, chilli and diced potato until cooked.', 'Add soaked sabudana, crushed peanuts and salt.', 'Stir on low heat until translucent; finish with lemon.'], ['peanuts']),
  bm('Vermicelli upma', 'B', 'vegan', [320, 8, 52, 9], 15, ['Vermicelli (seviyan):½ cup', 'Onion:1', 'Frozen peas (optional):2 tbsp', 'Mustard seeds, curry leaves, oil:'],
    ['Roast vermicelli until golden and set aside.', 'Temper mustard seeds and curry leaves, sauté onion and peas.', 'Add 1 cup hot water and salt, stir in vermicelli and cook until dry.'], ['gluten']),
  bm('Bread upma', 'B', 'vegan', [330, 9, 50, 10], 12, ['Bread:3 slices', 'Onion:1', 'Tomato:1', 'Mustard seeds, curry leaves, oil:'],
    ['Cut bread into cubes.', 'Temper mustard seeds and curry leaves, cook onion and tomato with turmeric and salt.', 'Toss in bread and cook 2 minutes.'], ['gluten']),
  bm('Paneer bhurji on toast', 'B', 'veg', [450, 26, 28, 26], 15, ['*Paneer:100 g', 'Onion:½', 'Tomato:½', 'Bread:2 slices', 'Spices:'],
    ['Cook onion and tomato with turmeric, chilli and salt.', 'Crumble in paneer and cook 2–3 minutes.', 'Serve on toast.'], ['dairy', 'gluten']),
  bm('Kala chana chaat', 'B S', 'vegan', [280, 14, 42, 6], 10, ['Kala chana (boiled):1 cup', 'Onion:½', 'Tomato:½', 'Lemon, chaat masala, coriander:'],
    ['Toss boiled chana with chopped onion and tomato.', 'Season with lemon, chaat masala, salt and coriander.'], []),

  // ---------- lunch & dinner ----------
  bm('Dal tadka with rice', 'L D', 'vegan', [520, 18, 90, 10], 30, ['Toor dal:½ cup', 'Rice:½ cup (raw)', 'Onion, tomato:1 each', 'Garlic, cumin, ghee or oil:'],
    ['Pressure-cook dal with turmeric and salt (3 whistles).', 'Temper cumin, garlic, onion and tomato in oil; pour over the dal.', 'Serve with steamed rice.'], []),
  bm('Dal, roti and salad', 'L D', 'vegan', [520, 20, 85, 11], 30, ['Moong or masoor dal:½ cup', 'Atta:¾ cup (3 roti)', 'Onion, cucumber or tomato for salad:', 'Spices, oil:'],
    ['Cook dal with turmeric and salt, then temper with cumin and garlic.', 'Make 3 rotis.', 'Serve with a quick onion-tomato salad with lemon.'], ['gluten']),
  bm('Moong dal khichdi with curd', 'L D', 'veg', [480, 18, 78, 10], 25, ['Moong dal:¼ cup', 'Rice:¼ cup', 'Ghee:1 tsp', 'Cumin, turmeric:', 'Curd:½ cup'],
    ['Rinse rice and dal together.', 'Pressure-cook with 3 cups water, turmeric, salt and cumin tempered in ghee.', 'Serve with curd.'], ['dairy']),
  bm('Rajma chawal', 'L D', 'vegan', [560, 20, 95, 10], 40, ['Rajma (soaked overnight):½ cup', 'Rice:½ cup', 'Onion, tomato:1 each', 'Ginger-garlic, spices:'],
    ['Pressure-cook soaked rajma until soft (6–7 whistles).', 'Cook onion, ginger-garlic, tomato and spices into a masala; add rajma and simmer 10 minutes.', 'Serve with rice.'], []),
  bm('Chole with rice', 'L D', 'vegan', [560, 20, 88, 14], 40, ['Kabuli chana (soaked overnight):½ cup', 'Rice or 2 roti:', 'Onion, tomato:1 each', 'Chole masala, ginger-garlic:'],
    ['Pressure-cook soaked chana until soft.', 'Make an onion-tomato masala with chole masala; add chana and simmer.', 'Serve with rice or roti.'], []),
  bm('Kala chana curry with roti', 'L D', 'vegan', [500, 20, 76, 12], 35, ['Kala chana (soaked):½ cup', 'Atta:½ cup (2 roti)', 'Onion, tomato:1 each', 'Spices:'],
    ['Pressure-cook soaked kala chana.', 'Simmer in an onion-tomato masala for 10 minutes.', 'Serve with rotis.'], ['gluten']),
  bm('Egg curry with rice', 'L D', 'egg', [560, 22, 70, 20], 30, ['Eggs:3', 'Rice:½ cup', 'Onion, tomato:1 each', 'Ginger-garlic, spices, oil:'],
    ['Boil and peel eggs; make slits.', 'Cook onion, ginger-garlic, tomato and spices; add water and simmer.', 'Add eggs for 5 minutes. Serve with rice.'], ['egg']),
  bm('Egg curry with roti', 'L D', 'egg', [560, 24, 66, 22], 30, ['Eggs:3', 'Atta:¾ cup (3 roti)', 'Onion, tomato:1 each', 'Spices, oil:'],
    ['Make the egg curry as above.', 'Serve with 3 rotis.'], ['egg', 'gluten']),
  bm('Soya chunks curry with rice', 'L D', 'vegan', [520, 30, 76, 10], 25, ['Soya chunks:¾ cup (dry)', 'Rice:½ cup', 'Onion, tomato:1 each', 'Spices:'],
    ['Boil soya chunks 5 minutes, squeeze out water.', 'Simmer in an onion-tomato masala for 10 minutes.', 'Serve with rice.'], ['soy']),
  bm('Soya pulao', 'L D', 'vegan', [480, 26, 70, 10], 25, ['Soya chunks:½ cup', 'Rice:½ cup', 'Onion:1', 'Whole spices, oil:'],
    ['Soak soya chunks in hot water and squeeze.', 'Fry whole spices and onion, add rice, soya and 1 cup water with salt.', 'Cook covered (or 2 whistles) until done.'], ['soy']),
  bm('Aloo matar with roti', 'L D', 'vegan', [480, 12, 80, 12], 25, ['Potatoes:2', 'Frozen peas:½ cup', 'Onion, tomato:1 each', 'Atta:¾ cup (3 roti)'],
    ['Cook onion-tomato masala, add cubed potatoes, peas and water.', 'Simmer covered until potatoes are soft.', 'Serve with rotis.'], ['gluten']),
  bm('Jeera aloo, dal and roti', 'L D', 'vegan', [560, 17, 90, 14], 30, ['Potatoes (boiled):2', 'Any dal:¼ cup', 'Atta:½ cup (2 roti)', 'Cumin, spices, oil:'],
    ['Fry cumin in oil, add cubed potatoes, turmeric, chilli and salt.', 'Make a simple dal alongside.', 'Serve with 2 rotis.'], ['gluten']),
  bm('Veg pulao with raita', 'L D', 'veg', [480, 12, 78, 13], 25, ['Rice:½ cup', 'Onion:1', 'Frozen peas or any veg:½ cup', 'Whole spices:', 'Curd:½ cup'],
    ['Fry whole spices and onion, add veg, rice, water and salt.', 'Cook covered until done.', 'Serve with curd mixed with salt and roasted cumin.'], ['dairy']),
  bm('Masoor dal with rice', 'L D', 'vegan', [500, 20, 86, 8], 25, ['Masoor dal:½ cup', 'Rice:½ cup', 'Onion, tomato, garlic:', 'Spices:'],
    ['Cook masoor dal with turmeric until soft (no soaking needed).', 'Temper with garlic, onion and tomato.', 'Serve with rice.'], []),
  bm('Sambar rice', 'L D', 'vegan', [480, 15, 82, 9], 35, ['Toor dal:¼ cup', 'Rice:½ cup', 'Onion, tomato, any veg:', 'Sambar powder, tamarind:'],
    ['Cook dal and rice.', 'Simmer veg with tamarind, sambar powder and salt; add mashed dal.', 'Temper with mustard seeds and curry leaves; serve over rice.'], []),
  bm('Pithla with roti', 'L D', 'vegan', [470, 18, 68, 14], 20, ['Besan:⅓ cup', 'Onion:1', 'Garlic, green chilli, mustard seeds:', 'Atta:½ cup (2 roti)'],
    ['Temper mustard seeds, garlic, chilli and onion.', 'Add besan whisked in 1½ cups water and stir until thick.', 'Serve hot with roti or bhakri.'], ['gluten']),
  bm('Kadhi with rice', 'L D', 'veg', [480, 14, 78, 12], 25, ['Curd:1 cup', 'Besan:2 tbsp', 'Rice:½ cup', 'Cumin, curry leaves, ginger:'],
    ['Whisk curd, besan, water, turmeric and salt.', 'Simmer 10–15 minutes, stirring.', 'Temper with cumin and curry leaves; serve with rice.'], ['dairy']),
  bm('Moong usal with roti', 'L D', 'vegan', [480, 20, 72, 12], 25, ['Moong or matki sprouts:1 cup', 'Onion, tomato:1 each', 'Goda masala or garam masala:', 'Atta:½ cup (2 roti)'],
    ['Cook onion, tomato and masala.', 'Add sprouts and a little water; simmer until tender.', 'Serve with rotis and lemon.'], ['gluten']),
  bm('Chana dal with rice', 'L D', 'vegan', [520, 19, 88, 10], 30, ['Chana dal (soaked 30 min):½ cup', 'Rice:½ cup', 'Onion, tomato:', 'Spices:'],
    ['Pressure-cook chana dal (4 whistles).', 'Temper with onion, tomato and spices.', 'Serve with rice.'], []),
  bm('Tomato rice', 'L D', 'vegan', [420, 8, 76, 10], 20, ['Rice:½ cup', 'Tomatoes:2', 'Onion:1', 'Mustard seeds, curry leaves:'],
    ['Temper mustard seeds and curry leaves; cook onion and tomato with spices until mushy.', 'Mix with cooked rice.', 'Pair with curd or a boiled egg for more protein.'], []),
  bm('Lemon rice with peanuts', 'L D', 'vegan', [450, 10, 74, 13], 15, ['Rice (cooked):1 cup', 'Peanuts:2 tbsp', 'Lemon:1', 'Mustard seeds, curry leaves, turmeric:'],
    ['Fry peanuts, mustard seeds, curry leaves and turmeric in oil.', 'Toss with rice, salt and lemon juice.'], ['peanuts']),
  bm('Egg fried rice', 'L D', 'egg', [520, 18, 75, 16], 15, ['Rice (cooked, leftover is best):1 cup', 'Eggs:2', 'Onion:1', 'Garlic, pepper, oil:'],
    ['Scramble eggs in a hot pan and set aside.', 'Fry garlic and onion, add rice, salt and pepper on high heat.', 'Toss the eggs back in.'], ['egg']),
  bm('Dal palak with roti', 'L D', 'vegan', [460, 20, 66, 12], 25, ['Moong or toor dal:½ cup', '*Spinach:1 bunch', 'Garlic, cumin:', 'Atta:½ cup (2 roti)'],
    ['Cook dal until soft.', 'Sauté garlic and chopped spinach, add to the dal and simmer 5 minutes.', 'Serve with rotis.'], ['gluten']),
  bm('Paneer bhurji with roti', 'L D', 'veg', [560, 28, 46, 28], 20, ['*Paneer:125 g', 'Onion, tomato:1 each', 'Atta:½ cup (2 roti)', 'Spices:'],
    ['Make an onion-tomato masala.', 'Crumble in paneer and cook 3 minutes.', 'Serve with rotis.'], ['dairy', 'gluten']),
  bm('Palak paneer with roti', 'L D', 'veg', [580, 26, 50, 30], 30, ['*Paneer:100 g', '*Spinach:1 bunch', 'Onion, tomato, garlic:', 'Atta:½ cup (2 roti)'],
    ['Blanch and blend spinach.', 'Cook onion, garlic, tomato and spices; add spinach purée and paneer cubes.', 'Simmer 5 minutes, serve with rotis.'], ['dairy', 'gluten']),
  bm('Chicken curry with rice', 'L D', 'meat', [620, 38, 70, 20], 40, ['*Chicken:150 g', 'Rice:½ cup', 'Onion, tomato:1 each', 'Ginger-garlic, spices:'],
    ['Brown chicken with ginger-garlic.', 'Add onion-tomato masala and water; simmer 20 minutes.', 'Serve with rice.'], []),
  bm('Chicken curry with roti', 'L D', 'meat', [600, 40, 55, 22], 40, ['*Chicken:150 g', 'Atta:¾ cup (3 roti)', 'Onion, tomato:1 each', 'Spices:'],
    ['Make the chicken curry as above.', 'Serve with 3 rotis.'], ['gluten']),
  bm('Fish curry with rice', 'L D', 'fish', [560, 32, 70, 16], 30, ['*Fish (surmai, rawas or bangda):150 g', 'Rice:½ cup', 'Onion, kokum or tamarind:', 'Malvani or red chilli masala:'],
    ['Cook onion with masala, add water and kokum.', 'Slide in fish pieces and simmer 8–10 minutes.', 'Serve with rice.'], ['fish']),
  bm('Chicken pulao', 'L D', 'meat', [600, 34, 70, 18], 40, ['*Chicken:125 g', 'Rice:½ cup', 'Onion:1', 'Whole spices, curd (optional):'],
    ['Brown chicken with onion and whole spices.', 'Add rice, water and salt; pressure-cook 2 whistles.'], []),
  bm('Mixed veg sabzi with dal and roti', 'L D', 'vegan', [500, 18, 80, 12], 30, ['*Any fresh veg (bhindi, cabbage, beans):2 cups', 'Any dal:¼ cup', 'Atta:½ cup (2 roti)', 'Spices:'],
    ['Stir-fry chopped veg with cumin, turmeric and salt until tender.', 'Make a simple dal.', 'Serve with rotis.'], ['gluten']),

  // ---------- snacks ----------
  bm('Roasted chana', 'S', 'vegan', [180, 10, 28, 3], 1, ['Roasted chana:50 g'], ['Eat as is, or toss with chopped onion and lemon.'], []),
  bm('Masala peanuts', 'S', 'vegan', [180, 8, 6, 14], 5, ['Peanuts:30 g', 'Salt, chilli powder:'], ['Dry-roast peanuts and toss with salt and chilli.'], ['peanuts']),
  bm('Bowl of curd with jaggery', 'S', 'veg', [160, 8, 18, 6], 1, ['Curd:200 g', 'Jaggery:1 tsp'], ['Stir jaggery into curd.'], ['dairy']),
  bm('Boiled eggs with pepper', 'S', 'egg', [140, 12, 1, 10], 10, ['Eggs:2', 'Salt, pepper:'], ['Boil 9–10 minutes, peel and season.'], ['egg']),
  bm('Sprouts chaat', 'S', 'vegan', [160, 9, 24, 3], 10, ['Moong sprouts:¾ cup', 'Onion, tomato:', 'Lemon, chaat masala:'], ['Steam sprouts 3 minutes, then toss with onion, tomato, lemon and chaat masala.'], []),
  bm('Masala chaas', 'S', 'veg', [60, 3, 5, 3], 3, ['Curd:½ cup', 'Roasted cumin, salt, coriander:'], ['Blend curd with 1 cup water, cumin, salt and coriander.'], ['dairy']),
  bm('Haldi milk', 'S', 'veg', [150, 8, 12, 8], 5, ['Milk:1 cup', 'Turmeric, pepper:', 'Jaggery (optional):'], ['Warm milk with turmeric and a pinch of pepper.'], ['dairy']),
  bm('Besan cheela bites', 'S', 'vegan', [170, 8, 20, 6], 10, ['Besan:¼ cup', 'Onion:¼', 'Spices, oil:'], ['Make one small chilla and cut into strips.'], []),
  bm('Peanut chikki and milk', 'S', 'veg', [260, 10, 26, 13], 1, ['*Peanut chikki:1 piece (25 g)', 'Milk:1 cup'], ['A quick pre-workout snack.'], ['peanuts', 'dairy']),
  bm('Roasted makhana', 'S', 'vegan', [130, 4, 20, 4], 8, ['*Makhana:30 g', 'Ghee or oil:1 tsp', 'Salt, pepper:'], ['Roast makhana in a little oil until crisp; season.'], []),
  bm('Poha chivda (small bowl)', 'S', 'vegan', [200, 5, 28, 8], 15, ['Thin poha:½ cup', 'Peanuts:1 tbsp', 'Curry leaves, turmeric, oil:'], ['Roast poha dry until crisp. Fry peanuts and curry leaves in oil, then toss everything with turmeric and salt.'], ['peanuts']),
  bm('Banana and peanut handful', 'S', 'vegan', [250, 8, 30, 12], 1, ['*Banana:1', 'Peanuts:20 g'], ['Good before a workout.'], ['peanuts']),
  bm('Omelette (2 eggs)', 'S', 'egg', [200, 13, 3, 15], 8, ['Eggs:2', 'Onion, chilli:', 'Oil:1 tsp'], ['Beat eggs with onion, chilli and salt; cook in a little oil.'], ['egg']),
];

function bm(name, types, diet, [kcal, p, c, f], mins, ingr, steps, contains) {
  return {
    name, types: types.split(' ').map(t => ({ B: 'Breakfast', L: 'Lunch', D: 'Dinner', S: 'Snack' })[t]), diet, kcal, p, c, f, mins, steps, contains,
    ingredients: ingr.map(s => { const i = s.lastIndexOf(':'); const item = s.slice(0, i); return { item: item.replace(/^\*/, ''), qty: s.slice(i + 1), have: !item.startsWith('*') }; }),
  };
}

const DIET_OK = {
  Anything: ['vegan', 'veg', 'egg', 'fish', 'meat'], Vegetarian: ['vegan', 'veg'], Eggetarian: ['vegan', 'veg', 'egg'],
  Vegan: ['vegan'], Pescatarian: ['vegan', 'veg', 'egg', 'fish'],
};
const AVOID_ALIASES = { lactose: 'dairy', milk: 'dairy', dairy: 'dairy', gluten: 'gluten', wheat: 'gluten', peanut: 'peanuts', peanuts: 'peanuts', groundnut: 'peanuts', egg: 'egg', eggs: 'egg', soy: 'soy', soya: 'soy', fish: 'fish' };

/* Pick meals that suit the diet, avoid list and this meal's calorie/protein target.
   Meals made only from pantry staples are preferred. */
function offlineIdeas(meal, n = 3, skip = []) {
  const p = S.profile, s = S.settings;
  const okDiets = DIET_OK[p ? p.diet : 'Anything'] || DIET_OK.Anything;
  const avoid = (p && p.avoid ? p.avoid.toLowerCase().split(/[,;]+/).map(w => w.trim()).filter(Boolean) : []);
  const split = (MEAL_SPLIT[p ? p.meals : 3] || MEAL_SPLIT[3])[meal] || (meal === 'Snack' ? 0.1 : 0.3);
  const target = { cal: s.cal * split, p: s.protein * split };
  const blocked = x => avoid.some(w => {
    const tag = AVOID_ALIASES[w] || AVOID_ALIASES[w.replace(/s$/, '')];
    return (tag && x.contains.includes(tag)) || (w.length > 2 && (x.name + ' ' + x.ingredients.map(i => i.item).join(' ')).toLowerCase().includes(w));
  });
  const pool = BACKUP_MEALS.filter(x => x.types.includes(meal) && okDiets.includes(x.diet) && !blocked(x) && !skip.includes(x.name));
  const scored = pool.map(x => {
    const needs = x.ingredients.filter(i => !i.have).length;
    const score = Math.abs(x.kcal - target.cal) / target.cal + 0.5 * Math.max(0, target.p - x.p) / Math.max(target.p, 10) + (needs ? 0.35 : 0) + Math.random() * 0.4;
    return { x, score };
  }).sort((a, b) => a.score - b.score);
  return scored.slice(0, n).map(({ x }) => ({
    name: x.name, prep_minutes: x.mins, kcal: x.kcal, protein_g: x.p, carbs_g: x.c, fat_g: x.f, steps: x.steps, ingredients: x.ingredients,
    why: x.ingredients.every(i => i.have) ? 'Made from everyday kitchen staples.' : `Needs: ${x.ingredients.filter(i => !i.have).map(i => i.item).join(', ')}.`,
  }));
}
