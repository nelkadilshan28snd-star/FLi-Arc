import { useEffect, useRef } from 'react';
import { getStaffGroupKey } from './staffDirectoryModel.js';

function hashId(value) {
  return Array.from(value).reduce((hash, character) => (
    ((hash << 5) - hash + character.charCodeAt(0)) | 0
  ), 0);
}

function getGroupCenters(employees, groupBy, width, height) {
  const keys = [...new Set(employees.map(employee => getStaffGroupKey(employee, groupBy)))];
  if (keys.length <= 1) return new Map([[keys[0], { x: width / 2, y: height / 2 }]]);

  const columns = Math.ceil(Math.sqrt(keys.length * (width / Math.max(height, 1))));
  const rows = Math.ceil(keys.length / columns);
  return new Map(keys.map((key, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return [key, {
      x: (column + 0.5) * width / columns,
      y: (row + 0.5) * height / rows
    }];
  }));
}

export function useBubbleLayout(employees, groupBy, width, height, compact = false) {
  const nodesRef = useRef([]);
  const employeesRef = useRef(employees);
  const layoutSignature = employees
    .map(employee => `${employee.id}:${getStaffGroupKey(employee, groupBy)}:${employee.radius}`)
    .join('|');

  useEffect(() => {
    employeesRef.current = employees;
  }, [employees]);

  useEffect(() => {
    const layoutEmployees = employeesRef.current;
    if (!width || !height || !layoutEmployees.length) return undefined;

    const existing = new Map(nodesRef.current.map(node => [node.id, node]));
    const nodes = layoutEmployees.map((employee, index) => {
      const current = existing.get(employee.id);
      if (current) {
        return { ...current, groupKey: getStaffGroupKey(employee, groupBy), radius: employee.radius };
      }

      const angle = hashId(employee.id) * Math.PI / 180;
      const distance = Math.min(width, height) * (0.08 + (index % 5) * 0.035);
      return {
        id: employee.id,
        groupKey: getStaffGroupKey(employee, groupBy),
        radius: employee.radius,
        x: width / 2 + Math.cos(angle) * distance,
        y: height / 2 + Math.sin(angle) * distance,
        vx: 0,
        vy: 0,
        pinned: false
      };
    });
    nodesRef.current = nodes;

    const maxRadius = Math.max(...nodes.map(node => node.radius));
    const cellSize = maxRadius * 2 + 12;
    if (compact) {
      const columns = Math.max(1, Math.min(8, Math.floor((width - 16) / cellSize)));
      const rowCount = Math.ceil(nodes.length / columns);
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      nodes.forEach((node, index) => {
        const row = Math.floor(index / columns);
        const column = index % columns;
        const columnsInRow = Math.min(columns, nodes.length - row * columns);
        const rowWidth = columnsInRow * cellSize;
        const layoutHeight = rowCount * cellSize;
        node.x = (width - rowWidth) / 2 + column * cellSize + cellSize / 2;
        node.y = Math.min(
          height - node.radius - 24,
          Math.max(node.radius + 6, (height - layoutHeight) / 2 + row * cellSize + cellSize / 2)
        );
        const seed = Math.abs(hashId(node.id));
        const angle = (seed % 360) * Math.PI / 180;
        const speed = 0.35 + (seed % 5) * 0.07;
        node.vx = prefersReducedMotion ? 0 : Math.cos(angle) * speed;
        node.vy = prefersReducedMotion ? 0 : Math.sin(angle) * speed;
        node.pinned = false;
      });
      if (prefersReducedMotion) return undefined;

      const bounceAtEdges = node => {
        const minX = node.radius + 6;
        const maxX = width - node.radius - 6;
        const minY = node.radius + 6;
        const maxY = height - node.radius - 24;
        if (node.x < minX) {
          node.x = minX;
          node.vx = Math.abs(node.vx);
        } else if (node.x > maxX) {
          node.x = maxX;
          node.vx = -Math.abs(node.vx);
        }
        if (node.y < minY) {
          node.y = minY;
          node.vy = Math.abs(node.vy);
        } else if (node.y > maxY) {
          node.y = maxY;
          node.vy = -Math.abs(node.vy);
        }
      };

      let frameId;
      const tick = () => {
        nodes.forEach(node => {
          if (node.pinned) return;
          node.x += node.vx;
          node.y += node.vy;
          bounceAtEdges(node);
        });

        const buckets = new Map();
        nodes.forEach(node => {
          const key = `${Math.floor(node.x / cellSize)}:${Math.floor(node.y / cellSize)}`;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(node);
        });

        nodes.forEach(node => {
          const cellX = Math.floor(node.x / cellSize);
          const cellY = Math.floor(node.y / cellSize);
          for (let x = cellX - 1; x <= cellX + 1; x += 1) {
            for (let y = cellY - 1; y <= cellY + 1; y += 1) {
              const neighbors = buckets.get(`${x}:${y}`) || [];
              neighbors.forEach(other => {
                if (node.id >= other.id) return;
                let dx = other.x - node.x;
                let dy = other.y - node.y;
                let distance = Math.hypot(dx, dy);
                const minDistance = node.radius + other.radius + 12;
                if (distance >= minDistance) return;
                if (distance < 0.01) {
                  const angle = (Math.abs(hashId(`${node.id}:${other.id}`)) % 360) * Math.PI / 180;
                  dx = Math.cos(angle);
                  dy = Math.sin(angle);
                  distance = 0;
                }

                const normalX = dx / (distance || 1);
                const normalY = dy / (distance || 1);
                const overlap = minDistance - distance;
                const movableNodes = Number(!node.pinned) + Number(!other.pinned);
                if (movableNodes === 0) return;
                const correction = overlap / movableNodes;
                if (!node.pinned) {
                  node.x -= normalX * correction;
                  node.y -= normalY * correction;
                }
                if (!other.pinned) {
                  other.x += normalX * correction;
                  other.y += normalY * correction;
                }

                const closingSpeed =
                  (node.vx - other.vx) * normalX +
                  (node.vy - other.vy) * normalY;
                if (closingSpeed > 0) {
                  if (node.pinned) {
                    other.vx += normalX * closingSpeed * 2;
                    other.vy += normalY * closingSpeed * 2;
                  } else if (other.pinned) {
                    node.vx -= normalX * closingSpeed * 2;
                    node.vy -= normalY * closingSpeed * 2;
                  } else {
                    node.vx -= normalX * closingSpeed;
                    node.vy -= normalY * closingSpeed;
                    other.vx += normalX * closingSpeed;
                    other.vy += normalY * closingSpeed;
                  }
                }
              });
            }
          }
        });
        nodes.forEach(bounceAtEdges);
        frameId = window.requestAnimationFrame(tick);
      };

      frameId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(frameId);
    }

    const centers = getGroupCenters(layoutEmployees, groupBy, width, height);
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      const groups = new Map();
      nodes.forEach(node => {
        if (!groups.has(node.groupKey)) groups.set(node.groupKey, []);
        groups.get(node.groupKey).push(node);
      });
      groups.forEach((groupNodes, groupKey) => {
        const center = centers.get(groupKey) || { x: width / 2, y: height / 2 };
        const columns = Math.max(1, Math.floor(width / cellSize));
        const rows = Math.ceil(groupNodes.length / columns);
        groupNodes.forEach((node, index) => {
          const column = index % columns;
          const row = Math.floor(index / columns);
          node.x = Math.max(node.radius + 8, Math.min(
            width - node.radius - 8,
            center.x + (column - (Math.min(columns, groupNodes.length) - 1) / 2) * cellSize
          ));
          node.y = Math.max(node.radius + 8, Math.min(
            height - node.radius - 8,
            center.y + (row - (rows - 1) / 2) * cellSize
          ));
          node.vx = 0;
          node.vy = 0;
        });
      });
      return undefined;
    }

    let frameId;

    const tick = () => {
      const buckets = new Map();
      nodes.forEach(node => {
        const key = `${Math.floor(node.x / cellSize)}:${Math.floor(node.y / cellSize)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(node);
      });

      nodes.forEach(node => {
        if (node.pinned) return;
        const target = centers.get(node.groupKey) || { x: width / 2, y: height / 2 };
        node.vx += (target.x - node.x) * 0.006;
        node.vy += (target.y - node.y) * 0.006;

        const cellX = Math.floor(node.x / cellSize);
        const cellY = Math.floor(node.y / cellSize);
        for (let x = cellX - 1; x <= cellX + 1; x += 1) {
          for (let y = cellY - 1; y <= cellY + 1; y += 1) {
            const neighbors = buckets.get(`${x}:${y}`) || [];
            neighbors.forEach(other => {
              if (other.id === node.id) return;
              let dx = node.x - other.x;
              let dy = node.y - other.y;
              let distance = Math.hypot(dx, dy);
              const minDistance = node.radius + other.radius + 8;
              if (distance >= minDistance) return;
              if (distance < 0.01) {
                dx = node.id < other.id ? -1 : 1;
                dy = 0.5;
                distance = Math.hypot(dx, dy);
              }
              const force = (minDistance - distance) / distance * 0.12;
              node.vx += dx * force;
              node.vy += dy * force;
            });
          }
        }

        const padding = node.radius + 8;
        if (node.x < padding) node.vx += (padding - node.x) * 0.08;
        if (node.x > width - padding) node.vx -= (node.x - width + padding) * 0.08;
        if (node.y < padding) node.vy += (padding - node.y) * 0.08;
        if (node.y > height - padding) node.vy -= (node.y - height + padding) * 0.08;
        node.vx *= 0.86;
        node.vy *= 0.86;
        node.x += node.vx;
        node.y += node.vy;
      });

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [layoutSignature, width, height, groupBy, compact]);

  return nodesRef;
}
