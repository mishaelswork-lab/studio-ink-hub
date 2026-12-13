const STORAGE_PREFIX = "tart:payment-intent:v1:";

export function getPaymentIntentKey(scope: string): string {
  if (!scope || scope.length > 160) throw new Error("Invalid payment intent scope");
  const storageKey = STORAGE_PREFIX + scope;
  const existing = window.localStorage.getItem(storageKey);
  if (existing) return existing;

  const key = crypto.randomUUID();
  window.localStorage.setItem(storageKey, key);
  return key;
}

export function clearPaymentIntentKey(scope: string): void {
  if (!scope || scope.length > 160) return;
  window.localStorage.removeItem(STORAGE_PREFIX + scope);
}
