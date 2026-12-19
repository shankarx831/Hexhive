import Cookies from 'js-cookie';

const API_BASE = import.meta.env.VITE_API_URL || '';
export const TOKEN_COOKIE_KEY = 'hexhive_token';

export function getAuthToken() {
  return Cookies.get(TOKEN_COOKIE_KEY) || localStorage.getItem(TOKEN_COOKIE_KEY) || null;
}

export function setAuthToken(token) {
  if (token) {
    Cookies.set(TOKEN_COOKIE_KEY, token, { expires: 3, sameSite: 'Lax' });
    localStorage.setItem(TOKEN_COOKIE_KEY, token);
  } else {
    Cookies.remove(TOKEN_COOKIE_KEY);
    localStorage.removeItem(TOKEN_COOKIE_KEY);
  }
}

export function resolveMediaUrl(path) {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  return `${API_BASE}${path}`;
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('Cannot reach backend server. Ensure FastAPI is running on port 8000.');
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = text ? { detail: text } : null;
  }

  if (!response.ok) {
    const err = new Error(data?.detail || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  // Auth
  login: (username, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),
  changePassword: (current_password, new_password) =>
    request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Inventory Insights
  getInsights: () => request('/api/inventory/insights'),

  // Products
  getProducts: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params.stock_status && params.stock_status !== 'ALL') qs.set('stock_status', params.stock_status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/inventory/products${suffix}`);
  },
  createProduct: (formData) =>
    request('/api/inventory/products', {
      method: 'POST',
      body: formData,
    }),
  updateProduct: (id, formData) =>
    request(`/api/inventory/products/${id}`, {
      method: 'PUT',
      body: formData,
    }),
  deleteProduct: (id) =>
    request(`/api/inventory/products/${id}`, {
      method: 'DELETE',
    }),

  // Lab Borrowing / Loans
  getLoans: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.product_id) qs.set('product_id', String(params.product_id));
    if (params.search) qs.set('search', params.search);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/inventory/loans${suffix}`);
  },
  createLoan: (payload) =>
    request('/api/inventory/loans', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  returnLoan: (loanId, payload = {}) =>
    request(`/api/inventory/loans/${loanId}/return`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Transactions
  createTransaction: (productId, payload) =>
    request(`/api/inventory/products/${productId}/transaction`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTransactions: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.type && params.type !== 'ALL') qs.set('type', params.type);
    if (params.product_id) qs.set('product_id', String(params.product_id));
    if (params.search) qs.set('search', params.search);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/inventory/transactions${suffix}`);
  },
};
