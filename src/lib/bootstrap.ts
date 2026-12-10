export type BootstrapLogger = (error: unknown) => void;

/**
 * Wait for native deep-link registration before mounting React.
 * If registration fails, still mount the app so web/native recovery UI remains reachable.
 */
export async function bootstrapApp(
  registerNativeListeners: () => Promise<void>,
  mountApp: () => void,
  onRegistrationError: BootstrapLogger = (error) => console.error("Native auth listener registration failed", error),
): Promise<void> {
  try {
    await registerNativeListeners();
  } catch (error) {
    onRegistrationError(error);
  }

  mountApp();
}
