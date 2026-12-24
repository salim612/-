type BackHandler = () => boolean;
type BackHandlerListener = () => void;

const registeredBackHandlers: BackHandler[] = [];
const backHandlerAddedListeners: BackHandlerListener[] = [];

/**
 * Registers a LIFO back-button handler (used by nested modals/dialogs).
 * Returns an unregister cleanup function.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  registeredBackHandlers.push(handler);
  for (let i = 0; i < backHandlerAddedListeners.length; i += 1) {
    try {
      backHandlerAddedListeners[i]();
    } catch {
      // Ignore listener errors
    }
  }
  return () => {
    const idx = registeredBackHandlers.lastIndexOf(handler);
    if (idx >= 0) {
      registeredBackHandlers.splice(idx, 1);
    }
  };
}

/**
 * Returns true if any modal/dialog/subview back handler is currently registered.
 */
export function hasRegisteredBackHandlers(): boolean {
  return registeredBackHandlers.length > 0;
}

/**
 * Subscribes to new back handler registrations (e.g. when modals open).
 */
export function subscribeBackHandlerAdded(listener: BackHandlerListener): () => void {
  backHandlerAddedListeners.push(listener);
  return () => {
    const idx = backHandlerAddedListeners.indexOf(listener);
    if (idx >= 0) {
      backHandlerAddedListeners.splice(idx, 1);
    }
  };
}

/**
 * Invokes the most recently registered back handler; returns true if handled.
 */
export function runRegisteredBackHandlers(): boolean {
  for (let i = registeredBackHandlers.length - 1; i >= 0; i -= 1) {
    try {
      if (registeredBackHandlers[i]()) {
        return true;
      }
    } catch {
      // Ignore individual handler failures
    }
  }
  return false;
}
