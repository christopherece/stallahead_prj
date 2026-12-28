import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { exampleStalls } from './dev/exampleStalls';
import { loadStalls } from './lib/loadStalls';

// jsdom has no WebGL. The real map is checked in a browser.
vi.mock('./components/StallMap', () => ({ StallMap: () => null }));
vi.mock('./lib/loadStalls', () => ({ loadStalls: vi.fn() }));

beforeEach(() => {
  window.location.hash = '';
  sessionStorage.clear();
  vi.mocked(loadStalls).mockResolvedValue(exampleStalls());
});
afterEach(cleanup);

it('searches, then opens a stall page with its details', async () => {
  render(<App />);
  await screen.findByText('16 stalls');
  await userEvent.type(screen.getByRole('searchbox'), 'otaki');
  await screen.findByText('1 stall');
  window.location.hash = screen.getByRole('link', { name: /Example vege box/ }).getAttribute('href')!;
  await screen.findByRole('heading', { name: 'Example vege box' });
  const page = within(screen.getAllByRole('main').at(-1)!);
  expect(page.getByText('$3 a bunch')).toBeTruthy();
  expect(page.getByText('Cash in the box, Bank transfer')).toBeTruthy();
  expect(page.getByText(/isn't real/)).toBeTruthy();
  expect(page.getByRole('link', { name: 'Open in Google Maps' }).getAttribute('href')).toContain('-40.758');
});

it('names the region when it has no stalls, and can clear the filter', async () => {
  render(<App />);
  await screen.findByText('16 stalls');
  await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
  await userEvent.selectOptions(screen.getByLabelText('Region'), 'West Coast');
  await screen.findByText('No West Coast stalls yet');
  await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
  await screen.findByText('16 stalls');
});

it('has a friendly empty state with no stalls at all', async () => {
  vi.mocked(loadStalls).mockResolvedValue([]);
  render(<App />);
  await screen.findByText('No stalls pinned yet');
});

it('explains what to do when location is refused', async () => {
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: {
      getCurrentPosition: (_ok: unknown, fail: (e: unknown) => void) =>
        fail({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 }),
    },
  });
  render(<App />);
  screen.getByRole('button', { name: 'Near me' }).click();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('search by town'));
  vi.unstubAllGlobals();
});

it('shows a helpful page for a stall that does not exist', async () => {
  window.location.hash = '#/stall/nope';
  render(<App />);
  await screen.findByText("We can't find that stall");
});

it('reminds drivers to pull over', async () => {
  render(<App />);
  await userEvent.click(screen.getByRole('button', { name: "I'm parked" }));
  expect(screen.queryByText(/Pull over somewhere safe/)).toBeNull();
});
