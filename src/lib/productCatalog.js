export const PRODUCT_CATEGORIES = ['Conjuntos']

export function getProductCategories(products) {
  const existingCategories = products
    .map((product) => product.category?.trim())
    .filter(Boolean)

  return [
    ...PRODUCT_CATEGORIES,
    ...new Set(
      existingCategories.filter(
        (category) => !PRODUCT_CATEGORIES.includes(category),
      ),
    ),
  ]
}

function normalizeSearch(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function filterAndSortProducts(
  products,
  { search = '', category = 'all', sortBy = 'newest' } = {},
) {
  const normalizedSearch = normalizeSearch(search)
  const filtered = products.filter((product) => (
    (category === 'all' || product.category === category) &&
    (!normalizedSearch || normalizeSearch(product.name).includes(normalizedSearch))
  ))

  return filtered.sort((first, second) => {
    if (sortBy === 'price-asc') {
      return Number(first.price) - Number(second.price)
    }
    if (sortBy === 'price-desc') {
      return Number(second.price) - Number(first.price)
    }

    return (
      (Date.parse(second.created_at) || 0) -
        (Date.parse(first.created_at) || 0) ||
      first.name.localeCompare(second.name, 'es')
    )
  })
}
