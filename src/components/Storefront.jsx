import { useEffect, useRef, useState } from 'react'
import '../Storefront.css'
import { createCompatibleUuid } from '../lib/createCompatibleUuid'
import { filterAndSortProducts, getProductCategories } from '../lib/productCatalog'
import { supabase } from '../lib/supabase'

const PRICE_FORMAT = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
})

const EMPTY_CHECKOUT_FORM = {
  name: '',
  phone: '',
  deliveryDetails: '',
}

// Public storefront views hide stock, so the client fails closed at one unit.
const SAFE_MAX_UNITS_PER_PRODUCT = 1

function getCartItemKey(productId, size, color) {
  return JSON.stringify([productId, size || null, color || null])
}

function getCartProductQuantity(cart, productId) {
  return cart.reduce(
    (total, item) => total + (item.product.id === productId ? item.quantity : 0),
    0,
  )
}

function getOrderErrorMessage(error) {
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    return 'Los pedidos todavía no están activados. El administrador debe ejecutar supabase/orders.sql en Supabase.'
  }
  if (error?.code === 'P0001' && error.message) return error.message
  return error?.message
    ? `No pudimos registrar el pedido. ${error.message}`
    : 'No pudimos registrar el pedido. Revisá tu conexión e intentá nuevamente.'
}

function getStorefrontLoadError(error) {
  const detail = error?.message || ''
  if (/storefront_products\.(category|created_at)/i.test(detail)) {
    return 'La vidriera necesita la migración de categorías. Ejecutá supabase/product-categories.sql en Supabase.'
  }
  return detail || 'Error desconocido.'
}

function Storefront({ slug }) {
  const [status, setStatus] = useState('loading')
  const [store, setStore] = useState(null)
  const [products, setProducts] = useState([])
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [sortBy, setSortBy] = useState('newest')
  const [loadError, setLoadError] = useState('')
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [retryCount, setRetryCount] = useState(0)
  const [cart, setCart] = useState([])
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutForm, setCheckoutForm] = useState(EMPTY_CHECKOUT_FORM)
  const [checkoutError, setCheckoutError] = useState('')
  const [isPlacingOrder, setIsPlacingOrder] = useState(false)
  const [orderConfirmation, setOrderConfirmation] = useState(null)
  const [cartMessage, setCartMessage] = useState('')
  const idempotencyKeyRef = useRef(null)
  const cartQuantity = cart.reduce((total, item) => total + item.quantity, 0)
  const cartTotal = cart.reduce(
    (total, item) => total + Number(item.product.price) * item.quantity,
    0,
  )
  const categories = getProductCategories(products)
  const visibleProducts = filterAndSortProducts(products, {
    search: searchTerm,
    category: selectedCategory,
    sortBy,
  })

  useEffect(() => {
    let isMounted = true

    async function loadStorefront() {
      setStatus('loading')
      setStore(null)
      setProducts([])
      setLoadError('')

      if (!slug) {
        setStatus('unavailable')
        return
      }

      try {
        const { data: storeData, error: storeError } = await supabase
          .from('storefront_stores')
          .select('id, name, slug, description, logo_url')
          .eq('slug', slug)
          .maybeSingle()

        if (storeError) throw storeError
        if (!isMounted) return
        if (!storeData) {
          setStatus('unavailable')
          return
        }

        const { data: productData, error: productsError } = await supabase
          .from('storefront_products')
          .select('id, store_id, name, description, price, image_urls, sizes, colors, category, created_at')
          .eq('store_id', storeData.id)

        if (productsError) throw productsError
        if (!isMounted) return

        setStore(storeData)
        setProducts(productData ?? [])
        setStatus('ready')
      } catch (error) {
        if (!isMounted) return
        setLoadError(getStorefrontLoadError(error))
        setStatus('error')
      }
    }

    loadStorefront()

    return () => {
      isMounted = false
    }
  }, [slug, retryCount])

  useEffect(() => {
    if (!selectedProduct && !cartOpen && !orderConfirmation) return undefined

    function handleKeyDown(event) {
      if (event.key !== 'Escape' || isPlacingOrder) return
      setSelectedProduct(null)
      setCartOpen(false)
      setOrderConfirmation(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedProduct, cartOpen, orderConfirmation, isPlacingOrder])

  function openProduct(product) {
    setSelectedProduct(product)
    setSelectedImageIndex(0)
  }

  function addToCart(product, size, color, quantity = 1) {
    const key = getCartItemKey(product.id, size, color)
    const existingItem = cart.find((item) => item.key === key)
    const productQuantity = getCartProductQuantity(cart, product.id)
    if (productQuantity + quantity > SAFE_MAX_UNITS_PER_PRODUCT) {
      setCartMessage('Por el momento, el límite es 1 unidad por producto.')
      setSelectedProduct(null)
      setCartOpen(true)
      return
    }
    if (!existingItem && cart.length >= 50) {
      setCartMessage('El carrito admite hasta 50 variantes distintas por pedido.')
      setSelectedProduct(null)
      setCartOpen(true)
      return
    }
    if ((existingItem?.quantity ?? 0) + quantity > 99) {
      setCartMessage('El máximo por variante es 99 unidades.')
      setSelectedProduct(null)
      setCartOpen(true)
      return
    }

    idempotencyKeyRef.current = null
    setCartMessage('')
    setCheckoutError('')
    setCheckoutOpen(false)
    setCart((currentCart) => {
      const currentItem = currentCart.find((item) => item.key === key)
      if (currentItem) {
        return currentCart.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + quantity } : item,
        )
      }
      return [...currentCart, { key, product, size, color, quantity }]
    })
    setSelectedProduct(null)
    setCartOpen(true)
  }

  function updateCartQuantity(key, quantity) {
    const item = cart.find((cartItem) => cartItem.key === key)
    if (!item || quantity < 1) return

    const otherVariantQuantity = cart.reduce(
      (total, cartItem) =>
        total + (
          cartItem.product.id === item.product.id && cartItem.key !== key
            ? cartItem.quantity
            : 0
        ),
      0,
    )
    if (otherVariantQuantity + quantity > SAFE_MAX_UNITS_PER_PRODUCT) {
      setCartMessage('Por el momento, el límite es 1 unidad por producto.')
      return
    }

    idempotencyKeyRef.current = null
    setCheckoutError('')
    setCartMessage('')
    setCart((currentCart) =>
      currentCart.map((item) => (item.key === key ? { ...item, quantity } : item)),
    )
  }

  function removeCartItem(key) {
    idempotencyKeyRef.current = null
    setCheckoutError('')
    setCartMessage('')
    setCart((currentCart) => currentCart.filter((item) => item.key !== key))
  }

  function updateCheckoutField(field, value) {
    idempotencyKeyRef.current = null
    setCheckoutError('')
    setCheckoutForm((currentForm) => ({ ...currentForm, [field]: value }))
  }

  async function submitOrder(event) {
    event.preventDefault()
    setCheckoutError('')

    const customerName = checkoutForm.name.trim()
    const customerPhone = checkoutForm.phone.trim()
    const deliveryDetails = checkoutForm.deliveryDetails.trim()

    if (!customerName || !customerPhone || !deliveryDetails) {
      setCheckoutError('Completá tu nombre, teléfono y dirección o forma de entrega.')
      return
    }
    if (!cart.length) {
      setCheckoutError('Agregá al menos un producto antes de confirmar el pedido.')
      return
    }

    setIsPlacingOrder(true)
    try {
      const productIds = [...new Set(cart.map((item) => item.product.id))]
      const { data: availableProducts, error: availabilityError } = await supabase
        .from('storefront_products')
        .select('id')
        .eq('store_id', store.id)
        .in('id', productIds)

      if (availabilityError) throw availabilityError
      const availableProductIds = new Set(
        (availableProducts ?? []).map((product) => product.id),
      )
      if (cart.some((item) => !availableProductIds.has(item.product.id))) {
        setCheckoutError(
          'El stock o la disponibilidad de un producto cambió. Volvé al carrito y revisá tu pedido.',
        )
        return
      }

      const idempotencyKey =
        idempotencyKeyRef.current ?? createCompatibleUuid()
      idempotencyKeyRef.current = idempotencyKey
      const { data, error } = await supabase.rpc('place_store_order', {
        p_store_slug: store.slug,
        p_customer_name: customerName,
        p_customer_phone: customerPhone,
        p_delivery_details: deliveryDetails,
        p_items: cart.map((item) => ({
          product_id: item.product.id,
          size: item.size || null,
          color: item.color || null,
          quantity: item.quantity,
        })),
        p_idempotency_key: idempotencyKey,
      })

      if (error) throw error
      const orderResult = Array.isArray(data) ? data[0] : data
      const confirmedTotal = Number(orderResult?.total)
      if (!orderResult?.order_id || !Number.isFinite(confirmedTotal)) {
        throw new Error('Supabase no devolvió la confirmación del pedido.')
      }

      setOrderConfirmation({
        total: confirmedTotal,
        orderId: orderResult.order_id,
      })
      setCart([])
      setCartOpen(false)
      setCheckoutOpen(false)
      setCheckoutForm(EMPTY_CHECKOUT_FORM)
      idempotencyKeyRef.current = null
    } catch (error) {
      setCheckoutError(getOrderErrorMessage(error))
    } finally {
      setIsPlacingOrder(false)
    }
  }

  if (status === 'loading') {
    return (
      <main className="storefront-page">
        <div className="storefront-state" role="status" aria-live="polite">
          <span className="storefront-spinner" aria-hidden="true" />
          <p>Cargando tienda...</p>
        </div>
      </main>
    )
  }

  if (status === 'unavailable') {
    return <StorefrontMessage
      eyebrow="VIDRIERA NO DISPONIBLE"
      title="Esta tienda no está disponible"
      description="Puede que el enlace sea incorrecto o que la tienda todavía no esté publicada."
    />
  }

  if (status === 'error') {
    return (
      <StorefrontMessage
        eyebrow="NO SE PUDO CARGAR"
        title="No pudimos abrir esta tienda"
        description={`Ocurrió un error al consultar la vidriera: ${loadError}`}
        action={
          <button
            type="button"
            className="storefront-retry"
            onClick={() => setRetryCount((count) => count + 1)}
          >
            Reintentar
          </button>
        }
      />
    )
  }

  return (
    <main className="storefront-page">
      <header className="storefront-topbar">
        <a className="storefront-brand" href={`${import.meta.env.BASE_URL}tienda/${encodeURIComponent(store?.slug || slug || "")}`} aria-label="Volver a esta tienda">
          tiendify<span>.</span>
        </a>
        <span className="storefront-topbar-label">TIENDA ONLINE</span>
        <button
          type="button"
          className="storefront-cart-trigger"
          onClick={() => {
            setCartMessage('')
            setCartOpen(true)
          }}
          aria-label={`Abrir carrito, ${cartQuantity} productos`}
        >
          <span aria-hidden="true">▣</span>
          <span>Carrito</span>
          <span className="storefront-cart-count">{cartQuantity}</span>
        </button>
      </header>

      <div className="storefront-content">
        <section className="storefront-identity">
          {store.logo_url ? (
            <img className="storefront-logo" src={store.logo_url} alt={`Logo de ${store.name}`} />
          ) : (
            <div className="storefront-logo-placeholder" aria-hidden="true">
              {store.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="storefront-identity-copy">
            <span className="storefront-eyebrow">TIENDA</span>
            <h1>{store.name}</h1>
            {store.description && <p>{store.description}</p>}
          </div>
        </section>

        <section className="storefront-catalog" aria-labelledby="storefront-catalog-title">
          <div className="storefront-section-heading">
            <div>
              <span className="storefront-eyebrow">CATÁLOGO</span>
              <h2 id="storefront-catalog-title">Productos</h2>
            </div>
            <span className="storefront-product-count">
              {visibleProducts.length} de {products.length} productos
            </span>
          </div>

          {products.length > 0 ? (
            <>
              <div className="storefront-catalog-tools">
                <label className="storefront-search-field">
                  Buscar productos
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Nombre del producto"
                  />
                </label>
                <label className="storefront-sort-field">
                  Ordenar por
                  <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                    <option value="newest">Más recientes</option>
                    <option value="price-asc">Precio: menor a mayor</option>
                    <option value="price-desc">Precio: mayor a menor</option>
                  </select>
                </label>
                <div
                  className="storefront-category-list"
                  role="group"
                  aria-label="Categorías"
                >
                  <button
                    type="button"
                    className={selectedCategory === 'all' ? 'selected' : ''}
                    aria-pressed={selectedCategory === 'all'}
                    onClick={() => setSelectedCategory('all')}
                  >
                    Todos
                  </button>
                  {categories.map((category) => (
                    <button
                      type="button"
                      key={category}
                      className={selectedCategory === category ? 'selected' : ''}
                      aria-pressed={selectedCategory === category}
                      onClick={() => setSelectedCategory(category)}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              </div>

              {visibleProducts.length > 0 ? (
                <div className="storefront-product-grid">
                  {visibleProducts.map((product) => (
                    <button
                      type="button"
                      className="storefront-product-card"
                      key={product.id}
                      onClick={() => openProduct(product)}
                      aria-label={`Ver detalles de ${product.name}`}
                    >
                      <span className="storefront-product-image">
                        {product.image_urls?.[0] ? (
                          <img src={product.image_urls[0]} alt="" loading="lazy" />
                        ) : (
                          <span className="storefront-image-placeholder" aria-hidden="true">◇</span>
                        )}
                        <span className="storefront-product-open">Ver producto</span>
                      </span>
                      <span className="storefront-product-copy">
                        <strong>{product.name}</strong>
                        {product.category && (
                          <span className="storefront-product-category">
                            {product.category}
                          </span>
                        )}
                        <span className="storefront-product-price">
                          {PRICE_FORMAT.format(Number(product.price))}
                        </span>
                        {(product.sizes?.length > 0 || product.colors?.length > 0) && (
                          <span className="storefront-product-variants">
                            {[product.sizes?.length && 'Talles', product.colors?.length && 'Colores']
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="storefront-empty">
                  <span aria-hidden="true">⌕</span>
                  <h3>No encontramos productos</h3>
                  <p>Probá con otra búsqueda o categoría.</p>
                  <button
                    type="button"
                    className="storefront-filter-reset"
                    onClick={() => {
                      setSearchTerm('')
                      setSelectedCategory('all')
                    }}
                  >
                    Limpiar filtros
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="storefront-empty">
              <span aria-hidden="true">◇</span>
              <h3>Próximamente</h3>
              <p>Esta tienda todavía no tiene productos disponibles.</p>
            </div>
          )}
        </section>
      </div>

      <footer className="storefront-footer">
        <a className="storefront-brand" href={`${import.meta.env.BASE_URL}tienda/${encodeURIComponent(store?.slug || slug || "")}`} aria-label="Volver a esta tienda">
          tiendify<span>.</span>
        </a>
        <span>Una tienda online independiente</span>
        <span>
          ¿Querés tener tu propia tienda online?{' '}
          <a className="storefront-home-link" href={import.meta.env.BASE_URL}>
            Creá la tuya en Tiendify
          </a>
        </span>
      </footer>

      {selectedProduct && (
        <ProductDetailsDialog
          key={selectedProduct.id}
          product={selectedProduct}
          maxQuantity={Math.max(
            0,
            SAFE_MAX_UNITS_PER_PRODUCT - getCartProductQuantity(cart, selectedProduct.id),
          )}
          imageIndex={selectedImageIndex}
          onImageSelect={setSelectedImageIndex}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={addToCart}
        />
      )}
      {cartOpen && (
        <CartDialog
          cart={cart}
          total={cartTotal}
          checkoutOpen={checkoutOpen}
          checkoutForm={checkoutForm}
          onCheckoutFieldChange={updateCheckoutField}
          checkoutError={checkoutError}
          cartMessage={cartMessage}
          isPlacingOrder={isPlacingOrder}
          onClose={() => setCartOpen(false)}
          onCheckout={() => {
            setCheckoutError('')
            setCheckoutOpen(true)
          }}
          onBack={() => {
            setCheckoutError('')
            setCheckoutOpen(false)
          }}
          onSubmit={submitOrder}
          onQuantityChange={updateCartQuantity}
          onRemove={removeCartItem}
        />
      )}
      {orderConfirmation && (
        <OrderConfirmationDialog
          total={orderConfirmation.total}
          orderId={orderConfirmation.orderId}
          onClose={() => setOrderConfirmation(null)}
        />
      )}
    </main>
  )
}

function StorefrontMessage({ eyebrow, title, description, action }) {
  return (
    <main className="storefront-page">
      <header className="storefront-topbar">
        <a className="storefront-brand" href={import.meta.env.BASE_URL} aria-label="Tiendify, inicio">
          tiendify<span>.</span>
        </a>
      </header>
      <section className="storefront-message" role="status">
        <div className="storefront-message-mark" aria-hidden="true">t.</div>
        <span className="storefront-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
        {action}
        <a className="storefront-home-link" href={import.meta.env.BASE_URL}>Volver a Tiendify</a>
      </section>
    </main>
  )
}

function ProductDetailsDialog({
  product,
  maxQuantity,
  imageIndex,
  onImageSelect,
  onClose,
  onAddToCart,
}) {
  const [selectedSize, setSelectedSize] = useState('')
  const [selectedColor, setSelectedColor] = useState('')
  const [quantity, setQuantity] = useState(maxQuantity > 0 ? 1 : 0)
  const images = product.image_urls ?? []
  const activeImage = images[imageIndex]
  const canAddToCart = Boolean(maxQuantity > 0) &&
    (!product.sizes?.length || selectedSize) &&
    (!product.colors?.length || selectedColor)

  return (
    <div
      className="storefront-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="storefront-product-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="storefront-product-title"
      >
        <button
          type="button"
          className="storefront-dialog-close"
          aria-label="Cerrar detalles"
          onClick={onClose}
        >
          ×
        </button>
        <div className="storefront-product-gallery">
          <div className="storefront-detail-image">
            {activeImage ? (
              <img src={activeImage} alt={product.name} />
            ) : (
              <span className="storefront-image-placeholder" aria-hidden="true">◇</span>
            )}
          </div>
          {images.length > 1 && (
            <div className="storefront-thumbnails" aria-label="Fotografías del producto">
              {images.map((image, index) => (
                <button
                  type="button"
                  className={index === imageIndex ? 'active' : ''}
                  key={`${image}-${index}`}
                  onClick={() => onImageSelect(index)}
                  aria-label={`Ver foto ${index + 1}`}
                  aria-pressed={index === imageIndex}
                >
                  <img src={image} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="storefront-product-details">
          <span className="storefront-eyebrow">DETALLE DEL PRODUCTO</span>
          <h2 id="storefront-product-title">{product.name}</h2>
          <p className="storefront-detail-price">
            {PRICE_FORMAT.format(Number(product.price))}
          </p>
          {product.description && (
            <p className="storefront-detail-description">{product.description}</p>
          )}
          {product.sizes?.length > 0 && (
            <fieldset className="storefront-option-group">
              <legend>Elegí un talle</legend>
              <div className="storefront-option-list">
                {product.sizes.map((size) => (
                  <button
                    type="button"
                    className={`storefront-option${selectedSize === size ? ' selected' : ''}`}
                    key={size}
                    onClick={() => setSelectedSize(size)}
                    aria-pressed={selectedSize === size}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {product.colors?.length > 0 && (
            <fieldset className="storefront-option-group">
              <legend>Elegí un color</legend>
              <div className="storefront-option-list">
                {product.colors.map((color) => (
                  <button
                    type="button"
                    className={`storefront-option${selectedColor === color ? ' selected' : ''}`}
                    key={color}
                    onClick={() => setSelectedColor(color)}
                    aria-pressed={selectedColor === color}
                  >
                    {color}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <div className="storefront-detail-quantity">
            <h3>Cantidad</h3>
            <div className="storefront-detail-quantity-control" role="group" aria-label="Cantidad">
              <button
                type="button"
                aria-label="Quitar una unidad"
                onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                disabled={quantity <= 1}
              >
                −
              </button>
              <output aria-live="polite">{quantity}</output>
              <button
                type="button"
                aria-label="Agregar una unidad"
                onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))}
                disabled={quantity >= maxQuantity}
              >
                +
              </button>
            </div>
          </div>
          <p className="storefront-stock-note" role="status">
            {maxQuantity === 0
              ? 'Ya alcanzaste el límite de compra de este producto.'
              : 'Por el momento, podés agregar hasta 1 unidad de este producto.'}
          </p>
          <button
            type="button"
            className="storefront-primary-button storefront-add-to-cart"
            onClick={() => onAddToCart(product, selectedSize, selectedColor, quantity)}
            disabled={!canAddToCart}
          >
            Agregar al carrito
          </button>
          {maxQuantity > 0 && !canAddToCart && (
            <p className="storefront-variant-hint">Elegí las opciones del producto para continuar.</p>
          )}
        </div>
      </section>
    </div>
  )
}

function CartDialog({
  cart,
  total,
  checkoutOpen,
  checkoutForm,
  onCheckoutFieldChange,
  checkoutError,
  cartMessage,
  isPlacingOrder,
  onClose,
  onCheckout,
  onBack,
  onSubmit,
  onQuantityChange,
  onRemove,
}) {
  return (
    <div
      className="storefront-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPlacingOrder) onClose()
      }}
    >
      <section
        className="storefront-cart-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="storefront-cart-title"
      >
        <header className="storefront-cart-heading">
          <div>
            <span className="storefront-eyebrow">
              {checkoutOpen ? 'DATOS DE CONTACTO' : 'TU COMPRA'}
            </span>
            <h2 id="storefront-cart-title">
              {checkoutOpen ? 'Finalizar pedido' : 'Carrito'}
            </h2>
          </div>
          <button
            type="button"
            className="storefront-dialog-close"
            aria-label="Cerrar carrito"
            onClick={onClose}
            disabled={isPlacingOrder}
          >
            ×
          </button>
        </header>

        {cart.length === 0 ? (
          <div className="storefront-cart-empty">
            <span aria-hidden="true">▣</span>
            <h3>Tu carrito está vacío</h3>
            <p>Explorá el catálogo y agregá los productos que te interesan.</p>
            <button type="button" className="storefront-primary-button" onClick={onClose}>
              Seguir mirando
            </button>
          </div>
        ) : checkoutOpen ? (
          <form className="storefront-checkout-form" onSubmit={onSubmit} noValidate>
            <div className="storefront-checkout-summary">
              <strong>Resumen del pedido</strong>
              {cart.map((item) => (
                <div className="storefront-summary-line" key={item.key}>
                  <div className="storefront-summary-copy">
                    <div className="storefront-summary-product">
                      <span>{item.quantity} ×</span>
                      <strong>{item.product.name}</strong>
                    </div>
                    {(item.size || item.color) && (
                      <div className="storefront-summary-variants">
                        {item.size && <span>Talle: {item.size}</span>}
                        {item.color && <span>Color: {item.color}</span>}
                      </div>
                    )}
                  </div>
                  <strong className="storefront-summary-price">
                    {PRICE_FORMAT.format(Number(item.product.price) * item.quantity)}
                  </strong>
                </div>
              ))}
              <div className="storefront-total-line">
                <span>Total estimado</span>
                <strong>{PRICE_FORMAT.format(total)}</strong>
              </div>
            </div>

            <label className="storefront-form-field">
              Nombre y apellido
              <input
                type="text"
                autoComplete="name"
                maxLength={120}
                value={checkoutForm.name}
                onChange={(event) =>
                  onCheckoutFieldChange('name', event.target.value)
                }
                required
              />
            </label>
            <label className="storefront-form-field">
              Teléfono
              <input
                type="tel"
                autoComplete="tel"
                maxLength={40}
                value={checkoutForm.phone}
                onChange={(event) =>
                  onCheckoutFieldChange('phone', event.target.value)
                }
                required
              />
            </label>
            <label className="storefront-form-field">
              Dirección o forma de entrega
              <textarea
                rows="3"
                autoComplete="street-address"
                maxLength={500}
                value={checkoutForm.deliveryDetails}
                onChange={(event) =>
                  onCheckoutFieldChange('deliveryDetails', event.target.value)
                }
                required
              />
            </label>

            <p className="storefront-payment-note">
              El pedido quedará pendiente. El vendedor coordinará el pago y la entrega.
            </p>
            {checkoutError && (
              <p className="storefront-form-message error" role="alert">
                {checkoutError}
              </p>
            )}
            <div className="storefront-cart-actions">
              <button
                type="button"
                className="storefront-secondary-button"
                onClick={onBack}
                disabled={isPlacingOrder}
              >
                Volver al carrito
              </button>
              <button
                type="submit"
                className="storefront-primary-button"
                disabled={isPlacingOrder}
              >
                {isPlacingOrder ? 'Enviando pedido...' : 'Confirmar pedido'}
              </button>
            </div>
          </form>
        ) : (
          <>
            {cartMessage && (
              <p className="storefront-form-message" role="status">{cartMessage}</p>
            )}
            <ul className="storefront-cart-items">
              {cart.map((item) => (
                <li className="storefront-cart-item" key={item.key}>
                  {item.product.image_urls?.[0] ? (
                    <img src={item.product.image_urls[0]} alt="" />
                  ) : (
                    <span className="storefront-cart-image-placeholder" aria-hidden="true">◇</span>
                  )}
                  <div className="storefront-cart-item-copy">
                    <strong>{item.product.name}</strong>
                    {item.size && <span>Talle: {item.size}</span>}
                    {item.color && <span>Color: {item.color}</span>}
                    <span>{PRICE_FORMAT.format(Number(item.product.price))} c/u</span>
                  </div>
                  <div className="storefront-quantity-control" aria-label="Cantidad">
                    <button
                      type="button"
                      aria-label={`Quitar una unidad de ${item.product.name}`}
                      onClick={() => onQuantityChange(item.key, item.quantity - 1)}
                      disabled={item.quantity <= 1}
                    >
                      −
                    </button>
                    <span aria-live="polite">{item.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Agregar una unidad de ${item.product.name}`}
                      onClick={() => onQuantityChange(item.key, item.quantity + 1)}
                      disabled={
                        getCartProductQuantity(cart, item.product.id) >=
                        SAFE_MAX_UNITS_PER_PRODUCT
                      }
                      title="Límite de 1 unidad por producto"
                    >
                      +
                    </button>
                  </div>
                  <strong className="storefront-cart-line-total">
                    {PRICE_FORMAT.format(Number(item.product.price) * item.quantity)}
                  </strong>
                  <button
                    type="button"
                    className="storefront-remove-item"
                    onClick={() => onRemove(item.key)}
                    aria-label={`Quitar ${item.product.name} del carrito`}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
            <div className="storefront-cart-totals">
              <div><span>Subtotal</span><strong>{PRICE_FORMAT.format(total)}</strong></div>
              <div className="storefront-total-line">
                <span>Total</span><strong>{PRICE_FORMAT.format(total)}</strong>
              </div>
              <small>
                El carrito admite hasta 1 unidad por producto. La disponibilidad se valida nuevamente al confirmar.
              </small>
            </div>
            <button
              type="button"
              className="storefront-primary-button storefront-checkout-button"
              onClick={onCheckout}
            >
              Continuar con mis datos
            </button>
          </>
        )}
      </section>
    </div>
  )
}

function OrderConfirmationDialog({ total, orderId, onClose }) {
  return (
    <div className="storefront-modal-overlay">
      <section
        className="storefront-order-confirmation"
        role="dialog"
        aria-modal="true"
        aria-labelledby="storefront-order-confirmation-title"
      >
        <div className="storefront-confirmation-mark" aria-hidden="true">✓</div>
        <span className="storefront-eyebrow">PEDIDO RECIBIDO</span>
        <h2 id="storefront-order-confirmation-title">¡Gracias por tu compra!</h2>
        <p>Tu pedido quedó pendiente. El vendedor se pondrá en contacto para coordinar el pago y la entrega.</p>
        <p className="storefront-order-reference">
          Referencia: <strong>{orderId.slice(0, 8).toUpperCase()}</strong>
        </p>
        <div className="storefront-confirmation-total">
          <span>Total confirmado</span>
          <strong>{PRICE_FORMAT.format(total)}</strong>
        </div>
        <button type="button" className="storefront-primary-button" onClick={onClose}>
          Volver a la tienda
        </button>
      </section>
    </div>
  )
}

export default Storefront

