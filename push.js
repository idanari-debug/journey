// Journey — push notifications on the phone. Works on iPhone only from the installed app (home screen icon).
import { sb } from './auth.js';
import { store } from './data.js';

const VAPID_PUB = 'BI2l2sHsJNYrTD27YqEU_5OLLqMfHdeklFh7lfER4fYAIXTlD8PrCvtndK1Q-ZvP8cGBy6RGzuETyCvU_B80zB0';
const key = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

// 'unsupported' | 'install' (iPhone browser tab) | 'denied' | 'off' | 'on'
export async function pushState() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (ios && !standalone()) return 'install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch { return 'off'; }
}

async function save(sub) {
  const j = sub.toJSON();
  const { error } = await sb.from('push_subscriptions').upsert({ user_id: store.userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
  if (error) throw error;
}

// Must be called straight from a tap (iOS asks for permission only from a user gesture).
export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: perm };
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUB) });
  await save(sub);
  const { data } = await sb.functions.invoke('notify', { body: { test: true } }).catch(() => ({ data: null }));
  return { ok: true, test: data };
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
}

// On every launch: if allowed, make sure the cloud has the current address (it can change).
export async function refreshPush() {
  try {
    if ((await pushState()) !== 'on') return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await save(sub);
  } catch {}
}
