import { Platform } from 'react-native';

// The Android emulator reaches the computer running Docker at 10.0.2.2; a real phone needs EXPO_PUBLIC_API_URL.
const BASE = process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000');

export async function api(path, { token, method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('Nepavyko pasiekti serverio. Patikrinkite interneto ryšį.'), { status: 0 });
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error ?? `Serverio klaida (${res.status}).`), { status: res.status });
  return data;
}
