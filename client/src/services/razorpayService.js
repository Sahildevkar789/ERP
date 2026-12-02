import api from './api';

const CART_STORAGE_KEY = 'retailflow_demo_cart';

export function readDemoCart() {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeDemoCart(items) {
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota failures
  }
}

export function loadRazorpayCheckoutScript() {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function fetchDemoCatalog() {
  const res = await api.get('/razorpay/demo-catalog');
  return res.data.data;
}

export async function createRazorpayOrder(payload) {
  const res = await api.post('/razorpay/create-order', payload);
  return res.data.data;
}

export async function verifyRazorpayPayment(payload) {
  const res = await api.post('/razorpay/verify-payment', payload);
  return res.data.data;
}

export async function reportRazorpayFailure(payload) {
  const res = await api.post('/razorpay/payment-failed', payload);
  return res.data.data;
}

export async function fetchRazorpayPayments(params = {}) {
  const res = await api.get('/razorpay/payments', { params });
  return res.data.data;
}
