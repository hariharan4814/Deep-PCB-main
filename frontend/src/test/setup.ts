import "@testing-library/jest-dom/vitest";

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// jsdom has no object URLs, ResizeObserver or scrollIntoView.
let objectUrlCounter = 0;
Object.defineProperty(URL, "createObjectURL", {
  writable: true,
  value: () => `blob:test-${++objectUrlCounter}`,
});
Object.defineProperty(URL, "revokeObjectURL", { writable: true, value: () => {} });

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.defineProperty(window, "ResizeObserver", { writable: true, value: ResizeObserverStub });
Object.defineProperty(globalThis, "ResizeObserver", { writable: true, value: ResizeObserverStub });
Element.prototype.scrollIntoView = () => {};
