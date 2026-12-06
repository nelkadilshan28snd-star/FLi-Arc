import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getEmployeeInitials, getPresenceLabel, PRESENCE_COLORS } from './staffDirectoryModel.js';
import { useBubbleLayout } from './useBubbleLayout.js';

const BRAIN_COLORS = {
  Red: '#b94f58',
  Green: '#4f8d68',
  Purple: '#7963a9',
  Blue: '#4b83b6'
};

function hitTest(nodes, point, view) {
  const worldX = (point.x - view.x) / view.scale;
  const worldY = (point.y - view.y) / view.scale;
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index];
    if (Math.hypot(node.x - worldX, node.y - worldY) <= node.radius + 8) return node;
  }
  return undefined;
}

function drawBubble(context, node, employee, selected, focused, imageCache, now) {
  const { x, y, radius } = node;
  const isMatch = employee.isMatch !== false;
  const alpha = isMatch ? 1 : 0.22;
  const photoUrl = employee.photoUrl;

  context.save();
  context.globalAlpha = alpha;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = BRAIN_COLORS[employee.brainColor] || '#54718c';
  context.fill();

  if (photoUrl) {
    let image = imageCache.get(photoUrl);
    if (!image) {
      image = new Image();
      imageCache.set(photoUrl, image);
      image.src = photoUrl;
    }
    if (image.complete && image.naturalWidth > 0) {
      context.save();
      context.beginPath();
      context.arc(x, y, radius - 2, 0, Math.PI * 2);
      context.clip();
      context.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
      context.restore();
    } else {
      context.fillStyle = '#ffffff';
      context.font = `800 ${Math.max(12, radius * 0.58)}px system-ui, sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(getEmployeeInitials(employee.name), x, y);
    }
  } else {
    context.fillStyle = '#ffffff';
    context.font = `800 ${Math.max(12, radius * 0.58)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(getEmployeeInitials(employee.name), x, y);
  }

  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.lineWidth = selected || focused ? 4 : 3;
  context.strokeStyle = selected || focused
    ? '#fbbf24'
    : (BRAIN_COLORS[employee.brainColor] || '#54718c');
  context.stroke();

  const statusX = x + radius * 0.68;
  const statusY = y + radius * 0.68;
  context.beginPath();
  context.arc(statusX, statusY, 8, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  context.beginPath();
  context.arc(statusX, statusY, 6, 0, Math.PI * 2);
  context.fillStyle = PRESENCE_COLORS[employee.presence] || PRESENCE_COLORS.offline;
  context.fill();
  context.beginPath();
  context.moveTo(statusX - 2.5, statusY);
  context.lineTo(statusX - 0.5, statusY + 2);
  context.lineTo(statusX + 3, statusY - 2.5);
  context.lineWidth = 1.5;
  context.strokeStyle = '#ffffff';
  context.stroke();

  if (employee.unreadCount > 0) {
    const pulse = now === 0 ? 7 : 7 + (Math.sin(now / 220) + 1) * 2;
    context.beginPath();
    context.arc(x + radius * 0.72, y - radius * 0.72, pulse, 0, Math.PI * 2);
    context.fillStyle = '#e11d48';
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = '#ffffff';
    context.stroke();
    context.fillStyle = '#ffffff';
    context.font = '800 9px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(employee.unreadCount > 9 ? '9+' : String(employee.unreadCount), x + radius * 0.72, y - radius * 0.72);
  }

  context.fillStyle = isMatch ? '#1e293b' : '#64748b';
  context.font = '700 11px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'top';
  context.fillText(employee.name.split(' ')[0], x, y + radius + 7, 96);
  context.restore();
}

export default function BubbleCanvas({
  employees,
  groupBy,
  selectedIds,
  darkMode,
  compact = false,
  onSelect,
  onToggleSelection,
  onOpenChat
}) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const imageCacheRef = useRef(new Map());
  const viewRef = useRef({ x: 0, y: 0, scale: 1 });
  const dragRef = useRef(null);
  const focusedIdRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState(null);
  const [keyboardEmployee, setKeyboardEmployee] = useState(null);
  const nodesRef = useBubbleLayout(employees, groupBy, size.width, size.height, compact);
  const employeeMap = useMemo(
    () => new Map(employees.map(employee => [employee.id, employee])),
    [employees]
  );

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return undefined;
    const observer = new ResizeObserver(entries => {
      const bounds = entries[0]?.contentRect;
      if (bounds) setSize({ width: bounds.width, height: bounds.height });
    });
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const handleWheel = event => {
      event.preventDefault();
      const bounds = canvas.getBoundingClientRect();
      const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const view = viewRef.current;
      const nextScale = Math.max(0.55, Math.min(2.4, view.scale * (event.deltaY < 0 ? 1.1 : 0.9)));
      const worldX = (point.x - view.x) / view.scale;
      const worldY = (point.y - view.y) / view.scale;
      view.scale = nextScale;
      view.x = point.x - worldX * nextScale;
      view.y = point.y - worldY * nextScale;
    };
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !size.width || !size.height) return undefined;

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * pixelRatio);
    canvas.height = Math.round(size.height * pixelRatio);
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const selected = new Set(selectedIds);
    let frameId;
    const draw = now => {
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, size.width, size.height);
      context.save();
      const view = viewRef.current;
      context.translate(view.x, view.y);
      context.scale(view.scale, view.scale);
      nodesRef.current.forEach(node => {
        const employee = employeeMap.get(node.id);
        if (employee) {
          drawBubble(
            context,
            node,
            employee,
            selected.has(node.id),
            focusedIdRef.current === node.id,
            imageCacheRef.current,
            prefersReducedMotion ? 0 : now
          );
        }
      });
      context.restore();
      frameId = window.requestAnimationFrame(draw);
    };
    frameId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frameId);
  }, [employeeMap, selectedIds, size.height, size.width, nodesRef]);

  const pointFromEvent = event => {
    const bounds = canvasRef.current.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };

  const onPointerDown = event => {
    const point = pointFromEvent(event);
    const hit = hitTest(nodesRef.current, point, viewRef.current);
    canvasRef.current.setPointerCapture(event.pointerId);
    dragRef.current = hit
      ? {
          id: hit.id,
          vx: hit.vx,
          vy: hit.vy,
          startX: point.x,
          startY: point.y,
          lastX: point.x,
          lastY: point.y,
          moved: false
        }
      : { pan: true, startX: point.x, startY: point.y, lastX: point.x, lastY: point.y, moved: false };
    if (hit) hit.pinned = true;
  };

  const onPointerMove = event => {
    const point = pointFromEvent(event);
    const drag = dragRef.current;
    if (drag?.id) {
      if (Math.hypot(point.x - drag.startX, point.y - drag.startY) > 4) drag.moved = true;
      const node = nodesRef.current.find(item => item.id === drag.id);
      if (node) {
        node.x = (point.x - viewRef.current.x) / viewRef.current.scale;
        node.y = (point.y - viewRef.current.y) / viewRef.current.scale;
        node.vx = 0;
        node.vy = 0;
      }
      drag.lastX = point.x;
      drag.lastY = point.y;
      return;
    }
    if (drag?.pan) {
      if (Math.hypot(point.x - drag.startX, point.y - drag.startY) > 3) drag.moved = true;
      viewRef.current.x += point.x - drag.lastX;
      viewRef.current.y += point.y - drag.lastY;
      drag.lastX = point.x;
      drag.lastY = point.y;
      return;
    }

    const hit = hitTest(nodesRef.current, point, viewRef.current);
    const employee = hit && employeeMap.get(hit.id);
    canvasRef.current.style.cursor = hit ? 'pointer' : 'grab';
    setHover(employee ? { employee, x: point.x, y: point.y } : null);
  };

  const onPointerUp = event => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.id) {
      const node = nodesRef.current.find(item => item.id === drag.id);
      if (node) {
        node.pinned = false;
        if (compact) {
          node.vx = drag.vx;
          node.vy = drag.vy;
        }
      }
      if (!drag.moved) {
        const employee = employeeMap.get(drag.id);
        if (event.ctrlKey || event.metaKey || event.shiftKey) onToggleSelection(drag.id);
        else onSelect(employee, { ...pointFromEvent(event), width: size.width, height: size.height });
      }
    }
    dragRef.current = null;
  };

  const onDoubleClick = event => {
    const hit = hitTest(nodesRef.current, pointFromEvent(event), viewRef.current);
    if (hit) onOpenChat(hit.id);
  };

  const zoomBy = factor => {
    const view = viewRef.current;
    view.scale = Math.max(0.55, Math.min(2.4, view.scale * factor));
  };

  const handleKeyDown = event => {
    if (!employees.length) return;
    const currentIndex = employees.findIndex(employee => employee.id === focusedIdRef.current);
    if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = (currentIndex + direction + employees.length) % employees.length;
      const employee = employees[nextIndex];
      focusedIdRef.current = employee.id;
      setKeyboardEmployee(employee);
      onSelect(employee, null, true);
    } else if (event.key === 'Enter' && focusedIdRef.current) {
      event.preventDefault();
      onOpenChat(focusedIdRef.current);
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`staff-bubble-canvas relative ${compact ? 'h-full min-h-0' : 'h-[34rem]'} overflow-hidden rounded-3xl border ${
        darkMode ? 'border-slate-700 bg-[#0B1528]' : 'border-slate-200 bg-[#F8FAFC]'
      }`}
    >
      <canvas
        ref={canvasRef}
        aria-label={keyboardEmployee
          ? `Staff bubbles. Focused on ${keyboardEmployee.name}. Use arrow keys to move and Enter to start a direct chat.`
          : 'Interactive staff bubbles. Use arrow keys to select a colleague and Enter to start a direct chat.'}
        aria-describedby="staff-bubble-keyboard-help"
        role="group"
        tabIndex={0}
        className="h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (!dragRef.current) setHover(null);
        }}
        onDoubleClick={onDoubleClick}
        onKeyDown={handleKeyDown}
      />
      <span id="staff-bubble-keyboard-help" className="sr-only">
        Arrow keys select bubbles. Press Enter to chat. Click to open a profile. Hold Control or Shift while clicking to select multiple colleagues.
      </span>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 max-w-64 rounded-xl border border-slate-200 bg-white/95 p-2.5 text-[11px] text-slate-800 shadow-lg dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
          style={{
            left: Math.max(8, Math.min(hover.x + 14, size.width - 250)),
            top: Math.max(8, Math.min(hover.y + 12, size.height - 105))
          }}
        >
          <p className="font-black">{hover.employee.name}</p>
          <p>{hover.employee.roleTitle} • {hover.employee.department}</p>
          <p>{getPresenceLabel(hover.employee.presence)} • {hover.employee.lastSeenLabel}</p>
        </div>
      )}
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1">
        <button type="button" onClick={() => zoomBy(1.15)} aria-label="Zoom in" className="h-9 w-9 rounded-xl border border-slate-300 bg-white font-black text-[#0D2B5B] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-white">+</button>
        <button type="button" onClick={() => zoomBy(0.87)} aria-label="Zoom out" className="h-9 w-9 rounded-xl border border-slate-300 bg-white font-black text-[#0D2B5B] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-white">−</button>
        <button type="button" onClick={() => { viewRef.current = { x: 0, y: 0, scale: 1 }; }} className="h-9 rounded-xl border border-slate-300 bg-white px-2 text-[10px] font-bold text-[#0D2B5B] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-white">Reset</button>
      </div>
    </div>
  );
}
