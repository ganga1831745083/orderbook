function key(userId) {
  return `cart_u_${userId || 'guest'}`;
}

export function loadCart(userId) {
  try {
    const data = JSON.parse(uni.getStorageSync(key(userId)) || '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}

export function saveCart(userId, cart) {
  try {
    uni.setStorageSync(key(userId), JSON.stringify(cart));
    if (typeof uni.$emit === 'function') uni.$emit('cart-updated');
  } catch (e) {
    uni.showToast({ title: '购物车保存失败，请检查存储空间', icon: 'none' });
  }
}

export function clearCart(userId) {
  uni.removeStorageSync(key(userId));
  if (typeof uni.$emit === 'function') uni.$emit('cart-updated');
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
