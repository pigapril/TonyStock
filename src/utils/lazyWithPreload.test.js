import React, { Suspense } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary } from '../components/Common/ErrorBoundary/ErrorBoundary';
import { lazyWithPreload } from './lazyWithPreload';

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

afterEach(() => {
  jest.restoreAllMocks();
});

test('renders a successfully preloaded component synchronously without a Suspense fallback', async () => {
  const importModule = jest.fn(async () => ({ default: () => <p>preloaded page</p> }));
  const Page = lazyWithPreload(importModule);

  await Page.preload();
  render(
    <Suspense fallback={<p>loading fallback</p>}>
      <Page />
    </Suspense>
  );

  expect(screen.getByText('preloaded page')).toBeInTheDocument();
  expect(screen.queryByText('loading fallback')).not.toBeInTheDocument();
  expect(importModule).toHaveBeenCalledTimes(1);
});

test('shares an in-flight preload with React.lazy while preserving the Suspense fallback', async () => {
  const request = deferred();
  const importModule = jest.fn(() => request.promise);
  const Page = lazyWithPreload(importModule);
  const preload = Page.preload();

  render(
    <Suspense fallback={<p>loading fallback</p>}>
      <Page />
    </Suspense>
  );

  expect(screen.getByText('loading fallback')).toBeInTheDocument();
  await act(async () => {
    request.resolve({ default: () => <p>loaded page</p> });
    await preload;
  });

  expect(screen.getByText('loaded page')).toBeInTheDocument();
  expect(importModule).toHaveBeenCalledTimes(1);
});

test('resets a rejected lazy import so the existing ErrorBoundary retry can request a fresh chunk', async () => {
  // React logs the deliberately thrown chunk error before the boundary handles it.
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const importModule = jest.fn()
    .mockRejectedValueOnce(new Error('temporary chunk failure'))
    .mockResolvedValueOnce({ default: () => <p>recovered page</p> });
  const Page = lazyWithPreload(importModule);

  render(
    <Suspense fallback={<p>loading fallback</p>}>
      <ErrorBoundary
        onError={() => Page.retry()}
        onRetry={() => Page.retry()}
        fallback={(_, retry) => (
          <button type="button" onClick={retry}>Retry chunk</button>
        )}
      >
        <Page />
      </ErrorBoundary>
    </Suspense>
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Retry chunk' }));

  expect(await screen.findByText('recovered page')).toBeInTheDocument();
  expect(importModule).toHaveBeenCalledTimes(2);
});

test('recreates a rejected lazy component after leaving and revisiting without clicking Retry', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const importModule = jest.fn()
    .mockRejectedValueOnce(new Error('temporary chunk failure'))
    .mockResolvedValueOnce({ default: () => <p>revisited page</p> });
  const Page = lazyWithPreload(importModule);
  const renderPage = () => render(
    <Suspense fallback={<p>loading fallback</p>}>
      <ErrorBoundary
        onError={() => Page.retry()}
        onRetry={() => Page.retry()}
        fallback={() => <p role="alert">chunk unavailable</p>}
      >
        <Page />
      </ErrorBoundary>
    </Suspense>
  );

  const firstVisit = renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('chunk unavailable');
  firstVisit.unmount();

  renderPage();

  expect(await screen.findByText('revisited page')).toBeInTheDocument();
  expect(importModule).toHaveBeenCalledTimes(2);
});

test('a stale rejected preload cannot clear a newer in-flight request', async () => {
  const staleRequest = deferred();
  const activeRequest = deferred();
  const importModule = jest.fn()
    .mockImplementationOnce(() => staleRequest.promise)
    .mockImplementationOnce(() => activeRequest.promise);
  const Page = lazyWithPreload(importModule);
  const stalePreload = Page.preload();

  Page.retry();
  const activePreload = Page.preload();
  staleRequest.reject(new Error('stale request failed'));
  await expect(stalePreload).rejects.toThrow('stale request failed');

  await act(async () => {
    activeRequest.resolve({ default: () => <p>active request page</p> });
    await activePreload;
  });

  render(
    <Suspense fallback={<p>loading fallback</p>}>
      <Page />
    </Suspense>
  );

  expect(screen.getByText('active request page')).toBeInTheDocument();
  expect(importModule).toHaveBeenCalledTimes(2);
});
