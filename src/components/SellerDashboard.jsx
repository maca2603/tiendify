import { useEffect, useState } from 'react'
import '../Dashboard.css'
import { createCompatibleUuid } from '../lib/createCompatibleUuid'
import { prepareImageForUpload } from '../lib/prepareImageForUpload'
import { getProductCategories } from '../lib/productCatalog'
import { resolveStorePublicUrl } from '../lib/publicUrls'
import {
  getStoreAdministrationPath,
  matchesRequiredStoreSlug,
} from '../lib/storeRoutes'
import { supabase } from '../lib/supabase'
import { createWhatsAppLink } from '../lib/whatsapp'

const STORAGE_BUCKET = 'tiendify-media'
const NAV_ITEMS = [
  { id: 'home', label: 'Inicio', icon: '⌂' },
  { id: 'store', label: 'Mi tienda', icon: '▣' },
  { id: 'products', label: 'Productos', icon: '◇' },
  { id: 'orders', label: 'Pedidos', icon: '▤' },
  { id: 'stats', label: 'Estadísticas', icon: '▥' },
  { id: 'settings', label: 'Configuración', icon: '⚙' },
]

const EMPTY_PRODUCT = {
  name: '',
  description: '',
  price: '',
  category: '',
  image_urls: [],
  sizes: '',
  colors: '',
  stock: '0',
  is_available: true,
}

function isMissingSchema(error) {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    error?.code === 'PGRST202' ||
    error?.message?.includes('Could not find the function') ||
    error?.message?.includes('Could not find the table')
  )
}

function slugify(value) {
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return slug || 'tienda'
}

function splitList(value) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function getOrderStatusLabel(status) {
  return {
    pending: 'Pendiente',
    confirmed: 'Confirmado',
    delivered: 'Entregado',
    cancelled: 'Cancelado',
  }[status] ?? 'Desconocido'
}

function formatPrice(value) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)
}

function getImageExtension(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extension)) return extension
  if (file.type === 'image/jpeg') return 'jpg'
  if (file.type === 'image/png') return 'png'
  if (file.type === 'image/webp') return 'webp'
  if (file.type === 'image/gif') return 'gif'
  return null
}

async function fetchSellerStore() {
  const { data, error } = await supabase.rpc('seller_get_my_store')
  if (error) throw error
  return data?.[0] ?? null
}

async function fetchSellerProducts() {
  const { data, error } = await supabase.rpc('seller_get_my_products')
  if (error) throw error
  return data ?? []
}

async function fetchSellerSubscription() {
  const { data, error } = await supabase.rpc('seller_get_my_subscription')
  if (error) throw error
  return data?.[0] ?? null
}

async function fetchSellerOrders() {
  const { data, error } = await supabase.rpc('seller_get_my_orders')
  if (error) throw error
  return data ?? []
}

function SellerDashboard({
  user,
  requiredAdminSlug = null,
  onSignOut,
  isSigningOut,
  message,
}) {
  const [activeSection, setActiveSection] = useState('home')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [adminAccessDenied, setAdminAccessDenied] = useState(false)
  const [store, setStore] = useState(null)
  const [products, setProducts] = useState([])
  const [subscription, setSubscription] = useState(null)
  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersSchemaMissing, setOrdersSchemaMissing] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [ordersReloadKey, setOrdersReloadKey] = useState(0)
  const [updatingOrderId, setUpdatingOrderId] = useState(null)
  const [orderToCancel, setOrderToCancel] = useState(null)
  const [dashboardError, setDashboardError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [storeForm, setStoreForm] = useState({
    name: user.user_metadata?.store_name ?? '',
    description: '',
    logo_url: '',
    is_published: false,
  })
  const [savingStore, setSavingStore] = useState(false)
  const [storeImageUploading, setStoreImageUploading] = useState(false)
  const [productDialog, setProductDialog] = useState(null)
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT)
  const [productDialogFeedback, setProductDialogFeedback] = useState(null)
  const [savingProduct, setSavingProduct] = useState(false)
  const [productImagesUploading, setProductImagesUploading] = useState(false)
  const [productToDelete, setProductToDelete] = useState(null)
  const [deletingProduct, setDeletingProduct] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState('')

  useEffect(() => {
    let isMounted = true

    async function loadDashboard() {
      setLoading(true)
      setDashboardError('')
      setSchemaMissing(false)
      setAdminAccessDenied(false)

      const storeData = await fetchSellerStore()

      if (!isMounted) return
      if (!matchesRequiredStoreSlug(requiredAdminSlug, storeData)) {
        setAdminAccessDenied(true)
        setLoading(false)
        return
      }

      setStore(storeData)
      if (storeData) {
        setStoreForm({
          name: storeData.name,
          description: storeData.description ?? '',
          logo_url: storeData.logo_url ?? '',
          is_published: storeData.is_published,
        })

        const productData = await fetchSellerProducts()
        const subscriptionData = await fetchSellerSubscription()

        if (!isMounted) return

        setProducts(productData)
        setSubscription(subscriptionData)
      }

      setLoading(false)
    }

    loadDashboard().catch((error) => {
      if (!isMounted) return
      if (isMissingSchema(error)) {
        setSchemaMissing(true)
      } else {
        setDashboardError(error.message || 'No pudimos cargar los datos de tu tienda.')
      }
      setLoading(false)
    })

    return () => {
      isMounted = false
    }
  }, [requiredAdminSlug, user.id])

  useEffect(() => {
    if (!store?.id || !['home', 'orders'].includes(activeSection)) return undefined

    let isMounted = true
    async function loadOrders() {
      setOrdersLoading(true)
      setOrdersError('')
      setOrdersSchemaMissing(false)
      try {
        const orderData = await fetchSellerOrders()
        if (isMounted) setOrders(orderData)
      } catch (error) {
        if (!isMounted) return
        if (isMissingSchema(error)) {
          setOrdersSchemaMissing(true)
        } else {
          setOrdersError(error.message || 'No pudimos cargar tus pedidos.')
        }
      } finally {
        if (isMounted) setOrdersLoading(false)
      }
    }

    loadOrders()
    return () => {
      isMounted = false
    }
  }, [activeSection, store?.id, user.id, ordersReloadKey])

  const availableProducts = products.filter(
    (product) => product.is_available && product.stock > 0,
  ).length
  const publicStoreLink = store
    ? resolveStorePublicUrl(store.slug)
    : { url: null, error: null }
  const publicStoreUrl = publicStoreLink.url
  const adminStorePath = store ? getStoreAdministrationPath() : null
  const productCategories = getProductCategories(products)
  const canCopyStoreUrl = Boolean(publicStoreUrl && store?.is_published)
  const fullName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'vendedor'
  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection)

  function showError(error, fallback) {
      const detail = error?.message || (typeof error === 'string' ? error : '')
    setFeedback({
      type: 'error',
        text: detail ? `${fallback} ${detail}` : fallback,
    })
  }

  async function uploadImage(file, folder) {
    const image = await prepareImageForUpload(file)
    const extension = getImageExtension(image)
    if (!extension) throw new Error('Elegí una imagen JPG, PNG, WEBP o GIF.')

    const path = `${user.id}/${folder}/${createCompatibleUuid()}.${extension}`
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, image, {
        contentType: image.type || `image/${extension === 'jpg' ? 'jpeg' : extension}`,
        upsert: false,
      })

    if (error) throw error

    const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path)
    return data.publicUrl
  }

  async function handleStoreSubmit(event) {
    event.preventDefault()
    if (!storeForm.name.trim()) {
      setFeedback({ type: 'error', text: 'Ingresá el nombre de tu tienda.' })
      return
    }

    setSavingStore(true)
    setFeedback(null)

    try {
      if (!store) {
        const storeData = {
          owner_id: user.id,
          name: storeForm.name.trim(),
          description: storeForm.description.trim(),
          logo_url: storeForm.logo_url || null,
        }
        let createdStore = false
        let savedStore = null
        const baseSlug = slugify(storeForm.name)

        for (let attempt = 0; attempt < 5; attempt += 1) {
          const slug =
            attempt === 0
              ? baseSlug
              : `${baseSlug}-${createCompatibleUuid().slice(-8)}`
          const { error } = await supabase
            .from('stores')
            .insert({ ...storeData, slug })

          if (!error) {
            createdStore = true
            break
          }
          if (error.code !== '23505') throw error

          savedStore = await fetchSellerStore()
          if (savedStore) break
        }

        if (!createdStore && !savedStore) {
          throw new Error('No pudimos generar un enlace único para tu tienda. Intentá nuevamente.')
        }

        savedStore = savedStore ?? await fetchSellerStore()
        if (!savedStore) throw new Error('No pudimos recuperar los datos de la tienda creada.')
        setStore(savedStore)
        setStoreForm({
          name: savedStore.name,
          description: savedStore.description ?? '',
          logo_url: savedStore.logo_url ?? '',
          is_published: savedStore.is_published,
        })
        setFeedback({
          type: 'success',
          text: createdStore
            ? 'Tu tienda quedó guardada.'
            : 'Ya tenés una tienda asociada a esta cuenta; cargamos sus datos.',
        })
      } else {
        const updates = {
          name: storeForm.name.trim(),
          description: storeForm.description.trim(),
          logo_url: storeForm.logo_url || null,
          is_published: storeForm.is_published,
        }
        const { data, error } = await supabase
          .from('stores')
          .update(updates)
          .eq('id', store.id)
          .select('id')
          .maybeSingle()

        if (error) throw error
        if (!data) throw new Error('No encontramos tu tienda para actualizarla.')
        setStore((currentStore) => ({ ...currentStore, ...updates }))
        const visibilityChanged = updates.is_published !== store.is_published
        setFeedback({
          type: 'success',
          text: visibilityChanged
            ? updates.is_published
              ? 'Tu tienda quedó publicada.'
              : 'Tu tienda quedó oculta.'
            : 'Los datos de tu tienda se actualizaron.',
        })
      }
    } catch (error) {
      showError(error, 'No pudimos guardar tu tienda.')
    } finally {
      setSavingStore(false)
    }
  }

  async function handleStoreImage(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setStoreImageUploading(true)
    setFeedback(null)

    try {
      const logoUrl = await uploadImage(file, store?.id ?? 'store')
      setStoreForm((current) => ({ ...current, logo_url: logoUrl }))
      setFeedback({ type: 'success', text: 'La imagen está lista. Guardá la tienda para aplicar el cambio.' })
    } catch (error) {
      showError(error, 'No pudimos subir la imagen.')
    } finally {
      setStoreImageUploading(false)
    }
  }

  function openProductDialog(product = null) {
    if (!product && !subscription?.can_add_products) {
      setFeedback({
        type: 'error',
        text: 'Alcanzaste el límite de 20 productos del plan Gratis. Eliminá algún producto o pasate a Premium para agregar más.',
      })
      return
    }
    setProductDialog(product ? 'edit' : 'create')
    setProductForm(
      product
        ? {
            name: product.name,
            description: product.description ?? '',
            price: String(product.price),
            category: product.category ?? '',
            image_urls: product.image_urls ?? [],
            sizes: (product.sizes ?? []).join(', '),
            colors: (product.colors ?? []).join(', '),
            stock: String(product.stock),
            is_available: product.is_available,
            id: product.id,
          }
        : EMPTY_PRODUCT,
    )
    setFeedback(null)
    setProductDialogFeedback(null)
  }

  async function handleProductImages(event) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!files.length || !store) return

    setProductImagesUploading(true)
    setProductDialogFeedback(null)

    try {
      const urls = []
      for (const file of files) {
        urls.push(await uploadImage(file, `${store.id}/products`))
      }
      setProductForm((current) => ({
        ...current,
        image_urls: [...current.image_urls, ...urls],
      }))
      setProductDialogFeedback({ type: 'success', text: 'Las fotos se agregaron al producto.' })
    } catch (error) {
      const detail = error?.message || 'Revisá el tipo y el tamaño de las imágenes.'
      setProductDialogFeedback({
        type: 'error',
        text: `No pudimos subir todas las fotos. ${detail}`,
      })
    } finally {
      setProductImagesUploading(false)
    }
  }

  async function handleProductSubmit(event) {
    event.preventDefault()
    if (!store) return

    const price = Number(productForm.price)
    const stock = Number(productForm.stock)
    if (!productForm.name.trim()) {
      setProductDialogFeedback({ type: 'error', text: 'Ingresá el nombre del producto.' })
      return
    }
    if (!productForm.price.trim() || !Number.isFinite(price) || price < 0) {
      setProductDialogFeedback({ type: 'error', text: 'Ingresá un precio válido.' })
      return
    }
    if (!productForm.stock.trim() || !Number.isInteger(stock) || stock < 0) {
      setProductDialogFeedback({
        type: 'error',
        text: 'Ingresá una cantidad de stock entera igual o mayor que cero.',
      })
      return
    }

    setSavingProduct(true)
    setProductDialogFeedback(null)

    const payload = {
      store_id: store.id,
      name: productForm.name.trim(),
      description: productForm.description.trim(),
      price,
      category: productForm.category.trim() || null,
      image_urls: productForm.image_urls,
      sizes: splitList(productForm.sizes),
      colors: splitList(productForm.colors),
      stock,
      is_available: productForm.is_available,
    }

    try {
      const query =
        productDialog === 'edit'
          ? supabase
              .from('products')
              .update(payload)
              .eq('id', productForm.id)
              .eq('store_id', store.id)
          : supabase.from('products').insert(payload)
      const { data, error } = await query.select('id').maybeSingle()

      if (error) throw error
      if (!data) throw new Error('No se confirmó el guardado del producto.')
      const savedProducts = await fetchSellerProducts()
      const updatedSubscription = await fetchSellerSubscription()

      setProducts(savedProducts)
      setSubscription(updatedSubscription)
      setProductDialog(null)
      setFeedback({
        type: 'success',
        text: productDialog === 'edit' ? 'El producto se actualizó.' : 'El producto se agregó.',
      })
    } catch (error) {
      const detail = error?.message || ''
      const missingCategory = /category/i.test(detail) &&
        /(column|does not exist|could not find|not found)/i.test(detail)
      setProductDialogFeedback({
        type: 'error',
        text: missingCategory
          ? 'La base necesita la migración de categorías. Ejecutá supabase/product-categories.sql en Supabase.'
          : detail
          ? `No pudimos guardar el producto. ${detail}`
          : 'No pudimos guardar el producto.',
      })
    } finally {
      setSavingProduct(false)
    }
  }

  function handleDeleteProduct(product) {
    setFeedback(null)
    setProductToDelete(product)
  }

  async function confirmDeleteProduct() {
    if (!productToDelete || !store) return

    setDeletingProduct(true)
    try {
      const { data, error } = await supabase
        .from('products')
        .delete()
        .eq('id', productToDelete.id)
        .eq('store_id', store.id)
        .select('id')
        .maybeSingle()

      if (error) throw error
      if (!data) throw new Error('El producto ya no existe o no tenés permiso para eliminarlo.')

      setProducts((current) => current.filter((item) => item.id !== productToDelete.id))
      setSubscription(await fetchSellerSubscription())
      setProductToDelete(null)
      setFeedback({ type: 'success', text: 'El producto se eliminó.' })
    } catch (error) {
      setProductToDelete(null)
      showError(error, 'No pudimos eliminar el producto.')
    } finally {
      setDeletingProduct(false)
    }
  }

  async function copyStoreUrl() {
    if (!canCopyStoreUrl) return

    try {
      await navigator.clipboard.writeText(publicStoreUrl)
      setCopyFeedback('Enlace copiado')
      window.setTimeout(() => setCopyFeedback(''), 2200)
    } catch (error) {
      showError(error, 'No pudimos copiar el enlace.')
    }
  }

  async function shareStoreUrl() {
    if (!canCopyStoreUrl) return

    if (typeof navigator.share !== 'function') {
      await copyStoreUrl()
      return
    }

    try {
      await navigator.share({
        title: store.name,
        text: `Visitá ${store.name}`,
        url: publicStoreUrl,
      })
    } catch (error) {
      if (error?.name !== 'AbortError') {
        showError(error, 'No pudimos compartir el enlace.')
      }
    }
  }

  function selectSection(section) {
    setActiveSection(section)
    setMobileMenuOpen(false)
    setFeedback(null)
  }

  async function updateOrderStatus(orderId, status) {
    setUpdatingOrderId(orderId)
    setFeedback(null)
    try {
      const { error } = await supabase.rpc('seller_set_order_status', {
        p_order_id: orderId,
        p_status: status,
      })
      if (error) throw error
      setOrdersReloadKey((current) => current + 1)
      setOrderToCancel(null)
      setFeedback({
        type: 'success',
        text: status === 'cancelled'
          ? 'El pedido se canceló y el stock se restituyó cuando el producto sigue existiendo.'
          : `El pedido quedó ${getOrderStatusLabel(status).toLowerCase()}.`,
      })
    } catch (error) {
      showError(error, 'No pudimos actualizar el estado del pedido.')
    } finally {
      setUpdatingOrderId(null)
    }
  }

  if (adminAccessDenied) {
    return (
      <main className="admin-access-denied" role="status">
        <span className="seller-brand">tiendify<span>.</span></span>
        <span className="section-eyebrow">ACCESO RESTRINGIDO</span>
        <h1>Esta administración no está disponible para tu cuenta</h1>
        <p>
          La sesión actual no corresponde al propietario de esta tienda.
          No se mostró información del panel.
        </p>
        <a className="primary-button" href={import.meta.env.BASE_URL}>Ir a mi panel</a>
      </main>
    )
  }

  return (
    <div className="seller-shell">
      {mobileMenuOpen && (
        <button
          type="button"
          className="seller-sidebar-scrim"
          aria-label="Cerrar menú"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside className={`seller-sidebar ${mobileMenuOpen ? 'is-open' : ''}`}>
        <a className="seller-brand" href="#panel" onClick={() => selectSection('home')}>
          tiendify<span>.</span>
        </a>
        <div className="seller-workspace">
          <div className="workspace-avatar">
            {(store?.name || user.user_metadata?.store_name || 'T')
              .charAt(0)
              .toUpperCase()}
          </div>
          <div className="workspace-copy">
            <strong>{store?.name || user.user_metadata?.store_name || 'Tu tienda'}</strong>
            <span>Panel de vendedor</span>
          </div>
          <span className="workspace-chevron" aria-hidden="true">⌄</span>
        </div>

        <span className="sidebar-label">MENÚ PRINCIPAL</span>
        <nav className="seller-nav" aria-label="Menú del vendedor">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeSection === item.id ? 'active' : ''}
              onClick={() => selectSection(item.id)}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {item.id === 'products' && products.length > 0 && (
                <span className="nav-count">{products.length}</span>
              )}
              {item.id === 'orders' && orders.length > 0 && (
                <span className="nav-count">{orders.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <span className="tip-icon" aria-hidden="true">✦</span>
            <strong>Tu tienda, a tu manera</strong>
            <p>Completá tu perfil y empezá a cargar tus productos.</p>
            <button type="button" onClick={() => selectSection('store')}>
              Configurar tienda <span aria-hidden="true">→</span>
            </button>
          </div>
          <button
            type="button"
            className="sidebar-logout"
            onClick={onSignOut}
            disabled={isSigningOut}
          >
            <span aria-hidden="true">↪</span>
            {isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}
          </button>
        </div>
      </aside>

      <div className="seller-main">
        <header className="seller-topbar">
          <button
            type="button"
            className="mobile-menu-button"
            aria-label="Abrir menú"
            onClick={() => setMobileMenuOpen(true)}
          >
            ☰
          </button>
          <div className="breadcrumb">
            <span>Panel</span>
            <span aria-hidden="true">/</span>
            <strong>{activeNav?.label}</strong>
          </div>
          <div className="topbar-user">
            <div className="topbar-user-copy">
              <strong>{fullName}</strong>
              <span>{user.email}</span>
            </div>
            <div className="user-avatar" aria-hidden="true">
              {fullName.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="seller-content">
          {message && (
            <div
              className={`dashboard-alert ${message.type}`}
              role={message.type === 'error' ? 'alert' : 'status'}
            >
              {message.text}
            </div>
          )}
          {feedback && (
            <div
              className={`dashboard-alert ${feedback.type}`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              {feedback.text}
            </div>
          )}
          {loading ? (
            <div className="dashboard-loading" role="status">
              <span className="loading-spinner" />
              Cargando los datos de tu tienda...
            </div>
          ) : schemaMissing ? (
            <SchemaSetupNotice />
          ) : dashboardError ? (
            <DashboardLoadError
              message={dashboardError}
              onRetry={() => window.location.reload()}
            />
          ) : (
            <>
              {activeSection === 'home' && (
                <HomeSection
                  fullName={fullName}
                  store={store}
                  products={products}
                  availableProducts={availableProducts}
                  ordersCount={ordersSchemaMissing ? null : orders.length}
                  ordersLoading={ordersLoading}
                  ordersError={ordersError}
                  onNavigate={selectSection}
                  onAddProduct={() => openProductDialog()}
                />
              )}
              {activeSection === 'store' && (
                <StoreSection
                  store={store}
                  form={storeForm}
                  setForm={setStoreForm}
                  onSubmit={handleStoreSubmit}
                  saving={savingStore}
                  onImageSelect={handleStoreImage}
                  imageUploading={storeImageUploading}
                  publicStoreUrl={publicStoreUrl}
                  publicUrlError={publicStoreLink.error}
                  adminStorePath={adminStorePath}
                  onCopyUrl={copyStoreUrl}
                  onShareUrl={shareStoreUrl}
                  copyFeedback={copyFeedback}
                />
              )}
              {activeSection === 'products' && (
                <ProductsSection
                  store={store}
                  products={products}
                  subscription={subscription}
                  onAdd={() => openProductDialog()}
                  onEdit={openProductDialog}
                  onDelete={handleDeleteProduct}
                />
              )}
              {activeSection === 'orders' && (
                <OrdersSection
                  store={store}
                  storeName={store?.name ?? ''}
                  orders={orders}
                  loading={ordersLoading}
                  schemaMissing={ordersSchemaMissing}
                  error={ordersError}
                  updatingOrderId={updatingOrderId}
                  onRefresh={() => setOrdersReloadKey((current) => current + 1)}
                  onSetStatus={updateOrderStatus}
                  onCancel={(order) => setOrderToCancel(order)}
                />
              )}
              {activeSection === 'stats' && (
                <StatsSection
                  store={store}
                  products={products}
                  availableProducts={availableProducts}
                />
              )}
              {activeSection === 'settings' && (
                <SettingsSection user={user} onSignOut={onSignOut} isSigningOut={isSigningOut} />
              )}
            </>
          )}
        </main>
      </div>

      {productDialog && (
        <ProductDialog
          mode={productDialog}
          form={productForm}
          setForm={setProductForm}
          onSubmit={handleProductSubmit}
          onClose={() => setProductDialog(null)}
          onImagesSelect={handleProductImages}
          categories={productCategories}
          feedback={productDialogFeedback}
          imagesUploading={productImagesUploading}
          saving={savingProduct}
        />
      )}
      {productToDelete && (
        <DeleteProductDialog
          product={productToDelete}
          deleting={deletingProduct}
          onCancel={() => setProductToDelete(null)}
          onConfirm={confirmDeleteProduct}
        />
      )}
      {orderToCancel && (
        <CancelOrderDialog
          order={orderToCancel}
          cancelling={updatingOrderId === orderToCancel.order_id}
          onCancel={() => setOrderToCancel(null)}
          onConfirm={() => updateOrderStatus(orderToCancel.order_id, 'cancelled')}
        />
      )}
    </div>
  )
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div>
        <span className="section-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  )
}

function HomeSection({
  fullName,
  store,
  products,
  availableProducts,
  ordersCount,
  ordersLoading,
  ordersError,
  onNavigate,
  onAddProduct,
}) {
  const firstName = fullName.split(' ')[0]

  return (
    <>
      <PageHeading
        eyebrow="RESUMEN DE TU NEGOCIO"
        title={`¡Hola, ${firstName}!`}
        description="Este es el resumen de actividad de tu tienda."
      />

      {store ? (
        <div className="welcome-store-card">
          {store.logo_url ? (
            <img src={store.logo_url} alt="" className="welcome-store-logo" />
          ) : (
            <div className="welcome-store-logo placeholder">
              {store.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <span>Tu tienda</span>
            <h2>{store.name}</h2>
            <p>{store.description || 'Agregá una descripción para contar qué vendés.'}</p>
          </div>
          <button type="button" className="subtle-button" onClick={() => onNavigate('store')}>
            Editar tienda <span aria-hidden="true">→</span>
          </button>
        </div>
      ) : (
        <div className="onboarding-card">
          <div className="onboarding-art" aria-hidden="true">✦</div>
          <div>
            <span className="section-eyebrow">PRIMER PASO</span>
            <h2>Prepará tu tienda para empezar</h2>
            <p>
              Guardá el nombre y la información de tu tienda. Después vas a poder
              administrar tus productos desde acá.
            </p>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={() => onNavigate('store')}
          >
            Configurar mi tienda <span aria-hidden="true">→</span>
          </button>
        </div>
      )}

      <div className="metrics-grid">
        <MetricCard
          label="Productos"
          value={store ? products.length : '—'}
          note={store ? 'En tu catálogo' : 'Configurá tu tienda primero'}
          icon="◇"
        />
        <MetricCard
          label="Disponibles"
          value={store ? availableProducts : '—'}
          note="Con stock y activos"
          icon="✓"
          tone="green"
        />
        <MetricCard
          label="Pedidos recibidos"
          value={!store ? '—' : ordersLoading ? '…' : ordersError ? '—' : ordersCount ?? '—'}
          note={
            !store
              ? 'Configurá tu tienda primero'
              : ordersError
                ? 'No se pudieron cargar los pedidos'
              : ordersCount === null
                ? 'Ejecutá el SQL de pedidos para activarlos'
                : 'Pedidos de tu tienda'
          }
          icon="▤"
          tone="purple"
        />
      </div>

      <section className="content-card home-products">
        <div className="card-heading">
          <div>
            <h2>Productos recientes</h2>
            <p>Los últimos productos de tu catálogo.</p>
          </div>
          {store && (
            <button type="button" className="text-button" onClick={() => onNavigate('products')}>
              Ver todos <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      {!store ? (
          <EmptyState
            icon="◇"
            title="Tu catálogo aparecerá acá"
            description="Primero configurá los datos de tu tienda."
            actionLabel="Configurar tienda"
            onAction={() => onNavigate('store')}
          />
        ) : products.length ? (
          <ProductTable products={products.slice(0, 4)} compact />
        ) : (
          <EmptyState
            icon="◇"
            title="Todavía no hay productos"
            description="Agregá tu primer producto para comenzar a armar el catálogo."
            actionLabel="Agregar producto"
            onAction={onAddProduct}
          />
        )}
      </section>
    </>
  )
}

function MetricCard({ label, value, note, icon, tone = 'pink' }) {
  return (
    <article className="metric-card">
      <div className={`metric-icon ${tone}`}>{icon}</div>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-note">{note}</span>
    </article>
  )
}

function StoreSection({
  store,
  form,
  setForm,
  onSubmit,
  saving,
  onImageSelect,
  imageUploading,
  publicStoreUrl,
  publicUrlError,
  adminStorePath,
  onCopyUrl,
  onShareUrl,
  copyFeedback,
}) {
  return (
    <>
      <PageHeading
        eyebrow="IDENTIDAD DE TU NEGOCIO"
        title="Mi tienda"
        description="Administrá la información que identifica a tu negocio."
      />
      {!store && (
        <div className="inline-notice">
          El nombre está precompletado con el dato de tu registro. Revisalo antes
          de crear la tienda.
        </div>
      )}
      <form className="content-card store-form" onSubmit={onSubmit} noValidate>
        <div className="card-heading">
          <div>
            <h2>Información de la tienda</h2>
            <p>Estos datos forman parte del perfil de tu negocio.</p>
          </div>
        </div>

        <div className="store-form-layout">
          <div className="store-logo-picker">
            {form.logo_url ? (
              <img src={form.logo_url} alt="Logo de la tienda" />
            ) : (
              <div className="logo-placeholder" aria-hidden="true">
                {(form.name || 'T').charAt(0).toUpperCase()}
              </div>
            )}
            <label className="upload-button">
              {imageUploading ? 'Subiendo...' : 'Subir logo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={onImageSelect}
                disabled={imageUploading}
              />
            </label>
            <span>JPG, PNG o WEBP · Máx. 5 MB</span>
          </div>

          <div className="store-fields">
            <label className="field-label">
              Nombre de la tienda <span>*</span>
              <input
                type="text"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
                maxLength={100}
                placeholder="Ej. Casa Magnolia"
              />
            </label>
            <label className="field-label">
              Descripción
              <textarea
                rows="4"
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
                maxLength={500}
                placeholder="Contá brevemente qué ofrecés en tu tienda."
              />
              <span className="field-hint">{form.description.length}/500 caracteres</span>
            </label>
          </div>
        </div>

        {store ? (
          <label className="availability-toggle store-publication-toggle">
            <input
              type="checkbox"
              checked={Boolean(form.is_published)}
              onChange={(event) =>
                setForm({ ...form, is_published: event.target.checked })
              }
              disabled={saving}
            />
            <span className="toggle-track"><span /></span>
            <span>
              <strong>{form.is_published ? 'Tienda pública' : 'Tienda privada'}</strong>
              <small>
                {form.is_published
                  ? 'Al guardar, cualquier visitante podrá ver la tienda y sus productos disponibles.'
                  : 'Al guardar, la tienda dejará de aparecer en la vidriera pública.'}
              </small>
            </span>
          </label>
        ) : (
          <p className="store-publication-note">
            La tienda se crea como privada. Después podrás publicarla desde aquí.
          </p>
        )}

        {store && (
          <div className="public-link-box">
            <div className="public-link-icon" aria-hidden="true">↗</div>
            <div className="public-link-copy">
              <strong>Enlace público de tu tienda</strong>
              {publicStoreUrl ? (
                <span>{publicStoreUrl}</span>
              ) : (
                <span className="public-link-pending">
                  Dominio pendiente · slug: {store.slug}
                </span>
              )}
              <small>
                {publicUrlError ||
                  (store.is_published
                    ? publicStoreUrl
                      ? 'El escaparate público está visible.'
                      : 'La tienda está publicada; el dominio comercial se configurará antes de compartirla.'
                    : 'La tienda está oculta. Cambiá su visibilidad y guardá para publicarla.')}
              </small>
            </div>
            <div className="public-link-actions">
              <button
                type="button"
                className="subtle-button"
                onClick={onCopyUrl}
                disabled={!publicStoreUrl || !store.is_published}
              >
                {!publicStoreUrl
                  ? 'Dominio pendiente'
                  : store.is_published
                    ? copyFeedback || 'Copiar enlace'
                    : 'Publicá para compartir'}
              </button>
              <button
                type="button"
                className="subtle-button"
                onClick={onShareUrl}
                disabled={!publicStoreUrl || !store.is_published}
              >
                Compartir
              </button>
              {publicStoreUrl && store.is_published ? (
                <a
                  className="subtle-button"
                  href={publicStoreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Abrir tienda
                </a>
              ) : (
                <button type="button" className="subtle-button" disabled>
                  Abrir tienda
                </button>
              )}
            </div>
          </div>
        )}

        {store && (
          <div className="public-link-box administration-link-box">
            <div className="public-link-icon" aria-hidden="true">⌂</div>
            <div className="public-link-copy">
              <strong>Acceso privado a la administración</strong>
              <span>{adminStorePath}</span>
              <small>Requiere iniciar sesión con la cuenta propietaria.</small>
            </div>
            <a className="subtle-button" href={adminStorePath}>
              Abrir administración
            </a>
          </div>
        )}

        <div className="form-actions">
          <button type="submit" className="primary-button" disabled={saving || imageUploading}>
            {saving ? 'Guardando...' : store ? 'Guardar cambios' : 'Crear mi tienda'}
          </button>
        </div>
      </form>
    </>
  )
}

function ProductsSection({ store, products, subscription, onAdd, onEdit, onDelete }) {
  return (
    <>
      <PageHeading
        eyebrow="TU CATÁLOGO"
        title="Productos"
        description="Organizá los productos que ofrecés en tu tienda."
        action={
          <button
            type="button"
            className="primary-button"
            onClick={onAdd}
            disabled={!store || !subscription?.can_add_products}
          >
            <span aria-hidden="true">+</span> Agregar producto
          </button>
        }
      />
      {store && subscription && (
        <div className="inline-notice">
          <strong>
            {subscription.status === 'trialing'
              ? 'Prueba gratuita de Premium'
              : subscription.plan === 'premium'
                ? 'Plan Premium'
                : 'Plan Gratis'}
          </strong>
          {' · '}
          {subscription.status === 'trialing'
            ? 'Tu prueba gratuita de Premium está activa.'
            : subscription.plan === 'premium'
              ? 'Productos ilimitados.'
              : `Tenés ${products.length} de 20 productos.`}
          {subscription.plan === 'free' && products.length >= 20 && (
            <> Ya alcanzaste el límite. Podés editar o eliminar productos, pero no agregar nuevos.</>
          )}
        </div>
      )}
      {store && subscription && (subscription.plan === 'free' || subscription.status === 'trialing') && (
        <div className="content-card">
          <div className="card-heading">
            <div>
              <h2>Pasate a Premium</h2>
              <p>Por $7.000 al mes tenés productos ilimitados y podés seguir haciendo crecer tu tienda.</p>
            </div>
            <span className="status-pill">Premium</span>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={async () => {
              const { data, error } = await supabase.functions.invoke('hyper-processor')
              if (error || !data?.init_point) {
                alert(error?.message || data?.error || 'No se pudo generar el enlace de pago.')
                return
              }
              window.location.assign(data.init_point)
            }}
          >
            Suscribirme a Premium
          </button>
        </div>
      )}
      {store && subscription?.plan === 'premium' && subscription?.status === 'active' && (
        <div className="content-card">
          <div className="card-heading">
            <div>
              <h2>Tu suscripción Premium</h2>
              <p>Podés cancelar cuando quieras. Tu tienda volverá al plan Gratis.</p>
            </div>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={async () => {
              const confirmed = window.confirm(
                '¿Seguro que querés cancelar Premium? Tu tienda volverá al plan Gratis.'
              )
              if (!confirmed) return

              const { data, error } = await supabase.functions.invoke('cancelar-suscripcion')

              if (error || !data?.success) {
                alert(error?.message || data?.error || 'No se pudo cancelar la suscripción.')
                return
              }

              alert('Tu suscripción fue cancelada. Tu tienda volvió al plan Gratis.')
              window.location.reload()
            }}
          >
            Cancelar suscripción
          </button>
        </div>
      )}
      {!store ? (
        <EmptyState
          icon="◇"
          title="Configurá tu tienda primero"
          description="Para organizar productos, antes necesitás guardar la información de tu tienda."
        />
      ) : products.length ? (
        <section className="content-card products-card">
          <div className="card-heading">
            <div>
              <h2>Todos los productos</h2>
              <p>{products.length} productos en tu catálogo</p>
            </div>
          </div>
          <ProductTable products={products} onEdit={onEdit} onDelete={onDelete} />
        </section>
      ) : (
        <section className="content-card">
          <EmptyState
            icon="◇"
            title="Tu catálogo está vacío"
            description="Agregá productos para empezar a organizar tu oferta."
            actionLabel="Agregar producto"
            onAction={onAdd}
          />
        </section>
      )}
    </>
  )
}

function ProductTable({ products, compact = false, onEdit, onDelete }) {
  return (
    <div className={`product-table-wrap ${compact ? 'compact' : ''}`}>
      <table className="product-table">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Precio</th>
            <th>Stock</th>
            <th>Estado</th>
            {!compact && <th className="actions-heading">Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const available = product.is_available && product.stock > 0
            const status = available
              ? 'Disponible'
              : product.stock === 0
                ? 'Agotado'
                : 'Pausado'
            return (
              <tr key={product.id}>
                <td data-label="Producto">
                  <div className="product-cell">
                    {product.image_urls?.[0] ? (
                      <img src={product.image_urls[0]} alt="" />
                    ) : (
                      <div className="product-thumbnail-placeholder" aria-hidden="true">◇</div>
                    )}
                    <div>
                      <strong>{product.name}</strong>
                      {product.category && (
                        <span className="product-category-label">{product.category}</span>
                      )}
                      <span>{product.description || 'Sin descripción'}</span>
                    </div>
                  </div>
                </td>
                <td className="price-cell" data-label="Precio">{formatPrice(product.price)}</td>
                <td data-label="Stock">{product.stock}</td>
                <td data-label="Estado">
                  <span className={`status-pill ${available ? 'available' : 'unavailable'}`}>
                    {status}
                  </span>
                </td>
                {!compact && (
                  <td data-label="Acciones">
                    <div className="table-actions">
                      <button type="button" onClick={() => onEdit(product)}>
                        Editar
                      </button>
                      <button type="button" className="delete-action" onClick={() => onDelete(product)}>
                        Eliminar
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function StatsSection({ store, products, availableProducts }) {
  return (
    <>
      <PageHeading
        eyebrow="RENDIMIENTO"
        title="Estadísticas"
        description="Un resumen basado en los datos actuales de tu catálogo."
      />
      {!store ? (
        <section className="content-card">
          <EmptyState
            icon="▥"
            title="Configurá tu tienda para ver el catálogo"
            description="Las métricas de productos aparecerán cuando guardes una tienda."
          />
        </section>
      ) : (
        <>
      <div className="metrics-grid">
        <MetricCard label="Productos" value={products.length} note="En tu catálogo" icon="◇" />
        <MetricCard
          label="Disponibles"
          value={availableProducts}
          note="Con stock y activos"
          icon="✓"
          tone="green"
        />
        <MetricCard
          label="Sin stock o pausados"
          value={products.length - availableProducts}
          note="Podés actualizar su disponibilidad"
          icon="!"
          tone="purple"
        />
      </div>
      <div className="content-card unavailable-feature">
        <div className="feature-placeholder-icon" aria-hidden="true">▥</div>
        <div>
          <h2>Ventas y visitas</h2>
          <p>
            Las métricas de ventas y visitas todavía no están conectadas. No
            mostramos cifras estimadas como datos reales.
          </p>
        </div>
        <span className="coming-soon-pill">Próximamente</span>
      </div>
        </>
      )}
    </>
  )
}

function OrdersSection({
  store,
  storeName,
  orders,
  loading,
  schemaMissing,
  error,
  updatingOrderId,
  onRefresh,
  onSetStatus,
  onCancel,
}) {
  return (
    <>
      <PageHeading
        eyebrow="ACTIVIDAD DE TU TIENDA"
        title="Pedidos"
        description="Revisá los datos de tus clientes y coordiná cada compra."
      />
      {!store ? (
        <section className="content-card">
          <EmptyState
            icon="▤"
            title="Configurá tu tienda para recibir pedidos"
            description="Cuando crees tu tienda y la publiques, los clientes podrán enviar pedidos."
          />
        </section>
      ) : schemaMissing ? (
        <section className="schema-setup-card">
          <div className="schema-setup-icon" aria-hidden="true">▤</div>
          <span className="section-eyebrow">CONFIGURACIÓN NECESARIA</span>
          <h2>Activá el sistema de pedidos</h2>
          <p>
            La base de datos de pedidos todavía no está instalada. El administrador
            debe ejecutar <code>supabase/orders.sql</code> después de
            <code> supabase/schema.sql</code> en el SQL Editor de Supabase.
          </p>
        </section>
      ) : error ? (
        <section className="schema-setup-card">
          <div className="schema-setup-icon error" aria-hidden="true">!</div>
          <span className="section-eyebrow">NO SE PUDIERON CARGAR LOS PEDIDOS</span>
          <h2>Intentá nuevamente</h2>
          <p>{error}</p>
          <button type="button" className="primary-button" onClick={onRefresh}>
            Reintentar
          </button>
        </section>
      ) : loading ? (
        <div className="dashboard-loading" role="status">
          <span className="loading-spinner" />
          Cargando tus pedidos...
        </div>
      ) : orders.length === 0 ? (
        <section className="content-card">
          <EmptyState
            icon="▤"
            title="Todavía no recibiste pedidos"
            description="Cuando un cliente confirme su compra, aparecerá acá."
          />
        </section>
      ) : (
        <section className="orders-list" aria-label="Pedidos recibidos">
          {orders.map((order) => (
            <OrderCard
              key={order.order_id}
              order={order}
              storeName={storeName}
              updating={updatingOrderId === order.order_id}
              onSetStatus={onSetStatus}
              onCancel={onCancel}
            />
          ))}
        </section>
      )}
    </>
  )
}

function OrderCard({ order, storeName, updating, onSetStatus, onCancel }) {
  const items = Array.isArray(order.items) ? order.items : []
  const whatsappUrl = createWhatsAppLink(order.customer_phone, storeName)

  return (
    <article className="content-card order-card">
      <header className="order-card-header">
        <div>
          <span className="section-eyebrow">PEDIDO</span>
          <strong>{order.order_id.slice(0, 8).toUpperCase()}</strong>
        </div>
        <div className="order-card-status">
          <span className={`order-status-pill ${order.status}`}>
            {getOrderStatusLabel(order.status)}
          </span>
          <time dateTime={order.created_at}>
            {new Date(order.created_at).toLocaleString('es-AR')}
          </time>
        </div>
      </header>

      <div className="order-customer-details">
        <div>
          <span>Cliente</span>
          <strong>{order.customer_name}</strong>
        </div>
        <div>
          <span>Teléfono</span>
          <strong>{order.customer_phone}</strong>
        </div>
        <div className="order-delivery-details">
          <span>Dirección o forma de entrega</span>
          <strong>{order.delivery_details}</strong>
        </div>
      </div>

      <div className="order-items">
        <h3>Productos</h3>
        <ul>
          {items.map((item, index) => (
            <li key={`${item.product_id ?? item.product_name}-${index}`}>
              <div>
                <strong>{item.product_name}</strong>
                {(item.size || item.color) && (
                  <span>{[item.size, item.color].filter(Boolean).join(' · ')}</span>
                )}
              </div>
              <span>{item.quantity} × {formatPrice(item.unit_price)}</span>
              <strong>{formatPrice(item.line_total)}</strong>
            </li>
          ))}
        </ul>
      </div>

      <footer className="order-card-footer">
        <div className="order-total">
          <span>Total</span>
          <strong>{formatPrice(order.total)}</strong>
        </div>
        <div className="order-actions">
          {whatsappUrl ? (
            <a
              className="whatsapp-button"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span aria-hidden="true">☏</span> Contactar por WhatsApp
            </a>
          ) : (
            <span className="whatsapp-unavailable">Teléfono no válido para WhatsApp</span>
          )}
          {order.status === 'pending' && (
            <button
              type="button"
              className="primary-button"
              onClick={() => onSetStatus(order.order_id, 'confirmed')}
              disabled={updating}
            >
              {updating ? 'Actualizando...' : 'Confirmar pedido'}
            </button>
          )}
          {order.status === 'confirmed' && (
            <button
              type="button"
              className="primary-button"
              onClick={() => onSetStatus(order.order_id, 'delivered')}
              disabled={updating}
            >
              {updating ? 'Actualizando...' : 'Marcar entregado'}
            </button>
          )}
          {['pending', 'confirmed'].includes(order.status) && (
            <button
              type="button"
              className="danger-outline-button"
              onClick={() => onCancel(order)}
              disabled={updating}
            >
              Cancelar pedido
            </button>
          )}
        </div>
      </footer>
    </article>
  )
}

function SettingsSection({ user, onSignOut, isSigningOut }) {
  return (
    <>
      <PageHeading
        eyebrow="TU CUENTA"
        title="Configuración"
        description="Información de acceso y seguridad de tu cuenta."
      />
      <section className="content-card settings-card">
        <div className="card-heading">
          <div>
            <h2>Cuenta</h2>
            <p>Datos asociados a tu sesión de Tiendify.</p>
          </div>
          <div className="account-status">Cuenta autenticada</div>
        </div>
        <div className="settings-row">
          <span>Nombre</span>
          <strong>{user.user_metadata?.full_name || 'No especificado'}</strong>
        </div>
        <div className="settings-row">
          <span>Correo electrónico</span>
          <strong>{user.email}</strong>
        </div>
        <div className="settings-row">
          <span>Identificador de usuario</span>
          <code>{user.id}</code>
        </div>
        <div className="settings-security-note">
          El acceso a tiendas y productos se valida en Supabase con el usuario
          autenticado y las políticas RLS; la interfaz no asigna permisos.
        </div>
        <div className="settings-actions">
          <button
            type="button"
            className="danger-outline-button"
            onClick={onSignOut}
            disabled={isSigningOut}
          >
            {isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}
          </button>
        </div>
      </section>
    </>
  )
}

function EmptyState({ icon, title, description, actionLabel, onAction }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon" aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {actionLabel && onAction && (
        <button type="button" className="subtle-button" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}

function SchemaSetupNotice() {
  return (
    <section className="schema-setup-card">
      <div className="schema-setup-icon" aria-hidden="true">⌘</div>
      <span className="section-eyebrow">CONFIGURACIÓN NECESARIA</span>
      <h1>Prepará la base de datos de tu tienda</h1>
      <p>
        No encontramos el esquema o las funciones privadas del panel. Para
        habilitarlo, ejecutá la versión actual del SQL preparado en Supabase.
      </p>
      <ol>
        <li>Abrí <strong>SQL Editor</strong> en el panel de Supabase.</li>
        <li>Copiá y ejecutá el contenido de <code>supabase/schema.sql</code>.</li>
        <li>Volvé a cargar esta página.</li>
      </ol>
      <p className="schema-security-note">
        El script crea tablas y políticas RLS; no borra tablas ni registros existentes.
      </p>
    </section>
  )
}

function DashboardLoadError({ message, onRetry }) {
  return (
    <section className="schema-setup-card">
      <div className="schema-setup-icon error" aria-hidden="true">!</div>
      <span className="section-eyebrow">NO SE PUDIERON CARGAR LOS DATOS</span>
      <h1>Tu panel no está disponible por ahora</h1>
      <p>{message}</p>
      <button type="button" className="primary-button" onClick={onRetry}>
        Reintentar
      </button>
    </section>
  )
}

function ProductDialog({
  mode,
  form,
  setForm,
  onSubmit,
  onClose,
  onImagesSelect,
  categories,
  feedback,
  imagesUploading,
  saving,
}) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !saving && !imagesUploading) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, saving, imagesUploading])

  return (
    <div
      className="dashboard-modal-overlay"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !saving &&
          !imagesUploading
        ) {
          onClose()
        }
      }}
    >
      <section
        className="product-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-dialog-title"
        aria-describedby={feedback ? 'product-dialog-feedback' : undefined}
      >
        <div className="dialog-heading">
          <div>
            <span className="section-eyebrow">CATÁLOGO</span>
            <h2 id="product-dialog-title">
              {mode === 'edit' ? 'Editar producto' : 'Agregar producto'}
            </h2>
          </div>
          <button
            type="button"
            className="dialog-close"
            aria-label="Cerrar"
            onClick={onClose}
            disabled={saving || imagesUploading}
          >
            ×
          </button>
        </div>

        {feedback && (
          <div
            id="product-dialog-feedback"
            className={`dialog-feedback ${feedback.type}`}
            role={feedback.type === 'error' ? 'alert' : 'status'}
            aria-live={feedback.type === 'error' ? 'assertive' : 'polite'}
          >
            {feedback.text}
          </div>
        )}

        <form className="product-form" onSubmit={onSubmit} noValidate>
          <label className="field-label">
            Nombre del producto <span>*</span>
            <input
              type="text"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
              maxLength={120}
              placeholder="Ej. Remera de algodón"
            />
          </label>
          <label className="field-label">
            Descripción
            <textarea
              rows="3"
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
              maxLength={1000}
              placeholder="Detalles que quieras compartir sobre el producto."
            />
          </label>
          <label className="field-label">
            Categoría
            <select
              value={form.category ?? ''}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
            >
              <option value="">Sin categoría</option>
              {categories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label className="field-label">
              Precio (ARS) <span>*</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
                required
              />
            </label>
            <label className="field-label">
              Stock <span>*</span>
              <input
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(event) => setForm({ ...form, stock: event.target.value })}
                required
              />
            </label>
          </div>
          <div className="form-row">
            <label className="field-label">
              Talles
              <input
                type="text"
                value={form.sizes}
                onChange={(event) => setForm({ ...form, sizes: event.target.value })}
                placeholder="S, M, L"
              />
              <span className="field-hint">Separalos con comas.</span>
            </label>
            <label className="field-label">
              Colores
              <input
                type="text"
                value={form.colors}
                onChange={(event) => setForm({ ...form, colors: event.target.value })}
                placeholder="Rosa, Negro"
              />
              <span className="field-hint">Separalos con comas.</span>
            </label>
          </div>
          <label className="field-label">
            Fotos
            <span className="file-picker">
              <span aria-hidden="true">+</span>
              {imagesUploading ? 'Subiendo fotos...' : 'Seleccionar imágenes'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                onChange={onImagesSelect}
                disabled={imagesUploading}
              />
            </span>
            <span className="field-hint">JPG, PNG, WEBP o GIF · Hasta 5 MB cada una</span>
          </label>
          {form.image_urls.length > 0 && (
            <div className="product-image-preview-list">
              {form.image_urls.map((url, index) => (
                <div className="product-image-preview" key={url}>
                  <img src={url} alt={`Foto ${index + 1} del producto`} />
                  <button
                    type="button"
                    aria-label={`Quitar foto ${index + 1}`}
                    onClick={() =>
                      setForm({
                        ...form,
                        image_urls: form.image_urls.filter((_, itemIndex) => itemIndex !== index),
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <label className="availability-toggle">
            <input
              type="checkbox"
              checked={form.is_available}
              onChange={(event) =>
                setForm({ ...form, is_available: event.target.checked })
              }
            />
            <span className="toggle-track"><span /></span>
            <span>
              <strong>Producto disponible</strong>
              <small>Desactivá esta opción para pausar su disponibilidad.</small>
            </span>
          </label>
          <div className="dialog-actions">
            <button type="button" className="cancel-button" onClick={onClose} disabled={saving}>
              Cancelar
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={saving || imagesUploading}
            >
              {saving ? 'Guardando...' : mode === 'edit' ? 'Guardar cambios' : 'Agregar producto'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function DeleteProductDialog({ product, deleting, onCancel, onConfirm }) {
  useEffect(() => {
    if (deleting) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') onCancel()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [deleting, onCancel])

  return (
    <div
      className="dashboard-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) onCancel()
      }}
    >
      <section
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-product-title"
        aria-describedby="delete-product-description"
      >
        <span className="confirm-dialog-icon" aria-hidden="true">!</span>
        <h2 id="delete-product-title">Eliminar producto</h2>
        <p id="delete-product-description">
          ¿Querés eliminar <strong>{product.name}</strong>? Esta acción no se puede deshacer.
        </p>
        <div className="dialog-actions confirm-dialog-actions">
          <button
            type="button"
            className="cancel-button"
            onClick={onCancel}
            disabled={deleting}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="delete-confirm-button"
            onClick={onConfirm}
            disabled={deleting}
          >
            {deleting ? 'Eliminando...' : 'Eliminar'}
          </button>
        </div>
      </section>
    </div>
  )
}

function CancelOrderDialog({ order, cancelling, onCancel, onConfirm }) {
  useEffect(() => {
    if (cancelling) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') onCancel()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [cancelling, onCancel])

  return (
    <div
      className="dashboard-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !cancelling) onCancel()
      }}
    >
      <section
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cancel-order-title"
        aria-describedby="cancel-order-description"
      >
        <span className="confirm-dialog-icon" aria-hidden="true">!</span>
        <h2 id="cancel-order-title">Cancelar pedido</h2>
        <p id="cancel-order-description">
          ¿Querés cancelar el pedido de <strong>{order.customer_name}</strong>?
          El stock de los productos existentes se va a restituir.
        </p>
        <div className="dialog-actions confirm-dialog-actions">
          <button
            type="button"
            className="cancel-button"
            onClick={onCancel}
            disabled={cancelling}
          >
            Volver
          </button>
          <button
            type="button"
            className="delete-confirm-button"
            onClick={onConfirm}
            disabled={cancelling}
          >
            {cancelling ? 'Cancelando...' : 'Confirmar cancelación'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default SellerDashboard

