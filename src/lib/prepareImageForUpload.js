const MAX_UPLOAD_SIZE = 5 * 1024 * 1024
const TARGET_SIZE = 4.8 * 1024 * 1024
const MAX_QUALITY = 0.94
const MIN_QUALITY = 0.45
const QUALITY_SEARCH_STEPS = 8
const MAX_RESIZE_PASSES = 15

function loadImage(file) {
  const objectUrl = URL.createObjectURL(file)

  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ image, objectUrl })
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('No pudimos leer esta imagen en el navegador.'))
    }
    image.src = objectUrl
  })
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('El navegador no pudo comprimir esta imagen.'))
            return
          }
          resolve(blob)
        },
        'image/webp',
        quality,
      )
    } catch {
      reject(new Error('El navegador no pudo comprimir esta imagen.'))
    }
  })
}

async function encodeAtBestQuality(canvas) {
  const highestQualityBlob = await canvasToBlob(canvas, MAX_QUALITY)
  if (highestQualityBlob.size < TARGET_SIZE) return highestQualityBlob

  if (!['image/webp', 'image/jpeg'].includes(highestQualityBlob.type)) {
    return highestQualityBlob
  }

  const lowestQualityBlob = await canvasToBlob(canvas, MIN_QUALITY)
  if (lowestQualityBlob.size >= TARGET_SIZE) return lowestQualityBlob

  let bestBlob = lowestQualityBlob
  let low = MIN_QUALITY
  let high = MAX_QUALITY

  for (let step = 0; step < QUALITY_SEARCH_STEPS; step += 1) {
    const quality = (low + high) / 2
    const blob = await canvasToBlob(canvas, quality)

    if (blob.size < TARGET_SIZE) {
      bestBlob = blob
      low = quality
    } else {
      high = quality
    }
  }

  return bestBlob
}

function getCompressedExtension(blob) {
  if (blob.type === 'image/webp') return 'webp'
  if (blob.type === 'image/jpeg') return 'jpg'
  if (blob.type === 'image/png') return 'png'
  return null
}

function createCompressedFile(sourceFile, blob) {
  const extension = getCompressedExtension(blob)
  if (!extension) {
    throw new Error('El navegador generó un formato de imagen no compatible.')
  }

  const baseName = sourceFile.name.replace(/\.[^.]+$/, '') || 'imagen'
  return new File([blob], `${baseName}.${extension}`, {
    type: blob.type,
    lastModified: sourceFile.lastModified,
  })
}

export async function prepareImageForUpload(file) {
  if (file.size < MAX_UPLOAD_SIZE) return file

  let objectUrl

  try {
    const loadedImage = await loadImage(file)
    const { image } = loadedImage
    objectUrl = loadedImage.objectUrl

    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('La imagen no tiene dimensiones válidas.')
    }

    let width = image.naturalWidth
    let height = image.naturalHeight

    for (let pass = 0; pass < MAX_RESIZE_PASSES; pass += 1) {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height

      const context = canvas.getContext('2d')
      if (!context) throw new Error('El navegador no pudo procesar esta imagen.')

      context.drawImage(image, 0, 0, width, height)
      const blob = await encodeAtBestQuality(canvas)
      if (blob.size < TARGET_SIZE) return createCompressedFile(file, blob)

      const scale = Math.min(0.98, Math.sqrt(TARGET_SIZE / blob.size) * 0.98)
      const nextWidth = Math.max(1, Math.floor(width * scale))
      const nextHeight = Math.max(1, Math.floor(height * scale))

      if (nextWidth === width && nextHeight === height) break
      width = nextWidth
      height = nextHeight
    }

    throw new Error('No pudimos comprimir esta imagen por debajo de 4,8 MB.')
  } catch (error) {
    if (error instanceof Error && /^(No pudimos|El navegador|La imagen)/.test(error.message)) {
      throw error
    }
    throw new Error(
      'No pudimos procesar o comprimir esta imagen en el navegador.',
      { cause: error },
    )
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}
