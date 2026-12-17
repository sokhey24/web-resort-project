import { menuItemImageUrl } from '../services/api/diningApi.js';
import { resolveStorageUrl } from './media.js';

export function mapMenuItemFromApi(item) {
  if (!item) return null;

  const category = item.category || {};
  const categoryBranch = category.branch || {};

  const categoryId = item.food_category_id ?? category.id ?? null;
  const branchId = category.branch_id ?? null;
  const description = item.description?.trim() || '';
  const ratingValue = item.rating != null ? Number(item.rating) : null;
  const caloriesValue = item.calories != null ? Number(item.calories) : null;

  return {
    id: String(item.id),
    name: item.name || '',
    description,
    longDescription: description,
    price: Number(item.price) || 0,
    image: menuItemImageUrl(item),
    category: categoryId != null ? String(categoryId) : '',
    categoryId,
    categoryName: category.name || '',
    categoryLabel: category.name || '',
    branchId: branchId != null ? Number(branchId) : null,
    branchName: categoryBranch.name || '',
    isAvailable: item.is_available !== false && item.status !== 'inactive',
    isFeatured: item.is_featured === true,
    isVegetarian: item.is_vegetarian === true,
    isSpicy: item.is_spicy === true,
    isChefSpecial: item.is_chef_special === true || item.is_chefs_pick === true,
    isSignature: item.is_signature === true || item.is_featured === true || item.is_chefs_pick === true,
    priceKhr: item.price_khr != null ? Number(item.price_khr) : null,
    rating: Number.isFinite(ratingValue) ? ratingValue : null,
    ingredients: Array.isArray(item.ingredients) ? item.ingredients : [],
    dietary: Array.isArray(item.dietary) ? item.dietary : [],
    chefNote: item.chef_note || item.chefNote || '',
    isChefsPick:
      item.is_chefs_pick === true ||
      item.isChefsPick === true ||
      item.chefs_pick === true ||
      item.is_featured === true,
    calories: Number.isFinite(caloriesValue) ? caloriesValue : null,
    nutrition: item.nutrition ?? null,
    reviews: Array.isArray(item.reviews) ? item.reviews : null,
    reviewSummary:
      item.review_summary && typeof item.review_summary === 'object'
        ? item.review_summary
        : item.reviewSummary && typeof item.reviewSummary === 'object'
          ? item.reviewSummary
          : null,
    reviewCount:
      item.review_count != null
        ? Number(item.review_count)
        : item.reviewCount != null
          ? Number(item.reviewCount)
          : null,
  };
}

/**
 * One row of GET /customer/menu/popular -> the dish shape DishCard and the dining cart use.
 * `id` is the real menu item id, so cart lines and checkout reference live POS items.
 */
export function mapPopularDishFromApi(row, { language = 'en', fallbackImage = null } = {}) {
  if (!row || row.id == null) return null;

  const title = row.title || '';
  const ratingValue = row.rating != null ? Number(row.rating) : null;
  const key = row.category || (row.category_id != null ? String(row.category_id) : '');

  return {
    id: String(row.id),
    name: language === 'km' && row.title_km ? row.title_km : title,
    nameEn: title,
    nameKm: row.title_km || '',
    description: row.description?.trim() || '',
    longDescription: row.description?.trim() || '',
    price: Number(row.price) || 0,
    image: resolveStorageUrl(row.image) || fallbackImage,
    category: key,
    categoryId: row.category_id ?? null,
    categoryName: row.category_name || '',
    categoryLabel: row.category_name || '',
    branchId: row.branch_id ?? null,
    isAvailable: row.is_available !== false,
    isFeatured: row.is_featured === true,
    rating: Number.isFinite(ratingValue) ? ratingValue : null,
  };
}

export function mapPopularDishesList(rows, options) {
  const list = Array.isArray(rows) ? rows : [];
  return list.map((row) => mapPopularDishFromApi(row, options)).filter(Boolean);
}

export function mapMenuItemsList(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return list.map(mapMenuItemFromApi).filter(Boolean);
}

export function mapFoodCategoriesList(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return list
    .map((cat) => ({
      id: cat.id,
      name: cat.name || '',
      description: cat.description?.trim() || '',
    }))
    .filter((cat) => cat.id && cat.name);
}
