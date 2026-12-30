export function getApiBase() {
  const saved = uni.getStorageSync('api_base');
  if (saved) return String(saved).replace(/\/+$/, '');
  // #ifdef H5
  return window.location.origin;
  // #endif
  // #ifndef H5
  return 'http://localhost:3000';
  // #endif
}

export function setApiBase(url) {
  uni.setStorageSync('api_base', String(url || '').replace(/\/+$/, ''));
}
