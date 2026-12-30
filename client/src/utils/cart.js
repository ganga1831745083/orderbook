function key(userId) {
  return `cart_u_${userId || 'guest'}`;
}

export function loadCart(userId) {
  try { return JSON.parse(uni.getStorageSync(key(userId)) || '{}'); } catch { return {}; }
}

export function saveCart(userId, cart) {
  uni.setStorageSync(key(userId), JSON.stringify(cart));
}

export function clearCart(userId) {
  uni.removeStorageSync(key(userId));
}

export function cartLines(cart, products) {
  const map = new Map(products.map((p) => [Number(p.id), p]));
  return Object.entries(cart || {})
    .filter(([, q]) => Number(q) > 0)
    .map(([id, q]) => {
      const p = map.get(Number(id));
      return p ? { product: p, quantity: Number(q) } : null;
    })
    .filter(Boolean);
}

export function cartTotal(lines) {
  return Math.round(lines.reduce((s, l) => s + Number(l.product.price) * l.quantity, 0) * 100) / 100;
}
