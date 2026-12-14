import '@testing-library/jest-dom/vitest';

// Registering cleanup here keeps every jsdom file isolated; node-environment
// suites never render, so this is a no-op for them.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
