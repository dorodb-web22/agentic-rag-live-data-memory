// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CENTER_CHAT_MIN_WIDTH,
  DEFAULT_PANEL_WIDTHS,
  LEFT_SIDEBAR_BOUNDS,
  PANEL_WIDTHS_STORAGE_KEY,
  RIGHT_SIDEBAR_BOUNDS,
  computeDraggedPanelWidth,
  loadPanelWidths,
  resolveEffectivePanelWidths,
  savePanelWidths,
} from './panelSizing';

beforeEach(() => {
  localStorage.clear();
});

describe('panelSizing — bounds, drag math & persistence', () => {
  it('uses sensible defaults when localStorage is empty or corrupted', () => {
    expect(loadPanelWidths()).toEqual(DEFAULT_PANEL_WIDTHS);

    localStorage.setItem(PANEL_WIDTHS_STORAGE_KEY, '{not-json');
    expect(loadPanelWidths()).toEqual(DEFAULT_PANEL_WIDTHS);

    localStorage.setItem(PANEL_WIDTHS_STORAGE_KEY, JSON.stringify({ left: 'wide', right: null }));
    expect(loadPanelWidths()).toEqual(DEFAULT_PANEL_WIDTHS);
  });

  it('persists widths and clamps out-of-range stored values to min/max bounds', () => {
    savePanelWidths({ left: 360, right: 480 });
    expect(loadPanelWidths()).toEqual({ left: 360, right: 480 });

    localStorage.setItem(PANEL_WIDTHS_STORAGE_KEY, JSON.stringify({ left: 80, right: 9999 }));
    expect(loadPanelWidths()).toEqual({
      left: LEFT_SIDEBAR_BOUNDS.min,
      right: RIGHT_SIDEBAR_BOUNDS.max,
    });
  });

  it('computes dragged widths in opposite horizontal directions for left vs right panels', () => {
    // Dragging left handle +70px to the right widens left panel from 300 -> 370
    expect(
      computeDraggedPanelWidth({
        side: 'left',
        startWidth: 300,
        startClientX: 300,
        currentClientX: 370,
        otherPanelWidth: 400,
        containerWidth: 1440,
      }),
    ).toBe(370);

    // Dragging right handle -85px to the left widens right panel from 400 -> 485
    expect(
      computeDraggedPanelWidth({
        side: 'right',
        startWidth: 400,
        startClientX: 1040,
        currentClientX: 955,
        otherPanelWidth: 300,
        containerWidth: 1440,
      }),
    ).toBe(485);

    // Dragging right handle +150px to the right clamps at RIGHT_SIDEBAR_BOUNDS.min (300)
    expect(
      computeDraggedPanelWidth({
        side: 'right',
        startWidth: 400,
        startClientX: 1040,
        currentClientX: 1190,
        otherPanelWidth: 300,
        containerWidth: 1440,
      }),
    ).toBe(RIGHT_SIDEBAR_BOUNDS.min);
  });

  it('protects central chat minimum width when desktop viewport is narrow', () => {
    // Viewport 1120px, right panel open at 400px -> max left = 1120 - 400 - 400 = 320px (< 420px)
    const clampedLeft = computeDraggedPanelWidth({
      side: 'left',
      startWidth: 300,
      startClientX: 300,
      currentClientX: 500,
      otherPanelWidth: 400,
      containerWidth: 1120,
    });
    expect(clampedLeft).toBe(1120 - 400 - CENTER_CHAT_MIN_WIDTH);

    // When both open panels exceed desktop budget, resolveEffectivePanelWidths trims slack cleanly
    const resolved = resolveEffectivePanelWidths({
      preferred: { left: 420, right: 600 },
      leftOpen: true,
      rightOpen: true,
      containerWidth: 1200,
    });
    expect(resolved.left + resolved.right).toBe(1200 - CENTER_CHAT_MIN_WIDTH);
    expect(resolved.left).toBeGreaterThanOrEqual(LEFT_SIDEBAR_BOUNDS.min);
    expect(resolved.right).toBeGreaterThanOrEqual(RIGHT_SIDEBAR_BOUNDS.min);
  });
});
