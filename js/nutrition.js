// Nutrition ESTIMATES. No screens here, just the sums, so it can be tested.
//
// "Food info" (saved in the 'foods' store), one per ingredient name:
// {
//   id:     'chopped tomatoes'        (the name, lower case: shared by every recipe)
//   name:   'Chopped tomatoes'
//   basis:  'g' or 'ml'               values are per 100 g or per 100 ml
//   per100: { kcal: 21, protein: 1.1, carbs: 3.4, fat: 0.2 }
//   weights: { tin: 400, ml: 1.03 }   "1 tin = 400 g"; 'ml': grams per 1 ml ('g': ml per 1 g)
//   source: { type: 'off' | 'packet', label: 'Product name (Brand)', code: '…' }
//   updatedAt
// }
//
// RULE: never guess a unit conversion. g<->kg and ml<->l/tsp/tbsp are exact.
// Anything else (tin, whole, ml->g…) needs a weight the family confirmed, or that
// ingredient is listed as "not counted".

import { getUnit, convert } from './units.js';
import { normaliseName } from './shopping.js';

export const NUTRIENTS = [
  { id: 'kcal', label: 'Calories', unit: 'kcal', max: 950 },
  { id: 'protein', label: 'Protein', unit: 'g', max: 100 },
  { id: 'carbs', label: 'Carbs', unit: 'g', max: 100 },
  { id: 'fat', label: 'Fat', unit: 'g', max: 100 },
];

export const foodId = name => normaliseName(name);

const baseOf = group => (group === 'weight' ? 'g' : group === 'volume' ? 'ml' : null);
const clean = n => Math.round(n * 1e6) / 1e6;

// How much of this ingredient, in the food's basis (g or ml)? null = can't tell without guessing.
export function amountInBasis(amount, unitId, food) {
  const u = getUnit(unitId);
  if (!u || amount === null || amount === undefined) return null;
  const basisGroup = food.basis === 'ml' ? 'volume' : 'weight';
  // Same kind of unit as the food info: exact conversion.
  if (u.group === basisGroup) return convert(amount, unitId, food.basis);
  const w = food.weights ?? {};
  // A weight for this exact unit, e.g. 1 tin = 400 g.
  if (w[unitId] > 0) return amount * w[unitId];
  // A weight for the unit's base, e.g. 1 ml = 1.03 g, used for tbsp/litres too.
  const base = baseOf(u.group);
  if (base && w[base] > 0) return convert(amount, unitId, base) * w[base];
  return null;
}

// Which units, used for this food in recipes, still need a weight?
export function unitsNeedingWeight(food, unitIds) {
  const probe = { ...food, weights: food.weights ?? {} };
  return [...new Set(unitIds)].filter(u => getUnit(u) && amountInBasis(1, u, probe) === null);
}

// Estimate for a whole recipe.
// Returns { total, perPortion, counted, missingInfo: [names], missingWeight: [{name, unit}], noAmount: [names] }
export function recipeNutrition(recipe, foodsById) {
  const total = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const missingInfo = [];
  const missingWeight = [];
  const noAmount = [];
  let counted = 0;

  for (const ing of recipe.ingredients) {
    if (ing.amount === null) { noAmount.push(ing.name); continue; }
    const food = foodsById.get(foodId(ing.name));
    if (!food) { missingInfo.push(ing.name); continue; }
    const qty = amountInBasis(ing.amount, ing.unit, food);
    if (qty === null) { missingWeight.push({ name: ing.name, unit: ing.unit }); continue; }
    for (const n of NUTRIENTS) total[n.id] += (qty / 100) * (food.per100[n.id] ?? 0);
    counted++;
  }

  const perPortion = {};
  for (const n of NUTRIENTS) {
    total[n.id] = clean(total[n.id]);
    perPortion[n.id] = clean(total[n.id] / recipe.serves);
  }
  return { total, perPortion, counted, missingInfo, missingWeight, noAmount };
}

// Check the food info form. input values are text from the form.
export function buildFood(input, existing = null, now = new Date()) {
  const errors = [];
  const name = String(input.name ?? '').trim();
  if (!name) errors.push('The food needs a name.');
  const basis = input.basis === 'ml' ? 'ml' : 'g';

  const per100 = {};
  for (const n of NUTRIENTS) {
    const raw = String(input[n.id] ?? '').trim();
    const v = Number(raw);
    if (raw === '' || !Number.isFinite(v) || v < 0) {
      errors.push(`${n.label}: type a number (0 is fine).`);
    } else if (v > n.max) {
      errors.push(`${n.label}: ${v} ${n.unit} per 100 ${basis} is too high. Check the packet.`);
    } else {
      per100[n.id] = v;
    }
  }
  if (Object.keys(per100).length === NUTRIENTS.length &&
      per100.protein + per100.carbs + per100.fat > 102) {
    errors.push(`Protein + carbs + fat add up to more than 100 g per 100 ${basis}. Check the numbers.`);
  }

  const weights = {};
  for (const [unit, raw] of Object.entries(input.weights ?? {})) {
    const text = String(raw ?? '').trim();
    if (text === '') continue; // left empty: that unit stays "not counted"
    const v = Number(text);
    if (!Number.isFinite(v) || v <= 0 || v > 100000) {
      errors.push(`The weight for 1 ${getUnit(unit)?.label ?? unit} should be a number more than 0.`);
    } else {
      // The form asks "100 ml weighs __ g" (or "100 g is __ ml"); we store per 1 ml / 1 g.
      weights[unit] = unit === 'ml' || unit === 'g' ? clean(v / 100) : v;
    }
  }

  if (errors.length) return { errors, food: null };
  return {
    errors,
    food: {
      id: foodId(name),
      name,
      basis,
      per100,
      weights,
      source: input.source ?? existing?.source ?? { type: 'packet', label: '' },
      updatedAt: now.toISOString(),
    },
  };
}

// ---------- Open Food Facts ----------

// Turn one Open Food Facts product into something the form can use. null if it
// has no usable nutrition numbers.
export function parseOffProduct(p) {
  const n = p?.nutriments ?? {};
  let kcal = Number(n['energy-kcal_100g']);
  if (!Number.isFinite(kcal) && Number.isFinite(Number(n.energy_100g))) {
    kcal = Number(n.energy_100g) / 4.184; // kJ -> kcal (exact definition)
  }
  const protein = Number(n.proteins_100g);
  const carbs = Number(n.carbohydrates_100g);
  const fat = Number(n.fat_100g);
  if (![kcal, protein, carbs, fat].every(Number.isFinite)) return null;

  // Liquids are listed per 100 ml.
  const qUnit = String(p.product_quantity_unit ?? '').toLowerCase();
  const qText = String(p.quantity ?? '').toLowerCase();
  const basis = qUnit === 'ml' || (!qUnit && /\d\s*(ml|cl|l)\b/.test(qText)) ? 'ml' : 'g';
  const packSize = Number(p.product_quantity);

  return {
    code: String(p.code ?? ''),
    label: [p.product_name, p.brands && `(${String(p.brands).split(',')[0].trim()})`].filter(Boolean).join(' ') || 'Unnamed product',
    quantity: p.quantity ?? '',
    basis,
    per100: {
      kcal: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
    },
    // Whole pack size in g/ml, e.g. 400 for a 400 g tin (to suggest "1 tin = 400 g").
    packSize: Number.isFinite(packSize) && packSize > 0 ? packSize : null,
  };
}

// Display helper: '~520 kcal', '35 g'
export function nutrientText(id, value) {
  return id === 'kcal' ? `${Math.round(value)} kcal` : `${Math.round(value)} g`;
}
