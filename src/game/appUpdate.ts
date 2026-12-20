import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface SonkoBuildInfo {
  buildId: string;
  commitSha: string;
  builtAt: string;
}

declare const __SONKO_BUILD_INFO__: SonkoBuildInfo | undefined;

const FALLBACK_BUILD_INFO: SonkoBuildInfo = {
  buildId: 'dev-local',
  commitSha: 'local',
  builtAt: '',
};

export function getCurrentBuildInfo(): SonkoBuildInfo {
  if (typeof __SONKO_BUILD_INFO__ !== 'undefined' && __SONKO_BUILD_INFO__?.buildId) {
    return __SONKO_BUILD_INFO__;
  }
  return FALLBACK_BUILD_INFO;
}

export interface AppUpdateState {
  currentBuild: SonkoBuildInfo;
  availableBuildId: string | null;
  updateAvailable: boolean;
  offlineReady: boolean;
  isChecking: boolean;
  isApplyingUpdate: boolean;
  updateError: string | null;
  dismissedForBuildId: string | null;
}

const currentBuild = getCurrentBuildInfo();

let state: AppUpdateState = {
  currentBuild,
  availableBuildId: null,
  updateAvailable: false,
  offlineReady: false,
  isChecking: false,
  isApplyingUpdate: false,
  updateError: null,
  dismissedForBuildId: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function setState(patch: Partial<AppUpdateState>) {
  state = { ...state, ...patch };
  emit();
}

export function getAppUpdateState(): AppUpdateState {
  return state;
}

export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppUpdate(): AppUpdateState {
  return useSyncExternalStore(subscribeAppUpdate, getAppUpdateState, getAppUpdateState);
}

let initialized = false;
let swRegistration: ServiceWorkerRegistration | null = null;
let updateServiceWorkerFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let hasWaitingWorker = false;
let externalActivationPending = false;
let userInitiatedUpdate = false;
let reloadTriggered = false;
let checkInFlight: Promise<boolean> | null = null;
let lastCheckAt = 0;
let pollIntervalId: number | null = null;
let applyTimeoutId: number | null = null;
const observedWorkers = new WeakSet<ServiceWorker>();

const UPDATE_POLL_INTERVAL_MS = 60_000;
const CHECK_DEBOUNCE_MS = 5_000;
const APPLY_TIMEOUT_MS = 4_500;

function performReload() {
  if (reloadTriggered || typeof window === 'undefined') return;
  reloadTriggered = true;
  if (applyTimeoutId !== null) {
    window.clearTimeout(applyTimeoutId);
    applyTimeoutId = null;
  }
  window.location.reload();
}

function markWaitingReady() {
  hasWaitingWorker = true;
  setState({
    updateAvailable: true,
    updateError: null,
  });
}

function watchInstallingWorker(worker: ServiceWorker | null | undefined) {
  if (!worker || observedWorkers.has(worker)) return;
  observedWorkers.add(worker);
  if (worker.state === 'installed' && navigator.serviceWorker?.controller) {
    markWaitingReady();
    return;
  }
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker?.controller) {
      markWaitingReady();
    }
  });
}

async function fetchRemoteBuildInfo(): Promise<SonkoBuildInfo | null> {
  if (typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch(`/version.json?_=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<SonkoBuildInfo> | null;
    if (!data || typeof data.buildId !== 'string' || !data.buildId.trim()) {
      return null;
    }
    return {
      buildId: data.buildId.trim(),
      commitSha: typeof data.commitSha === 'string' ? data.commitSha : 'unknown',
      builtAt: typeof data.builtAt === 'string' ? data.builtAt : '',
    };
  } catch {
    return null;
  }
}

export async function checkForUpdates(options?: { force?: boolean }): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const force = Boolean(options?.force);
  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_DEBOUNCE_MS) {
    return state.updateAvailable;
  }
  if (checkInFlight) {
    return checkInFlight;
  }

  lastCheckAt = now;
  setState({ isChecking: true });

  checkInFlight = (async () => {
    try {
      if (swRegistration) {
        await swRegistration.update().catch(() => undefined);
        if (swRegistration.waiting) {
          markWaitingReady();
        } else if (swRegistration.installing) {
          watchInstallingWorker(swRegistration.installing);
        }
      }

      const remote = await fetchRemoteBuildInfo();
      const isDevBuild =
        Boolean(import.meta.env?.DEV) ||
        currentBuild.buildId === 'dev-local' ||
        currentBuild.buildId.startsWith('local-');
      if (
        remote &&
        remote.buildId !== 'dev-local' &&
        !isDevBuild &&
        remote.buildId !== currentBuild.buildId
      ) {
        setState({ availableBuildId: remote.buildId });

        if (swRegistration) {
          if (swRegistration.waiting) {
            markWaitingReady();
          } else if (swRegistration.installing) {
            watchInstallingWorker(swRegistration.installing);
          } else {
            await swRegistration.update().catch(() => undefined);
            if (swRegistration.waiting) {
              markWaitingReady();
            } else if (swRegistration.installing) {
              watchInstallingWorker(swRegistration.installing);
            } else if (!navigator.serviceWorker?.controller) {
              // No SW controlling this page (e.g. SW disabled/blocked) -> allow direct reload prompt
              setState({ updateAvailable: true, updateError: null });
            } else {
              // Remote build changed even though SW already updated or matched in background
              setState({ updateAvailable: true, updateError: null });
            }
          }
        } else {
          // Running production build in an environment without an active SW registration
          setState({ updateAvailable: true, updateError: null });
        }
      }

      return state.updateAvailable;
    } finally {
      setState({ isChecking: false });
      checkInFlight = null;
    }
  })();

  return checkInFlight;
}

export function dismissUpdatePrompt() {
  const key = state.availableBuildId ?? 'waiting-sw';
  setState({
    dismissedForBuildId: key,
    updateError: null,
  });
}

export function clearDismissedUpdatePrompt() {
  if (state.dismissedForBuildId !== null) {
    setState({ dismissedForBuildId: null });
  }
}

export async function applyAppUpdate(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (state.isApplyingUpdate) return false;

  setState({ isApplyingUpdate: true, updateError: null });

  // 1. If a newer SW already took control externally (e.g. from another tab), reload directly.
  if (externalActivationPending) {
    performReload();
    return true;
  }

  const waiting = swRegistration?.waiting ?? null;

  // 2. Standard waiting SW activation path: send SKIP_WAITING and wait for controllerchange.
  if (waiting || (hasWaitingWorker && updateServiceWorkerFn)) {
    userInitiatedUpdate = true;

    if (applyTimeoutId !== null) {
      window.clearTimeout(applyTimeoutId);
    }

    applyTimeoutId = window.setTimeout(() => {
      if (reloadTriggered) return;
      if (!swRegistration?.waiting) {
        // Waiting worker activated even if controllerchange raced
        performReload();
        return;
      }
      userInitiatedUpdate = false;
      setState({
        isApplyingUpdate: false,
        updateError:
          'Could not finish switching to the new version automatically. Tap Update Sonko to try again.',
      });
    }, APPLY_TIMEOUT_MS);

    try {
      if (waiting) {
        waiting.postMessage({ type: 'SKIP_WAITING' });
      } else if (updateServiceWorkerFn) {
        await updateServiceWorkerFn(true);
      }
      return true;
    } catch {
      userInitiatedUpdate = false;
      if (applyTimeoutId !== null) {
        window.clearTimeout(applyTimeoutId);
        applyTimeoutId = null;
      }
      setState({
        isApplyingUpdate: false,
        updateError: 'Update activation failed. Please try again or reload the page.',
      });
      return false;
    }
  }

  // 3. Fallback when remote version changed without a waiting SW
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setState({
      isApplyingUpdate: false,
      updateError:
        'You are offline right now. Your current version will keep working until you reconnect.',
    });
    return false;
  }

  if (swRegistration?.installing) {
    const installed = await new Promise<boolean>((resolve) => {
      const worker = swRegistration?.installing;
      if (!worker) {
        resolve(false);
        return;
      }
      const timer = window.setTimeout(() => resolve(false), 4000);
      const onState = () => {
        if (worker.state === 'installed') {
          window.clearTimeout(timer);
          worker.removeEventListener('statechange', onState);
          resolve(true);
        } else if (worker.state === 'redundant') {
          window.clearTimeout(timer);
          worker.removeEventListener('statechange', onState);
          resolve(false);
        }
      };
      worker.addEventListener('statechange', onState);
    });

    if (installed && swRegistration?.waiting) {
      setState({ isApplyingUpdate: false });
      return applyAppUpdate();
    }
  }

  const remote = await fetchRemoteBuildInfo();
  if (!remote) {
    setState({
      isApplyingUpdate: false,
      updateError:
        'Unable to reach the server right now. You can keep playing and try updating shortly.',
    });
    return false;
  }

  performReload();
  return true;
}

export function initAppUpdateManager() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (userInitiatedUpdate) {
        performReload();
      } else {
        // Another tab or external activation took control -> never interrupt active play; queue prompt
        externalActivationPending = true;
        setState({
          updateAvailable: true,
          updateError: null,
        });
      }
    });
  }

  if (import.meta.env.PROD) {
    updateServiceWorkerFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        markWaitingReady();
        void fetchRemoteBuildInfo().then((remote) => {
          if (remote && remote.buildId !== currentBuild.buildId) {
            setState({ availableBuildId: remote.buildId });
          }
        });
      },
      onOfflineReady() {
        setState({ offlineReady: true });
      },
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration ?? null;
        if (registration) {
          if (registration.waiting) {
            markWaitingReady();
          }
          if (registration.installing) {
            watchInstallingWorker(registration.installing);
          }
          registration.addEventListener('updatefound', () => {
            watchInstallingWorker(registration.installing);
          });
        }

        window.setTimeout(() => {
          void checkForUpdates({ force: true });
        }, 2500);

        if (pollIntervalId !== null) {
          window.clearInterval(pollIntervalId);
        }
        pollIntervalId = window.setInterval(() => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            void checkForUpdates();
          }
        }, UPDATE_POLL_INTERVAL_MS);
      },
      onRegisterError() {
        // Keep app fully operational even if SW registration fails (e.g. private mode / dev)
      },
    });
  } else {
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
      void navigator.serviceWorker
        .getRegistrations()
        .then(async (regs) => {
          if (regs.length === 0) return;
          await Promise.all(regs.map((r) => r.unregister()));
          if ('caches' in window) {
            const keys = await window.caches.keys();
            await Promise.all(keys.map((k) => window.caches.delete(k)));
          }
        })
        .catch(() => undefined);
    }
    updateServiceWorkerFn = async () => {
      window.location.reload();
    };
  }

  const handleVisibilityCheck = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void checkForUpdates();
    }
  };
  const handleFocusCheck = () => {
    if (navigator.onLine) {
      void checkForUpdates();
    }
  };
  const handleOnlineCheck = () => {
    void checkForUpdates({ force: true });
  };

  document.addEventListener('visibilitychange', handleVisibilityCheck);
  window.addEventListener('focus', handleFocusCheck);
  window.addEventListener('online', handleOnlineCheck);
}
