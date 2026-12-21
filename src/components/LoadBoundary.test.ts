import { describe, expect, it } from 'vitest';
import { LoadBoundary } from './LoadBoundary';

describe('LoadBoundary', () => {
  const failure = (message: string) => LoadBoundary.getDerivedStateFromError(new Error(message)).failure;

  it('recognizes three.js failing to create a WebGL context, with or without the THREE.WebGLRenderer prefix', () => {
    expect(failure('Error creating WebGL context.')).toBe('webglUnavailable');
    expect(failure('Error creating WebGL context with your selected attributes.')).toBe('webglUnavailable');
    expect(failure('THREE.WebGLRenderer: Error creating WebGL context.')).toBe('webglUnavailable');
    expect(failure('THREE.WebGLRenderer: Error creating WebGL context with your selected attributes.')).toBe('webglUnavailable');
  });

  it('treats any other error as a failed load', () => {
    expect(failure('Failed to fetch dynamically imported module')).toBe('loadFailed');
    expect(LoadBoundary.getDerivedStateFromError('not an error').failure).toBe('loadFailed');
  });
});
