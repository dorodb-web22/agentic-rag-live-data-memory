import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  CENTER_CHAT_MIN_WIDTH,
  KEYBOARD_RESIZE_LARGE_STEP,
  KEYBOARD_RESIZE_STEP,
  MOBILE_BREAKPOINT_PX,
  clampWidth,
  computeDraggedPanelWidth,
  getBoundsForSide,
  loadPanelWidths,
  resolveEffectivePanelWidths,
  savePanelWidths,
  type PanelSide,
  type PanelWidths,
} from './panelSizing';

type DragSession = {
  side: PanelSide;
  startClientX: number;
  startWidth: number;
  otherPanelWidth: number;
};

function measureContainerWidth(el: HTMLElement | null): number {
  if (el && el.clientWidth > 0) {
    return el.clientWidth;
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0) {
    return window.innerWidth;
  }
  return 1280;
}

export type UseResizablePanelsOptions = {
  containerRef: RefObject<HTMLElement | null>;
  leftOpen: boolean;
  rightOpen: boolean;
  enabled?: boolean;
};

export type ResizeHandleInteractionProps = {
  side: PanelSide;
  valueNow: number;
  valueMin: number;
  valueMax: number;
  isDragging: boolean;
  onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onTouchStart: (event: ReactTouchEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
};

export function useResizablePanels({
  containerRef,
  leftOpen,
  rightOpen,
  enabled = true,
}: UseResizablePanelsOptions) {
  const [preferredWidths, setPreferredWidths] = useState<PanelWidths>(() => loadPanelWidths());
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    measureContainerWidth(null),
  );
  const [activeSide, setActiveSide] = useState<PanelSide | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    savePanelWidths(preferredWidths);
  }, [preferredWidths]);

  useEffect(() => {
    const syncWidth = () => {
      setContainerWidth(measureContainerWidth(containerRef.current));
    };

    syncWidth();
    window.addEventListener('resize', syncWidth);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(() => syncWidth());
      observer.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener('resize', syncWidth);
      observer?.disconnect();
    };
  }, [containerRef, enabled]);

  const effective = useMemo(
    () =>
      resolveEffectivePanelWidths({
        preferred: preferredWidths,
        leftOpen,
        rightOpen,
        containerWidth,
        centerMinWidth: CENTER_CHAT_MIN_WIDTH,
      }),
    [preferredWidths, leftOpen, rightOpen, containerWidth],
  );

  const effectiveRef = useRef(effective);
  effectiveRef.current = effective;

  const openStateRef = useRef({ leftOpen, rightOpen });
  openStateRef.current = { leftOpen, rightOpen };

  const stopDragging = useCallback(() => {
    if (cleanupListenersRef.current) {
      cleanupListenersRef.current();
      cleanupListenersRef.current = null;
    }
    dragSessionRef.current = null;
    setActiveSide(null);
    if (typeof document !== 'undefined') {
      document.body.classList.remove('is-resizing-panels');
    }
  }, []);

  useEffect(() => stopDragging, [stopDragging]);

  const beginDrag = useCallback(
    (side: PanelSide, startClientX: number) => {
      stopDragging();

      const liveContainerWidth = measureContainerWidth(containerRef.current);
      setContainerWidth(liveContainerWidth);

      const curEffective = effectiveRef.current;
      const { leftOpen: isLeftOpen, rightOpen: isRightOpen } = openStateRef.current;
      const startWidth = side === 'left' ? curEffective.left : curEffective.right;
      const otherPanelWidth =
        side === 'left'
          ? isRightOpen
            ? curEffective.right
            : 0
          : isLeftOpen
            ? curEffective.left
            : 0;

      // Sync compressed opposite panel if viewport had constrained both panels
      setPreferredWidths((prev) => {
        const syncedLeft = isLeftOpen ? curEffective.left : prev.left;
        const syncedRight = isRightOpen ? curEffective.right : prev.right;
        if (syncedLeft === prev.left && syncedRight === prev.right) return prev;
        return { left: syncedLeft, right: syncedRight };
      });

      dragSessionRef.current = {
        side,
        startClientX,
        startWidth,
        otherPanelWidth,
      };
      setActiveSide(side);

      if (typeof document !== 'undefined') {
        document.body.classList.add('is-resizing-panels');
      }

      const updateToClientX = (clientX: number) => {
        const session = dragSessionRef.current;
        if (!session) return;
        const widthNow = measureContainerWidth(containerRef.current);
        const nextWidth = computeDraggedPanelWidth({
          side: session.side,
          startWidth: session.startWidth,
          startClientX: session.startClientX,
          currentClientX: clientX,
          otherPanelWidth: session.otherPanelWidth,
          containerWidth: widthNow,
        });
        setPreferredWidths((prev) =>
          prev[session.side] === nextWidth ? prev : { ...prev, [session.side]: nextWidth },
        );
      };

      const onMouseMove = (event: MouseEvent) => {
        updateToClientX(event.clientX);
      };

      const onTouchMove = (event: TouchEvent) => {
        if (event.touches.length > 0) {
          updateToClientX(event.touches[0].clientX);
        }
      };

      const onEnd = () => {
        stopDragging();
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onTouchMove, { passive: true });
      window.addEventListener('touchend', onEnd);
      window.addEventListener('touchcancel', onEnd);
      window.addEventListener('blur', onEnd);

      cleanupListenersRef.current = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onEnd);
        window.removeEventListener('blur', onEnd);
      };
    },
    [containerRef, stopDragging],
  );

  const resetSideToDefault = useCallback((side: PanelSide) => {
    const bounds = getBoundsForSide(side);
    const curEffective = effectiveRef.current;
    const maxAllowed = side === 'left' ? curEffective.leftMax : curEffective.rightMax;
    const target = clampWidth(bounds.defaultWidth, bounds.min, maxAllowed);
    setPreferredWidths((prev) => ({ ...prev, [side]: target }));
  }, []);

  const getHandleProps = useCallback(
    (side: PanelSide): ResizeHandleInteractionProps => {
      const bounds = getBoundsForSide(side);
      const valueNow = side === 'left' ? effective.left : effective.right;
      const valueMax = side === 'left' ? effective.leftMax : effective.rightMax;

      return {
        side,
        valueNow,
        valueMin: bounds.min,
        valueMax,
        isDragging: activeSide === side,
        onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          event.preventDefault();
          beginDrag(side, event.clientX);
        },
        onTouchStart: (event: ReactTouchEvent<HTMLDivElement>) => {
          if (event.touches.length !== 1) return;
          beginDrag(side, event.touches[0].clientX);
        },
        onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
          const step = event.shiftKey ? KEYBOARD_RESIZE_LARGE_STEP : KEYBOARD_RESIZE_STEP;
          let next: number | null = null;

          if (event.key === 'ArrowRight') {
            next = side === 'left' ? valueNow + step : valueNow - step;
          } else if (event.key === 'ArrowLeft') {
            next = side === 'left' ? valueNow - step : valueNow + step;
          } else if (event.key === 'Home') {
            next = bounds.min;
          } else if (event.key === 'End') {
            next = valueMax;
          } else if (event.key === 'Enter') {
            event.preventDefault();
            resetSideToDefault(side);
            return;
          }

          if (next !== null) {
            event.preventDefault();
            const clamped = clampWidth(next, bounds.min, valueMax);
            const curEffective = effectiveRef.current;
            const { leftOpen: isLeftOpen, rightOpen: isRightOpen } = openStateRef.current;
            setPreferredWidths((prev) => ({
              left: side === 'left' ? clamped : isLeftOpen ? curEffective.left : prev.left,
              right: side === 'right' ? clamped : isRightOpen ? curEffective.right : prev.right,
            }));
          }
        },
        onDoubleClick: () => {
          resetSideToDefault(side);
        },
      };
    },
    [activeSide, beginDrag, effective.left, effective.leftMax, effective.right, effective.rightMax, resetSideToDefault],
  );

  return {
    leftWidth: effective.left,
    rightWidth: effective.right,
    isCompactViewport: containerWidth <= MOBILE_BREAKPOINT_PX,
    isResizing: activeSide !== null,
    activeSide,
    getHandleProps,
  };
}
