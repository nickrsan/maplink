import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearUserRedirectPreference,
  loadUserRedirectPreference,
  PREFERENCE_STORAGE_KEY,
  saveUserRedirectPreference
} from '../src/core/preferences';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    }
  };
}

describe('UserRedirectPreference localStorage persistence', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true
    });
  });

  it('returns null when no preference is stored', () => {
    expect(loadUserRedirectPreference(memoryStorage)).toBeNull();
  });

  it('saves and loads user redirect preferences accurately', () => {
    saveUserRedirectPreference('cartes', true, memoryStorage);
    const loaded = loadUserRedirectPreference(memoryStorage);
    expect(loaded).not.toBeNull();
    expect(loaded?.preferredService).toBe('cartes');
    expect(loaded?.alwaysRedirectAutomatically).toBe(true);
  });

  it('clears saved user redirect preference', () => {
    saveUserRedirectPreference('apple', true, memoryStorage);
    clearUserRedirectPreference(memoryStorage);
    expect(loadUserRedirectPreference(memoryStorage)).toBeNull();
  });

  it('gracefully handles corrupted localStorage data', () => {
    memoryStorage.setItem(PREFERENCE_STORAGE_KEY, '{not-valid-json');
    expect(loadUserRedirectPreference(memoryStorage)).toBeNull();

    memoryStorage.setItem(
      PREFERENCE_STORAGE_KEY,
      JSON.stringify({ preferredService: 'invalid-service', alwaysRedirectAutomatically: true })
    );
    expect(loadUserRedirectPreference(memoryStorage)).toBeNull();
  });
});
