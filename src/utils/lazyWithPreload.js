import React from 'react';

/**
 * A small React.lazy wrapper that exposes a shared preload promise.
 *
 * When the module is ready before the first render, render its component
 * synchronously instead of committing a one-frame Suspense fallback. If the
 * component has already entered the lazy/Suspense path, keep that same lazy
 * component identity for the rest of its lifetime to avoid remounting it.
 * Rejected imports clear the in-flight promise. The ErrorBoundary's explicit
 * retry callback replaces React.lazy's rejected payload before rendering again.
 */
export function lazyWithPreload(importModule) {
  let modulePromise = null;
  let loadedModule = null;
  let LazyComponent = null;
  let lazyComponentWasRendered = false;

  const preload = () => {
    if (loadedModule) return Promise.resolve(loadedModule);

    if (!modulePromise) {
      let requestPromise;
      const importPromise = Promise.resolve()
        .then(importModule)
        .then(module => {
          if (!module || !module.default) {
            throw new Error('A preloaded React component must have a default export.');
          }
          // A manual retry may have superseded this request while it was in
          // flight. Only the currently active request may populate the cache.
          if (modulePromise === requestPromise) loadedModule = module;
          return module;
        });

      requestPromise = importPromise.catch(error => {
        // Clear only the shared request here. React.lazy owns a separate
        // rejected payload; the ErrorBoundary calls retry() after it commits
        // its fallback, avoiding an immediate render-time retry loop.
        if (modulePromise === requestPromise) modulePromise = null;
          throw error;
      });
      modulePromise = requestPromise;
    }

    return modulePromise;
  };

  function PreloadableLazyComponent(props) {
    if (loadedModule && !lazyComponentWasRendered) {
      return React.createElement(loadedModule.default, props);
    }

    if (!LazyComponent) LazyComponent = React.lazy(preload);
    lazyComponentWasRendered = true;
    return React.createElement(LazyComponent, props);
  }

  PreloadableLazyComponent.preload = preload;
  PreloadableLazyComponent.retry = () => {
    modulePromise = null;
    LazyComponent = null;
    lazyComponentWasRendered = false;
  };
  return PreloadableLazyComponent;
}
