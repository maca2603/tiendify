export function createWhatsAppLink(phone, storeName) {
  const phoneNumber = String(phone ?? '').replace(/\D/g, '')
  if (!phoneNumber) return null

  const url = new URL(`https://wa.me/${phoneNumber}`)
  url.searchParams.set(
    'text',
    `Hola, recibí tu pedido en ${storeName}. Te escribo para coordinarlo.`,
  )
  return url.toString()
}
