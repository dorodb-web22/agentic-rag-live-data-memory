import type { ResizeHandleInteractionProps } from './useResizablePanels';

type Props = ResizeHandleInteractionProps & {
  label: string;
  controlsId: string;
  testId: string;
};

export default function ResizeHandle({
  side,
  label,
  controlsId,
  testId,
  valueNow,
  valueMin,
  valueMax,
  isDragging,
  onMouseDown,
  onTouchStart,
  onKeyDown,
  onDoubleClick,
}: Props) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-controls={controlsId}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      aria-valuenow={valueNow}
      tabIndex={0}
      data-testid={testId}
      className={`panel-resizer panel-resizer--${side}${
        isDragging ? ' panel-resizer--dragging' : ''
      }`}
      onMouseDown={onMouseDown}
      onTouchStart={onTouchStart}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
    >
      <span className="panel-resizer-grip" aria-hidden="true" />
    </div>
  );
}
