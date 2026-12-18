let sequence = 0

export function createCompatibleUuid() {
  sequence = (sequence + 1) % 0x10000

  const timestamp = Date.now().toString(16).padStart(12, '0').slice(-12)
  const counter = sequence.toString(16).padStart(4, '0')
  const random = Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  ).join('')
  const hex = `${timestamp}${counter}${random}`

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
