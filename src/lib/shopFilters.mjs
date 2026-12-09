export function productMatchesSpecies(product, species, group = 'all') {
  if (species === 'aquarium-fish') {
    return (
      product.speciesGroup === 'aquarium-fish' ||
      product.category === 'aquarium-fish' ||
      product.accessoryGroup === 'aquarium'
    );
  }
  if (species === 'tortoises') {
    return (
      product.speciesGroup === 'tortoises' ||
      product.category === 'tortoises' ||
      product.accessoryGroup === 'tortoises'
    );
  }
  if (species === 'accessories') {
    if (group && group !== 'all') {
      return product.accessoryGroup === group;
    }
    return true;
  }
  if (species === 'birds') {
    return false;
  }
  return true;
}

export function speciesSupportsSizes(species, catalogProducts) {
  if (species === 'birds') return true;
  if (species === 'aquarium-fish' || species === 'tortoises') return false;
  return catalogProducts.some(
    (product) =>
      productMatchesSpecies(product, species, 'all') &&
      Array.isArray(product.sizes) &&
      product.sizes.length > 0,
  );
}

export function reconcileFiltersForSpecies(nextSpecies, state, catalogProducts, maxBound) {
  const nextGroup = nextSpecies === 'accessories' ? (state.group ?? 'all') : 'all';

  if (nextSpecies === 'birds') {
    return {
      species: nextSpecies,
      group: 'all',
      categories: [],
      sizes: [...state.sizes],
      brands: [],
      maxPrice: maxBound,
      inStockOnly: false,
    };
  }

  const scopedProducts = catalogProducts.filter((product) =>
    productMatchesSpecies(product, nextSpecies, nextGroup),
  );
  const validCategories = new Set(scopedProducts.map((product) => product.category));
  const validBrands = new Set(scopedProducts.map((product) => product.brand));
  const allowsSizes = speciesSupportsSizes(nextSpecies, catalogProducts);

  return {
    species: nextSpecies,
    group: nextGroup,
    categories: state.categories.filter((category) => validCategories.has(category)),
    sizes: allowsSizes ? [...state.sizes] : [],
    brands: state.brands.filter((brand) => validBrands.has(brand)),
    maxPrice: typeof state.maxPrice === 'number' ? Math.min(state.maxPrice, maxBound) : maxBound,
    inStockOnly: Boolean(state.inStockOnly),
  };
}

export function buildActiveFilterChips({
  species,
  group,
  categories,
  sizes,
  brands,
  maxPrice,
  maxBound,
  inStockOnly,
  query,
}) {
  const chips = [];
  const cleanQuery = (query ?? '').trim();
  if (cleanQuery) {
    chips.push({ id: `query:${cleanQuery}`, kind: 'query', value: cleanQuery });
  }
  if (species === 'accessories' && group && group !== 'all') {
    chips.push({ id: `group:${group}`, kind: 'group', value: group });
  }
  for (const category of categories) {
    chips.push({ id: `category:${category}`, kind: 'category', value: category });
  }
  for (const size of sizes) {
    chips.push({ id: `size:${size}`, kind: 'size', value: size });
  }
  if (species !== 'birds') {
    for (const brand of brands) {
      chips.push({ id: `brand:${brand}`, kind: 'brand', value: brand });
    }
    if (typeof maxPrice === 'number' && maxPrice < maxBound) {
      chips.push({ id: `price:${maxPrice}`, kind: 'price', value: String(maxPrice) });
    }
    if (inStockOnly) {
      chips.push({ id: 'inStock:true', kind: 'inStock', value: 'true' });
    }
  }
  return chips;
}

export function removeActiveFilterChip(state, chip, maxBound) {
  switch (chip.kind) {
    case 'query':
      return { ...state, query: '' };
    case 'group':
      return { ...state, group: 'all' };
    case 'category':
      return {
        ...state,
        categories: state.categories.filter((item) => item !== chip.value),
      };
    case 'size':
      return {
        ...state,
        sizes: state.sizes.filter((item) => item !== chip.value),
      };
    case 'brand':
      return {
        ...state,
        brands: state.brands.filter((item) => item !== chip.value),
      };
    case 'price':
      return { ...state, maxPrice: maxBound };
    case 'inStock':
      return { ...state, inStockOnly: false };
    default:
      return state;
  }
}

function arrangeDistinctImages(items, seed = []) {
  const pool = [...items];
  const arranged = [];
  while (pool.length > 0) {
    const context = arranged.length > 0 ? arranged : seed;
    const prevImage = context[context.length - 1]?.images?.[0] ?? '';
    const prevRowImage =
      arranged.length >= 2
        ? arranged[arranged.length - 2]?.images?.[0] ?? ''
        : arranged.length === 1
          ? seed[seed.length - 1]?.images?.[0] ?? ''
          : seed[seed.length - 2]?.images?.[0] ?? '';
    let pickIdx = pool.findIndex((item) => {
      const img = item.images?.[0] ?? '';
      return img !== prevImage && img !== prevRowImage;
    });
    if (pickIdx === -1) {
      pickIdx = pool.findIndex((item) => (item.images?.[0] ?? '') !== prevImage);
    }
    if (pickIdx === -1) pickIdx = 0;
    arranged.push(pool.splice(pickIdx, 1)[0]);
  }
  return arranged;
}

export function sortCuratedProducts(list) {
  const featured = arrangeDistinctImages(list.filter((product) => Boolean(product.featured)));
  const regular = arrangeDistinctImages(
    list.filter((product) => !product.featured),
    featured,
  );
  return [...featured, ...regular];
}

