// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import {
  CENTER_CHAT_MIN_WIDTH,
  LEFT_SIDEBAR_BOUNDS,
  PANEL_WIDTHS_STORAGE_KEY,
  RIGHT_SIDEBAR_BOUNDS,
} from './panelSizing';

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
  fireEvent(window, new Event('resize'));
}

function mockAuthenticatedWorkspace() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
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
    if (url === '/api/conversations') {
      return new Response(
        JSON.stringify({
          conversations: [
            {
              id: 'conv-1',
              thread_id: 'thread-1',
              title: 'Very long quarterly architecture and multi-source retrieval review conversation',
              updated_at: '2026-11-29T10:00:00Z',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url === '/api/integrations') {
      return new Response(JSON.stringify({ integrations: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/health/deep') {
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unhandled fetch URL: ${url}`);
  });
}

beforeEach(() => {
  localStorage.clear();
  setViewportWidth(1440);
});

afterEach(() => {
  cleanup();
  document.body.classList.remove('is-resizing-panels');
  vi.restoreAllMocks();
});

describe('Resizable Side Panels (Left Sidebar & Right Details Panel)', () => {
  it('resizes left sidebar and right Details panel independently via mouse drag and enforces min/max bounds', async () => {
    mockAuthenticatedWorkspace();
    render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Welcome, Dorothy!')).toBeTruthy();
    });

    const leftSidebar = screen.getByTestId('left-sidebar');
    const leftResizer = screen.getByTestId('left-panel-resizer');
    expect(leftSidebar.style.width).toBe(`${LEFT_SIDEBAR_BOUNDS.defaultWidth}px`);
    expect(screen.queryByTestId('right-panel-resizer')).toBeNull();

    // Open right Details panel
    fireEvent.click(screen.getByRole('button', { name: /Sources & trace/i }));

    const detailsPanel = screen.getByTestId('details-panel');
    const rightResizer = screen.getByTestId('right-panel-resizer');
    expect(detailsPanel.style.width).toBe(`${RIGHT_SIDEBAR_BOUNDS.defaultWidth}px`);

    // Widen left sidebar by +60px -> 360px; right Details panel stays 400px
    fireEvent.mouseDown(leftResizer, { button: 0, clientX: 300 });
    expect(document.body.classList.contains('is-resizing-panels')).toBe(true);
    expect(leftResizer.classList.contains('panel-resizer--dragging')).toBe(true);

    fireEvent.mouseMove(window, { clientX: 360 });
    expect(leftSidebar.style.width).toBe('360px');
    expect(detailsPanel.style.width).toBe('400px');

    // Clamp left sidebar at max (420px) and min (220px)
    fireEvent.mouseMove(window, { clientX: 900 });
    expect(leftSidebar.style.width).toBe(`${LEFT_SIDEBAR_BOUNDS.max}px`);
    fireEvent.mouseMove(window, { clientX: 50 });
    expect(leftSidebar.style.width).toBe(`${LEFT_SIDEBAR_BOUNDS.min}px`);
    fireEvent.mouseMove(window, { clientX: 350 }); // 300 + 50 = 350px
    expect(leftSidebar.style.width).toBe('350px');

    fireEvent.mouseUp(window);
    expect(document.body.classList.contains('is-resizing-panels')).toBe(false);

    // Widen right Details panel by dragging left (-110px) -> 510px; left sidebar stays 350px
    fireEvent.mouseDown(rightResizer, { button: 0, clientX: 1040 });
    fireEvent.mouseMove(window, { clientX: 930 });
    expect(detailsPanel.style.width).toBe('510px');
    expect(leftSidebar.style.width).toBe('350px');

    // Clamp right Details panel at max (600px) and min (300px)
    fireEvent.mouseMove(window, { clientX: 200 });
    expect(detailsPanel.style.width).toBe(`${RIGHT_SIDEBAR_BOUNDS.max}px`);
    fireEvent.mouseMove(window, { clientX: 1350 });
    expect(detailsPanel.style.width).toBe(`${RIGHT_SIDEBAR_BOUNDS.min}px`);
    fireEvent.mouseUp(window);
  });

  it('restores persisted widths across page remounts and supports touch, keyboard, and double-click reset', async () => {
    mockAuthenticatedWorkspace();
    const firstRender = render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Welcome, Dorothy!')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Sources & trace/i }));

    const leftResizer = screen.getByTestId('left-panel-resizer');
    const rightResizer = screen.getByTestId('right-panel-resizer');

    // Touch drag on left splitter: 300 -> 340
    fireEvent.touchStart(leftResizer, { touches: [{ clientX: 300 }] });
    fireEvent.touchMove(window, { touches: [{ clientX: 340 }] });
    fireEvent.touchEnd(window);
    expect(screen.getByTestId('left-sidebar').style.width).toBe('340px');

    // Keyboard resize on right splitter: ArrowLeft widens right panel by 16px (400 -> 416), Shift+ArrowLeft +48px -> 464
    fireEvent.keyDown(rightResizer, { key: 'ArrowLeft' });
    expect(screen.getByTestId('details-panel').style.width).toBe('416px');
    fireEvent.keyDown(rightResizer, { key: 'ArrowLeft', shiftKey: true });
    expect(screen.getByTestId('details-panel').style.width).toBe('464px');

    expect(JSON.parse(localStorage.getItem(PANEL_WIDTHS_STORAGE_KEY) || '{}')).toEqual({
      left: 340,
      right: 464,
    });

    // Simulate page refresh (unmount + fresh render)
    firstRender.unmount();

    render(<App onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Welcome, Dorothy!')).toBeTruthy();
    });

    expect(screen.getByTestId('left-sidebar').style.width).toBe('340px');
    fireEvent.click(screen.getByRole('button', { name: /Sources & trace/i }));
    expect(screen.getByTestId('details-panel').style.width).toBe('464px');

    // Double-click splitter resets panel back to default width
    fireEvent.doubleClick(screen.getByTestId('left-panel-resizer'));
    expect(screen.getByTestId('left-sidebar').style.width).toBe(
      `${LEFT_SIDEBAR_BOUNDS.defaultWidth}px`,
    );
  });

  it('enforces central chat minimum width on narrower desktops and switches to overlay drawers on mobile viewports', async () => {
    mockAuthenticatedWorkspace();
    setViewportWidth(1140);
    render(<App onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Welcome, Dorothy!')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Sources & trace/i }));

    // At 1140px with left=300px, right panel max is 1140 - 300 - 400 = 440px (< 600px)
    const rightResizer = screen.getByTestId('right-panel-resizer');
    expect(Number(rightResizer.getAttribute('aria-valuemax'))).toBe(
      1140 - LEFT_SIDEBAR_BOUNDS.defaultWidth - CENTER_CHAT_MIN_WIDTH,
    );

    fireEvent.mouseDown(rightResizer, { button: 0, clientX: 740 });
    fireEvent.mouseMove(window, { clientX: 200 });
    fireEvent.mouseUp(window);
    expect(screen.getByTestId('details-panel').style.width).toBe('440px');

    // Switch to mobile viewport (<= 900px): splitters hide, backdrop scrim appears, inline desktop width is cleared
    setViewportWidth(720);
    await waitFor(() => {
      expect(screen.queryByTestId('left-panel-resizer')).toBeNull();
      expect(screen.queryByTestId('right-panel-resizer')).toBeNull();
    });
    expect(screen.getByTestId('left-sidebar').style.width).toBe('');
    expect(screen.getByTestId('details-panel').style.width).toBe('');
    expect(screen.getByRole('button', { name: /Close details backdrop/i })).toBeTruthy();

    // Tapping mobile backdrop closes Details drawer cleanly
    fireEvent.click(screen.getByRole('button', { name: /Close details backdrop/i }));
    expect(screen.getByTestId('details-panel').getAttribute('aria-hidden')).toBe('true');
  });
});
