import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { exampleStalls } from './dev/exampleStalls';
import { adminAct, checkStall, loadAdminStalls, loadMe, loadStalls, reportStall, saveStall } from './lib/api';
import type { Position } from './types';

// jsdom has no WebGL. The real map is checked in a browser.
vi.mock('./components/StallMap', () => ({ StallMap: () => null }));
vi.mock('./components/PinPicker', () => ({
  PinPicker: ({ onChange }: { onChange: (p: Position, town: string) => void }) => (
    <button type="button" onClick={() => onChange({ lat: -36.35, lng: 174.716 }, 'Matakana')}>Test pin</button>
  ),
}));
vi.mock('./lib/api', async (original) => ({
  ...(await original<typeof import('./lib/api')>()),
  loadStalls: vi.fn(),
  loadMe: vi.fn(),
  saveStall: vi.fn(),
  checkStall: vi.fn(),
  reportStall: vi.fn(),
  loadAdminStalls: vi.fn(),
  adminAct: vi.fn(),
}));

beforeEach(() => {
  window.location.hash = '';
  sessionStorage.clear();
  vi.mocked(loadStalls).mockResolvedValue(exampleStalls());
  vi.mocked(loadMe).mockResolvedValue({ email: null, isAdmin: false, stallIds: [] });
  window.scrollTo = vi.fn() as typeof window.scrollTo;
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

it('asks people to sign in before adding a stall', async () => {
  window.location.hash = '#/add';
  render(<App />);
  await screen.findByLabelText('Your email');
  expect(screen.queryByText('Put it on the map')).toBeNull();
});

it('adds a stall with the suggested town, region and name, then shows it', async () => {
  vi.mocked(loadMe).mockResolvedValue({ email: 'me@example.com', isAdmin: false, stallIds: [] });
  vi.mocked(saveStall).mockImplementation(async (draft: any) => ({
    ...draft, ...draft.position, id: 'new', photoUrl: null, stock: 'in_stock',
    checkedAt: new Date().toISOString(), confirmed: false, isExample: false,
  }));
  window.location.hash = '#/add';
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Put it on the map' }));
  expect(screen.getByText('Put the pin where the stall is.')).toBeTruthy();
  expect(screen.getByText("Add at least one thing that's for sale.")).toBeTruthy();
  expect(saveStall).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole('button', { name: 'Test pin' }));
  const products = within(screen.getByRole('group', { name: "What's for sale?" }));
  await userEvent.click(products.getByRole('button', { name: 'Eggs' }));
  await userEvent.type(screen.getByLabelText('Price of product 1'), '$8 a dozen');
  await userEvent.click(screen.getByLabelText(/It has a sign/));
  await userEvent.click(screen.getByRole('button', { name: 'Put it on the map' }));

  await screen.findByRole('heading', { name: 'Eggs at Matakana' });
  expect(vi.mocked(saveStall).mock.calls[0]![0]).toMatchObject({ town: 'Matakana', region: 'Auckland', payments: ['cash'] });
  expect(screen.getByText(/It's on the map/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Change these details' })).toBeTruthy();
});

const realStall = { ...exampleStalls()[3]!, id: 'real', name: 'Test stall', isExample: false };

it('updates the stock in one tap, and clears the out-of-date warning', async () => {
  vi.mocked(loadStalls).mockResolvedValue([realStall]);
  vi.mocked(checkStall).mockResolvedValue({ ...realStall, stock: 'sold_out', checkedAt: new Date().toISOString() });
  window.location.hash = '#/stall/real';
  render(<App />);
  const page = within((await screen.findByRole('heading', { name: 'Test stall' })).closest('main')!);
  expect(page.getByText(/may be out of date/)).toBeTruthy();
  await userEvent.click(page.getByRole('button', { name: 'Sold out' }));
  await page.findByText(/That helps the next person/);
  expect(checkStall).toHaveBeenCalledWith('real', 'sold_out', expect.any(String));
  expect(page.getByText('Last checked just now')).toBeTruthy();
  expect(page.queryByText(/may be out of date/)).toBeNull();
});

it('sends a report once a reason is chosen', async () => {
  vi.mocked(loadStalls).mockResolvedValue([realStall]);
  vi.mocked(reportStall).mockResolvedValue({ ok: true });
  window.location.hash = '#/stall/real';
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Report a problem' }));
  await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
  expect(screen.getByRole('alert').textContent).toBe('Choose what is wrong.');
  await userEvent.click(screen.getByLabelText("It's not there any more"));
  await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
  await screen.findByText(/We'll take a look/);
  expect(reportStall).toHaveBeenCalledWith('real', 'gone', '');
});

it('keeps the admin page for admins, and asks twice before removing', async () => {
  window.location.hash = '#/admin';
  vi.mocked(loadMe).mockResolvedValue({ email: 'me@example.com', isAdmin: false, stallIds: [] });
  const { unmount } = render(<App />);
  await screen.findByText(/only for admins/);
  expect(loadAdminStalls).not.toHaveBeenCalled();
  unmount();

  vi.mocked(loadMe).mockResolvedValue({ email: 'admin@example.com', isAdmin: true, stallIds: [] });
  vi.mocked(loadAdminStalls).mockResolvedValue([{ ...realStall, hidden: false, addedAt: realStall.checkedAt, reports: [] }]);
  vi.mocked(adminAct).mockResolvedValue({ ok: true });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
  expect(adminAct).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove for good' }));
  expect(adminAct).toHaveBeenCalledWith('real', 'remove');
});
