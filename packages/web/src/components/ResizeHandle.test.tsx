import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useResizableWidth, type WidthLimits } from '../chat/useResizableWidth.ts';
import { ResizeHandle } from './ResizeHandle.tsx';

const limits: WidthLimits = { storageKey: 'test.width', initial: 300, min: 200, max: 500 };

function Panel({ edge }: { edge: 'left' | 'right' }) {
  const [width, setWidth] = useResizableWidth(limits);
  return (
    <ResizeHandle label="Resize" size={width} limits={limits} edge={edge} onChange={setWidth} />
  );
}

describe('ResizeHandle', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('changes the width with the arrow keys, within the limits, and remembers it', async () => {
    render(<Panel edge="right" />);
    const handle = screen.getByRole('separator', { name: 'Resize' });
    expect(handle).toHaveAttribute('aria-valuenow', '300');
    handle.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(handle).toHaveAttribute('aria-valuenow', '316');
    expect(localStorage.getItem('test.width')).toBe('316');
    for (let i = 0; i < 20; i++) await userEvent.keyboard('{ArrowLeft}');
    expect(handle).toHaveAttribute('aria-valuenow', '200');
  });

  it('widens a panel on the right when its left edge is dragged left', () => {
    Element.prototype.setPointerCapture = vi.fn();
    render(<Panel edge="left" />);
    const handle = screen.getByRole('separator', { name: 'Resize' });
    fireEvent.pointerDown(handle, { button: 0, clientX: 1000, pointerId: 1 });
    expect(document.body.dataset.resizing).toBe('true');
    fireEvent.pointerMove(handle, { clientX: 900, pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '400');
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(document.body.dataset.resizing).toBeUndefined();
    fireEvent.pointerMove(handle, { clientX: 700, pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '400');
  });

  it('gives back the default width on a double click', () => {
    localStorage.setItem('test.width', '450');
    render(<Panel edge="right" />);
    const handle = screen.getByRole('separator', { name: 'Resize' });
    expect(handle).toHaveAttribute('aria-valuenow', '450');
    fireEvent.doubleClick(handle);
    expect(handle).toHaveAttribute('aria-valuenow', '300');
  });

  it('makes an element taller when its top edge is dragged up, with live bounds', () => {
    Element.prototype.setPointerCapture = vi.fn();
    const onChange = vi.fn();
    render(
      <ResizeHandle
        label="Resize"
        size={0}
        limits={{ storageKey: 'test.height', initial: 0, min: 0, max: 10_000 }}
        edge="top"
        bounds={() => ({ min: 30, max: 400 })}
        measure={() => 100}
        onChange={onChange}
      />,
    );
    const handle = screen.getByRole('separator', { name: 'Resize' });
    expect(handle).toHaveAttribute('aria-orientation', 'horizontal');
    fireEvent.pointerDown(handle, { button: 0, clientY: 500, pointerId: 1 });
    expect(document.body.dataset.resizing).toBe('row');
    expect(handle).toHaveAttribute('data-dragging', 'true');
    fireEvent.pointerMove(handle, { clientY: 450, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(150);
    fireEvent.pointerMove(handle, { clientY: 0, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(400);
    fireEvent.pointerMove(handle, { clientY: 900, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(30);
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(handle).not.toHaveAttribute('data-dragging');
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith(116);
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenLastCalledWith(84);
  });

  it('calls onReset on a double click when given', () => {
    const onReset = vi.fn();
    const onChange = vi.fn();
    render(
      <ResizeHandle
        label="Resize"
        size={200}
        limits={limits}
        edge="top"
        onChange={onChange}
        onReset={onReset}
      />,
    );
    fireEvent.doubleClick(screen.getByRole('separator', { name: 'Resize' }));
    expect(onReset).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
  });
});
