// 构建期注入：client=前台下单端，admin=后台管理端
export const APP_MODE = import.meta.env.VITE_APP_MODE === 'client' ? 'client' : 'admin';
export const IS_CLIENT = APP_MODE === 'client';
export const IS_ADMIN = APP_MODE === 'admin';

export const HOME_URL = IS_CLIENT ? '/pages/client/catalog/catalog' : '/pages/index/index';
