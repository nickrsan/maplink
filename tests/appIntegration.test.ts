import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detectDeviceEnvironment } from '../src/core/device';
import {
  loadUserRedirectPreference,
  saveUserRedirectPreference
} from '../src/core/preferences';
import { mountMapLinkApp } from '../src/ui/appView';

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

describe('MapLink Application Integration & End-to-End Flows', () => {
  let rootElement: HTMLElement;
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true
    });
    document.body.innerHTML = '<div id="app"></div>';
    rootElement = document.getElementById('app')!;
  });

  it('renders Receiver Choice View with 4 large service buttons when receiving ?url= without saved auto-redirect', () => {
    const sharedGoogleUrl =
      'https://www.google.com/maps/place/Eiffel+Tower/@48.8583701,2.2944813,17z';
    const app = mountMapLinkApp({
      rootElement,
      windowLocation: {
        href: `https://maplink.example.com/?url=${encodeURIComponent(sharedGoogleUrl)}`,
        search: `?url=${encodeURIComponent(sharedGoogleUrl)}`,
        origin: 'https://maplink.example.com',
        pathname: '/'
      },
      deviceEnvironment: detectDeviceEnvironment('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
    });

    const viewRoot = rootElement.querySelector('[data-view="receiver-choice"]');
    expect(viewRoot).not.toBeNull();

    expect(rootElement.querySelector('#choice-heading')?.textContent).toBe('Eiffel Tower');

    // Verify all 4 primary service buttons exist in the main grid
    const primaryGridButtons = rootElement.querySelectorAll(
      '#receiver-service-buttons [data-service-id]'
    );
    expect(primaryGridButtons.length).toBe(4);

    // Verify map preview initialized in pinned state
    const mapCanvas = rootElement.querySelector<HTMLElement>('#receiver-map-preview');
    expect(mapCanvas?.dataset.previewState).toBe('pinned');
    expect(mapCanvas?.dataset.previewLat).toBe('48.8583701');

    app.destroy();
  });

  it('includes the Android Map Intent button directly in the primary list on Android devices', () => {
    const sharedAppleUrl = 'https://maps.apple.com/?q=Space+Needle&ll=47.6205,-122.3493';
    const app = mountMapLinkApp({
      rootElement,
      windowLocation: {
        href: `https://maplink.example.com/?url=${encodeURIComponent(sharedAppleUrl)}`,
        search: `?url=${encodeURIComponent(sharedAppleUrl)}`,
        origin: 'https://maplink.example.com',
        pathname: '/'
      },
      deviceEnvironment: detectDeviceEnvironment('Mozilla/5.0 (Linux; Android 14; Pixel 8)')
    });

    const primaryGridButtons = rootElement.querySelectorAll(
      '#receiver-service-buttons [data-service-id]'
    );
    expect(primaryGridButtons.length).toBe(5);
    const androidBtn = rootElement.querySelector('[data-service-id="android-intent"]');
    expect(androidBtn?.getAttribute('href')).toContain('geo:47.6205,-122.3493');

    app.destroy();
  });

  it('saves preference when user checks "Always open automatically" and clicks a service, then auto-redirects on next visit', () => {
    const navigatedUrls: string[] = [];
    const sharedUrl = 'https://www.openstreetmap.org/?mlat=48.85837&mlon=2.29448#map=17/48.85837/2.29448';

    // First visit: user sees choice screen, checks "Always open automatically", and clicks Cartes.app
    const firstVisit = mountMapLinkApp({
      rootElement,
      windowLocation: {
        href: `https://maplink.example.com/?url=${encodeURIComponent(sharedUrl)}`,
        search: `?url=${encodeURIComponent(sharedUrl)}`,
        origin: 'https://maplink.example.com',
        pathname: '/'
      },
      onNavigate: (url) => navigatedUrls.push(url)
    });

    const alwaysCheckbox = rootElement.querySelector<HTMLInputElement>('#always-open-checkbox')!;
    alwaysCheckbox.checked = true;
    alwaysCheckbox.dispatchEvent(new Event('change'));

    const cartesBtn = rootElement.querySelector<HTMLAnchorElement>('[data-service-id="cartes"]')!;
    cartesBtn.click();

    expect(navigatedUrls.length).toBe(1);
    expect(navigatedUrls[0]).toContain('https://cartes.app/');
    expect(loadUserRedirectPreference()?.preferredService).toBe('cartes');
    expect(loadUserRedirectPreference()?.alwaysRedirectAutomatically).toBe(true);

    firstVisit.destroy();

    // Second visit: user opens another shared link; app should immediately auto-forward without showing receiver-choice view
    const secondNavigatedUrls: string[] = [];
    const secondSharedUrl = 'https://maps.apple.com/?q=Louvre&ll=48.8606,2.3376';
    const secondVisit = mountMapLinkApp({
      rootElement,
      windowLocation: {
        href: `https://maplink.example.com/?url=${encodeURIComponent(secondSharedUrl)}`,
        search: `?url=${encodeURIComponent(secondSharedUrl)}`,
        origin: 'https://maplink.example.com',
        pathname: '/'
      },
      onNavigate: (url) => secondNavigatedUrls.push(url)
    });

    expect(secondNavigatedUrls.length).toBe(1);
    expect(secondNavigatedUrls[0]).toContain('https://cartes.app/');
    expect(secondNavigatedUrls[0]).toContain('q=Louvre');
    // Verify fallback button view is mounted (in case browser blocks custom scheme) instead of full choice view
    expect(rootElement.querySelector('[data-view="auto-redirect-fallback"]')).not.toBeNull();
    expect(rootElement.querySelector('#auto-redirect-manual-btn')).not.toBeNull();

    secondVisit.destroy();
  });

  it('allows converting links with map preview and changing/resetting saved redirect preference on the homepage', () => {
    // Pre-populate a saved auto-redirect preference
    saveUserRedirectPreference('apple', true);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => []
    }) as unknown as typeof fetch;

    const app = mountMapLinkApp({
      rootElement,
      windowLocation: {
        href: 'https://maplink.example.com/',
        search: '',
        origin: 'https://maplink.example.com',
        pathname: '/'
      },
      fetchImpl: mockFetch
    });

    expect(rootElement.querySelector('[data-view="homepage"]')).not.toBeNull();

    // Verify homepage shows current saved preference (Apple Maps + Auto-forwarding)
    const prefSelect = rootElement.querySelector<HTMLSelectElement>('#pref-service-select')!;
    const prefCheckbox = rootElement.querySelector<HTMLInputElement>(
      '#pref-auto-redirect-checkbox'
    )!;
    expect(prefSelect.value).toBe('apple');
    expect(prefCheckbox.checked).toBe(true);

    // Change preference on homepage to OpenStreetMap and save
    prefSelect.value = 'osm';
    prefCheckbox.checked = true;
    rootElement.querySelector<HTMLButtonElement>('#pref-save-btn')!.click();
    expect(loadUserRedirectPreference()?.preferredService).toBe('osm');

    // Reset preference on homepage
    rootElement.querySelector<HTMLButtonElement>('#pref-reset-btn')!.click();
    expect(loadUserRedirectPreference()).toBeNull();

    // Test converting a link on the homepage and verifying the interactive map preview updates
    const urlInput = rootElement.querySelector<HTMLInputElement>('#map-url-input')!;
    const form = rootElement.querySelector<HTMLFormElement>('#converter-form')!;
    urlInput.value = 'https://www.google.com/maps/place/Eiffel+Tower/@48.85837,2.29448,17z';
    form.dispatchEvent(new Event('submit'));

    const resultsSection = rootElement.querySelector<HTMLElement>('#conversion-results-section')!;
    expect(resultsSection.hidden).toBe(false);

    const shareableOutput = rootElement.querySelector<HTMLInputElement>(
      '#shareable-maplink-output'
    )!;
    expect(shareableOutput.value).toContain('https://maplink.example.com/?url=');

    const homeMapPreview = rootElement.querySelector<HTMLElement>('#home-map-preview')!;
    expect(homeMapPreview.dataset.previewState).toBe('pinned');
    expect(homeMapPreview.dataset.previewLat).toBe('48.85837');

    app.destroy();
  });
});
