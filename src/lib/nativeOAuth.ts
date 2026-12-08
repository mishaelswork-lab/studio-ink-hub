import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import type { Provider } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export const NATIVE_AUTH_REDIRECT = 'com.tart://auth/callback';
const PENDING_DESTINATION_KEY = 'tart.native-oauth.destination';
const CALLBACK_SCHEME = 'com.tart:';
const CALLBACK_HOST = 'auth';
const CALLBACK_PATH = '/callback';
const handledCodes = new Set<string>();
let callbackInFlight = false;

const safeDestination = (value: string | null): string => {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard';
  return value;
};

export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();

/** Start OAuth in the OS-managed browser while keeping the PKCE verifier in app storage. */
export async function startNativeOAuth(provider: Provider, destination: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('Native OAuth can only run inside the Tart app.');

  const target = safeDestination(destination);
  localStorage.setItem(PENDING_DESTINATION_KEY, target);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: NATIVE_AUTH_REDIRECT,
      skipBrowserRedirect: true,
    },
  });

  if (error) {
    localStorage.removeItem(PENDING_DESTINATION_KEY);
    throw error;
  }
  if (!data.url) {
    localStorage.removeItem(PENDING_DESTINATION_KEY);
    throw new Error('The authentication provider did not return a sign-in URL.');
  }

  try {
    await Browser.open({ url: data.url, presentationStyle: 'fullscreen' });
  } catch (error) {
    localStorage.removeItem(PENDING_DESTINATION_KEY);
    throw error;
  }
}

async function handleAuthCallback(rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return;
  }

  if (url.protocol !== CALLBACK_SCHEME || url.hostname !== CALLBACK_HOST || url.pathname !== CALLBACK_PATH) return;
  if (callbackInFlight) return;

  const providerError = url.searchParams.get('error_description') || url.searchParams.get('error');
  if (providerError) {
    callbackInFlight = true;
    await Browser.close().catch(() => undefined);
    const destination = safeDestination(localStorage.getItem(PENDING_DESTINATION_KEY));
    localStorage.removeItem(PENDING_DESTINATION_KEY);
    const errorRoute = destination === '/artist-dashboard' ? '/artist-login' : '/login';
    window.location.replace(`${errorRoute}?native_oauth_error=${encodeURIComponent(providerError)}`);
    callbackInFlight = false;
    return;
  }

  const code = url.searchParams.get('code');
  if (!code || handledCodes.has(code)) return;

  callbackInFlight = true;
  handledCodes.add(code);
  try {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;

    const destination = safeDestination(localStorage.getItem(PENDING_DESTINATION_KEY));
    localStorage.removeItem(PENDING_DESTINATION_KEY);
    await Browser.close().catch(() => undefined);
    // Reload the selected app route only after Supabase has persisted the exchanged session.
    window.location.replace(destination);
  } catch (error) {
    handledCodes.delete(code);
    localStorage.removeItem(PENDING_DESTINATION_KEY);
    await Browser.close().catch(() => undefined);
    const message = error instanceof Error ? error.message : 'Authentication could not be completed.';
    const destination = safeDestination(localStorage.getItem(PENDING_DESTINATION_KEY));
    const errorRoute = destination === '/artist-dashboard' ? '/artist-login' : '/login';
    window.location.replace(`${errorRoute}?native_oauth_error=${encodeURIComponent(message)}`);
  } finally {
    callbackInFlight = false;
  }
}

/** Register before the React app mounts; handles both warm and cold-start deep links. */
export async function registerNativeOAuthDeepLinks(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  await App.addListener('appUrlOpen', ({ url }) => {
    void handleAuthCallback(url);
  });

  const launch = await App.getLaunchUrl();
  if (launch?.url) await handleAuthCallback(launch.url);
}
