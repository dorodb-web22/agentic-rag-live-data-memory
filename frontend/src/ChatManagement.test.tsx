// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

type MockServerConv = {
  id: string;
  thread_id: string;
  title: string;
  updated_at: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    evidence: null;
    trace_url: null;
    created_at: string;
  }>;
};

function createStatefulBackend(initial: MockServerConv[]) {
  const store = initial.map((item) => ({ ...item, messages: [...item.messages] }));

  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url === '/api/auth/me') {
      return new Response(
        JSON.stringify({
          id: 'user-1',
          name: 'Dorothy Barma',
          email: 'dorothy@example.com',
          picture: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url === '/api/health/deep') {
      return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
    }

    if (url === '/api/integrations') {
      return new Response(JSON.stringify({ integrations: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url === '/api/conversations' && method === 'GET') {
      return new Response(
        JSON.stringify({
          conversations: store.map(({ id, thread_id, title, updated_at }) => ({
            id,
            thread_id,
            title,
            updated_at,
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const convMatch = url.match(/^\/api\/conversations\/([^/]+)$/);
    if (convMatch) {
      const threadId = decodeURIComponent(convMatch[1]);
      const idx = store.findIndex((c) => c.thread_id === threadId);

      if (method === 'GET') {
        if (idx < 0) return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
        return new Response(JSON.stringify(store[idx]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'PATCH') {
        if (idx < 0) return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
        const body = JSON.parse(String(init?.body ?? '{}')) as { title?: string };
        const cleaned = (body.title ?? '').trim().replace(/\s+/g, ' ');
        if (!cleaned) {
          return new Response(JSON.stringify({ detail: 'Title must not be blank' }), {
            status: 422,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        store[idx] = { ...store[idx], title: cleaned };
        const { id, thread_id, title, updated_at } = store[idx];
        return new Response(JSON.stringify({ id, thread_id, title, updated_at }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'DELETE') {
        if (idx < 0) return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
        store.splice(idx, 1);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    throw new Error(`Unhandled fetch: ${method} ${url}`);
  });

  return { store, fetchMock };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Chat Management — Rename & Delete via Three-Dot Menu', () => {
  it('shows only Rename and Delete in the three-dot menu, renames by thread_id, updates UI immediately, and persists after refresh', async () => {
    const { fetchMock } = createStatefulBackend([
      {
        id: 'c1',
        thread_id: 'thread-alpha',
        title: 'Duplicate title',
        updated_at: '2026-12-01T12:00:00Z',
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'Alpha question',
            evidence: null,
            trace_url: null,
            created_at: '2026-12-01T12:00:00Z',
          },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Alpha answer',
            evidence: null,
            trace_url: null,
            created_at: '2026-12-01T12:00:01Z',
          },
        ],
      },
      {
        id: 'c2',
        thread_id: 'thread-beta',
        title: 'Duplicate title',
        updated_at: '2026-12-01T11:00:00Z',
        messages: [],
      },
    ]);

    const firstRender = render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('Duplicate title')).toHaveLength(2);
    });

    // Open thread-alpha so topbar also displays its title
    fireEvent.click(screen.getAllByText('Duplicate title')[0]);
    await waitFor(() => {
      expect(screen.getByText('Alpha answer')).toBeTruthy();
    });

    // Open three-dot menu Specifically for thread-beta (proves ID-based targeting, not title matching)
    fireEvent.click(screen.getByTestId('chat-menu-trigger-thread-beta'));
    const menu = screen.getByTestId('chat-menu-thread-beta');
    const menuItems = within(menu).getAllByRole('menuitem');
    expect(menuItems.map((el) => el.textContent)).toEqual(['Rename', 'Delete']);

    // Cancel rename leaves title untouched and makes no PATCH call
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Rename' }));
    const cancelInput = screen.getByLabelText('Edit chat title') as HTMLInputElement;
    expect(cancelInput.value).toBe('Duplicate title');
    fireEvent.change(cancelInput, { target: { value: 'Discarded draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Edit chat title')).toBeNull();
    expect(
      within(screen.getByTestId('left-sidebar')).getAllByText('Duplicate title'),
    ).toHaveLength(2);

    // Rename thread-alpha -> updates sidebar + active topbar immediately and persists via PATCH
    fireEvent.click(screen.getByTestId('chat-menu-trigger-thread-alpha'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByLabelText('Edit chat title') as HTMLInputElement;
    expect(input.value).toBe('Duplicate title');
    fireEvent.change(input, { target: { value: 'Q4 Architecture Review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/conversations/thread-alpha',
        expect.objectContaining({
          method: 'PATCH',
          credentials: 'include',
          body: JSON.stringify({ title: 'Q4 Architecture Review' }),
        }),
      );
    });

    // Both sidebar item and active chat header reflect new title; thread-beta remains 'Duplicate title'
    expect(screen.getAllByText('Q4 Architecture Review').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Duplicate title')).toHaveLength(1);

    // Simulate page refresh -> renamed title persists from backend
    firstRender.unmount();
    render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Q4 Architecture Review')).toBeTruthy();
    });
    expect(screen.getByText('Duplicate title')).toBeTruthy();
  });

  it('prompts confirmation before deleting, leaves chat untouched on Cancel, deletes only target chat on Confirm, and persists after refresh', async () => {
    const { fetchMock } = createStatefulBackend([
      {
        id: 'c1',
        thread_id: 'thread-keep',
        title: 'Keep This Roadmap Chat',
        updated_at: '2026-12-01T12:00:00Z',
        messages: [],
      },
      {
        id: 'c2',
        thread_id: 'thread-delete-me',
        title: 'Obsolete Scratchpad Chat',
        updated_at: '2026-12-01T10:00:00Z',
        messages: [],
      },
    ]);

    const firstRender = render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Keep This Roadmap Chat')).toBeTruthy();
      expect(screen.getByText('Obsolete Scratchpad Chat')).toBeTruthy();
    });

    // Click Delete -> opens confirmation dialog -> Cancel leaves conversation intact
    fireEvent.click(screen.getByTestId('chat-menu-trigger-thread-delete-me'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));

    const dialog = screen.getByTestId('delete-chat-dialog');
    expect(dialog.textContent).toContain('Obsolete Scratchpad Chat');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Obsolete Scratchpad Chat')).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([u, i]) => String(u).includes('thread-delete-me') && i?.method === 'DELETE',
      ),
    ).toBe(false);

    // Open menu again -> Delete -> Confirm removes ONLY thread-delete-me immediately
    fireEvent.click(screen.getByTestId('chat-menu-trigger-thread-delete-me'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(screen.getByTestId('confirm-delete-chat-btn'));

    await waitFor(() => {
      expect(screen.queryByText('Obsolete Scratchpad Chat')).toBeNull();
    });
    expect(screen.getByText('Keep This Roadmap Chat')).toBeTruthy();

    // Simulate page refresh -> deleted conversation does not reappear; other chat remains
    firstRender.unmount();
    render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Keep This Roadmap Chat')).toBeTruthy();
    });
    expect(screen.queryByText('Obsolete Scratchpad Chat')).toBeNull();
  });

  it('surfaces backend errors gracefully during Rename and Delete without corrupting sidebar state', async () => {
    const { fetchMock } = createStatefulBackend([
      {
        id: 'c1',
        thread_id: 'thread-err',
        title: 'Resilient Thread',
        updated_at: '2026-12-01T12:00:00Z',
        messages: [],
      },
    ]);

    render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Resilient Thread')).toBeTruthy();
    });

    // Simulate 500 error on PATCH
    fetchMock.mockImplementationOnce(async () =>
      new Response(JSON.stringify({ detail: 'Database temporarily unavailable.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    fireEvent.click(screen.getByTestId('chat-menu-trigger-thread-err'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    fireEvent.change(screen.getByLabelText('Edit chat title'), {
      target: { value: 'Attempted Title' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Database temporarily unavailable.');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Resilient Thread')).toBeTruthy();

    // Simulate 500 error on DELETE -> dialog shows error and keeps thread in sidebar
    fetchMock.mockImplementationOnce(async () =>
      new Response(JSON.stringify({ detail: 'Could not delete conversation.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    fireEvent.click(screen.getByTestId('chat-menu-trigger-thread-err'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(screen.getByTestId('confirm-delete-chat-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('delete-chat-error').textContent).toContain(
        'Failed to delete conversation (500).',
      );
    });
    fireEvent.click(within(screen.getByTestId('delete-chat-dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Resilient Thread')).toBeTruthy();
  });
});
