export type PanelSide = 'left' | 'right';

export type PanelBounds = {
  readonly min: number;
  readonly defaultWidth: number;
  readonly max: number;
};

export type PanelWidths = {
  left: number;
  right: number;
};

export const LEFT_SIDEBAR_BOUNDS: PanelBounds = {
  min: 220,
  defaultWidth: 300,
  max: 420,
};

export const RIGHT_SIDEBAR_BOUNDS: PanelBounds = {
  min: 300,
  defaultWidth: 400,
  max: 600,
};

export const CENTER_CHAT_MIN_WIDTH = 400;
export const MOBILE_BREAKPOINT_PX = 900;
export const PANEL_WIDTHS_STORAGE_KEY = 'agentic_rag.panel_widths.v1';
export const KEYBOARD_RESIZE_STEP = 16;
export const KEYBOARD_RESIZE_LARGE_STEP = 48;

export const DEFAULT_PANEL_WIDTHS: PanelWidths = {
  left: LEFT_SIDEBAR_BOUNDS.defaultWidth,
  right: RIGHT_SIDEBAR_BOUNDS.defaultWidth,
};

export function clampWidth(value: number, min: number, max: number): number {
  const safeMax = Math.max(min, max);
  if (!Number.isFinite(value)) return min;
  return Math.min(safeMax, Math.max(min, Math.round(value)));
}

export function getBoundsForSide(side: PanelSide): PanelBounds {
  return side === 'left' ? LEFT_SIDEBAR_BOUNDS : RIGHT_SIDEBAR_BOUNDS;
}

export function computeMaxAllowedWidth(params: {
  bounds: PanelBounds;
  otherPanelWidth: number;
  containerWidth: number;
  centerMinWidth?: number;
}): number {
  const {
    bounds,
    otherPanelWidth,
    containerWidth,
    centerMinWidth = CENTER_CHAT_MIN_WIDTH,
  } = params;

  if (!Number.isFinite(containerWidth) || containerWidth <= MOBILE_BREAKPOINT_PX) {
    return bounds.max;
  }

  const available = containerWidth - otherPanelWidth - centerMinWidth;
  return Math.max(bounds.min, Math.min(bounds.max, Math.floor(available)));
}

export function computeDraggedPanelWidth(params: {
  side: PanelSide;
  startWidth: number;
  startClientX: number;
  currentClientX: number;
  bounds?: PanelBounds;
  otherPanelWidth: number;
  containerWidth: number;
  centerMinWidth?: number;
}): number {
  const {
    side,
    startWidth,
    startClientX,
    currentClientX,
    otherPanelWidth,
    containerWidth,
    centerMinWidth = CENTER_CHAT_MIN_WIDTH,
  } = params;
  const bounds = params.bounds ?? getBoundsForSide(side);
  const deltaX = currentClientX - startClientX;
  const rawWidth = side === 'left' ? startWidth + deltaX : startWidth - deltaX;
  const maxAllowed = computeMaxAllowedWidth({
    bounds,
    otherPanelWidth,
    containerWidth,
    centerMinWidth,
  });
  return clampWidth(rawWidth, bounds.min, maxAllowed);
}

export type EffectivePanelWidths = {
  left: number;
  right: number;
  leftMax: number;
  rightMax: number;
};

export function resolveEffectivePanelWidths(params: {
  preferred: PanelWidths;
  leftOpen: boolean;
  rightOpen: boolean;
  containerWidth: number;
  centerMinWidth?: number;
}): EffectivePanelWidths {
  const {
    preferred,
    leftOpen,
    rightOpen,
    containerWidth,
    centerMinWidth = CENTER_CHAT_MIN_WIDTH,
  } = params;

  let left = clampWidth(preferred.left, LEFT_SIDEBAR_BOUNDS.min, LEFT_SIDEBAR_BOUNDS.max);
  let right = clampWidth(preferred.right, RIGHT_SIDEBAR_BOUNDS.min, RIGHT_SIDEBAR_BOUNDS.max);

  if (!Number.isFinite(containerWidth) || containerWidth <= MOBILE_BREAKPOINT_PX) {
    return {
      left,
      right,
      leftMax: LEFT_SIDEBAR_BOUNDS.max,
      rightMax: RIGHT_SIDEBAR_BOUNDS.max,
    };
  }

  const budget = Math.max(0, Math.floor(containerWidth - centerMinWidth));

  if (leftOpen && !rightOpen) {
    left = clampWidth(
      left,
      LEFT_SIDEBAR_BOUNDS.min,
      Math.min(LEFT_SIDEBAR_BOUNDS.max, Math.max(LEFT_SIDEBAR_BOUNDS.min, budget)),
    );
  } else if (!leftOpen && rightOpen) {
    right = clampWidth(
      right,
      RIGHT_SIDEBAR_BOUNDS.min,
      Math.min(RIGHT_SIDEBAR_BOUNDS.max, Math.max(RIGHT_SIDEBAR_BOUNDS.min, budget)),
    );
  } else if (leftOpen && rightOpen && left + right > budget) {
    const excess = left + right - budget;
    const leftSlack = left - LEFT_SIDEBAR_BOUNDS.min;
    const rightSlack = right - RIGHT_SIDEBAR_BOUNDS.min;
    const totalSlack = leftSlack + rightSlack;

    if (excess >= totalSlack || totalSlack <= 0) {
      left = LEFT_SIDEBAR_BOUNDS.min;
      right = RIGHT_SIDEBAR_BOUNDS.min;
    } else {
      const leftTrim = Math.round((excess * leftSlack) / totalSlack);
      const rightTrim = excess - leftTrim;
      left = clampWidth(left - leftTrim, LEFT_SIDEBAR_BOUNDS.min, LEFT_SIDEBAR_BOUNDS.max);
      right = clampWidth(right - rightTrim, RIGHT_SIDEBAR_BOUNDS.min, RIGHT_SIDEBAR_BOUNDS.max);
    }
  }

  const leftMax = computeMaxAllowedWidth({
    bounds: LEFT_SIDEBAR_BOUNDS,
    otherPanelWidth: rightOpen ? right : 0,
    containerWidth,
    centerMinWidth,
  });

  const rightMax = computeMaxAllowedWidth({
    bounds: RIGHT_SIDEBAR_BOUNDS,
    otherPanelWidth: leftOpen ? left : 0,
    containerWidth,
    centerMinWidth,
  });

  return { left, right, leftMax, rightMax };
}

export function loadPanelWidths(): PanelWidths {
  try {
    const raw = localStorage.getItem(PANEL_WIDTHS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PANEL_WIDTHS };
    const parsed = JSON.parse(raw) as Partial<Record<keyof PanelWidths, unknown>>;
    const left =
      typeof parsed.left === 'number' && Number.isFinite(parsed.left)
        ? clampWidth(parsed.left, LEFT_SIDEBAR_BOUNDS.min, LEFT_SIDEBAR_BOUNDS.max)
        : LEFT_SIDEBAR_BOUNDS.defaultWidth;
    const right =
      typeof parsed.right === 'number' && Number.isFinite(parsed.right)
        ? clampWidth(parsed.right, RIGHT_SIDEBAR_BOUNDS.min, RIGHT_SIDEBAR_BOUNDS.max)
        : RIGHT_SIDEBAR_BOUNDS.defaultWidth;
    return { left, right };
  } catch {
    return { ...DEFAULT_PANEL_WIDTHS };
  }
}

export function savePanelWidths(widths: PanelWidths): void {
  try {
    const normalized: PanelWidths = {
      left: clampWidth(widths.left, LEFT_SIDEBAR_BOUNDS.min, LEFT_SIDEBAR_BOUNDS.max),
      right: clampWidth(widths.right, RIGHT_SIDEBAR_BOUNDS.min, RIGHT_SIDEBAR_BOUNDS.max),
    };
    localStorage.setItem(PANEL_WIDTHS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    /* ignore quota / private-mode errors */
  }
}
