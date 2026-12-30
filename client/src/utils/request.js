import { getApiBase } from './config.js';

let redirecting = false;

export function request(path, options = {}) {
  const { method = 'GET', data = null, auth = true } = options;
  const token = uni.getStorageSync('token');
  return new Promise((resolve, reject) => {
    uni.request({
      url: getApiBase() + path,
      method,
      data,
      timeout: 15000,
      header: {
        'Content-Type': 'application/json',
        ...(auth && token ? { Authorization: 'Bearer ' + token } : {})
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          if (res.statusCode === 401) {
            uni.removeStorageSync('token');
            uni.removeStorageSync('user');
            if (!redirecting) {
              redirecting = true;
              uni.reLaunch({ url: '/pages/login/login' });
              setTimeout(() => { redirecting = false; }, 2000);
            }
          }
          reject(new Error(res.data?.error || `请求失败 (${res.statusCode})`));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络连接失败，请检查服务器地址'));
      }
    });
  });
}

export async function downloadCsv(path, filename) {
  const token = uni.getStorageSync('token') || '';
  // #ifdef H5
  const res = await fetch(getApiBase() + path, { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 401) {
    uni.removeStorageSync('token');
    uni.removeStorageSync('user');
    if (!redirecting) {
      redirecting = true;
      uni.reLaunch({ url: '/pages/login/login' });
      setTimeout(() => { redirecting = false; }, 2000);
    }
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok) throw new Error('导出失败');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  // #endif
  // #ifndef H5
  uni.showToast({ title: '请在 Web 端导出 CSV', icon: 'none' });
  throw new Error('请在 Web 端导出 CSV');
  // #endif
}

export function uploadFile(filePath) {
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: getApiBase() + '/api/uploads',
      filePath,
      name: 'file',
      header: { Authorization: 'Bearer ' + (uni.getStorageSync('token') || '') },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            const data = JSON.parse(res.data);
            const att = data.attachment || {};
            resolve({ ...att, url: data.url || '' });
          } catch {
            reject(new Error('上传响应解析失败'));
          }
        } else {
          reject(new Error('上传失败，请检查文件格式与大小'));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '上传失败'));
      }
    });
  });
}
