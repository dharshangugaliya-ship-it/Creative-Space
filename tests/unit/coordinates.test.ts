import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeZoomToFit,
  getObjectBounds,
  hitTestObject,
  hitTestTopObject,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from '../../src/shared/utils/coordinates';
import type { WhiteboardObject } from '../../src/shared/types';

test('screenToWorld and worldToScreen are exact inverses', () => {
  const viewport = { x: 140, y: -60, zoom: 2.25 };
  const screen = { x: 520, y: 310 };
  const world = screenToWorld(screen, viewport);
  const back = worldToScreen(world, viewport);
  assert.ok(Math.abs(back.x - screen.x) < 1e-9);
  assert.ok(Math.abs(back.y - screen.y) < 1e-9);
});

test('zoomAtScreenPoint keeps world point under cursor stationary', () => {
  const viewport = { x: 50, y: 80, zoom: 1.0 };
  const cursor = { x: 400, y: 300 };
  const worldBefore = screenToWorld(cursor, viewport);
  const nextViewport = zoomAtScreenPoint(viewport, cursor, 2.5);
  const worldAfter = screenToWorld(cursor, nextViewport);
  assert.equal(nextViewport.zoom, 2.5);
  assert.ok(Math.abs(worldBefore.x - worldAfter.x) < 1e-9);
  assert.ok(Math.abs(worldBefore.y - worldAfter.y) < 1e-9);
});

test('hitTestObject handles rect, ellipse, arrow, and frame priority', () => {
  const frame: WhiteboardObject = {
    id: 'f1',
    type: 'frame',
    title: 'Group',
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    rotation: 0,
    zIndex: 10,
    locked: false,
    style: { stroke: '#94a3b8', fill: 'transparent', strokeWidth: 1.5, opacity: 1 },
  };
  const rect: WhiteboardObject = {
    id: 'r1',
    type: 'rect',
    x: 50,
    y: 50,
    width: 100,
    height: 80,
    rotation: 0,
    zIndex: 2,
    locked: false,
    style: { stroke: '#000', fill: '#fff', strokeWidth: 2, opacity: 1 },
  };
  const arrow: WhiteboardObject = {
    id: 'a1',
    type: 'arrow',
    x: 150,
    y: 90,
    width: 100,
    height: 1,
    rotation: 0,
    zIndex: 3,
    locked: false,
    points: [
      { x: 150, y: 90 },
      { x: 250, y: 90 },
    ],
    style: { stroke: '#000', fill: 'transparent', strokeWidth: 2, opacity: 1 },
  };

  assert.equal(hitTestObject({ x: 100, y: 90 }, rect), true);
  assert.equal(hitTestObject({ x: 10, y: 10 }, rect), false);
  assert.equal(hitTestObject({ x: 200, y: 93 }, arrow), true);
  // Clicking inner rect selects rect even if frame has higher zIndex
  const top = hitTestTopObject({ x: 100, y: 90 }, [frame, rect, arrow]);
  assert.equal(top?.id, 'r1');
  // Clicking frame border selects frame
  const topBorder = hitTestTopObject({ x: 2, y: 150 }, [frame, rect, arrow]);
  assert.equal(topBorder?.id, 'f1');
});

test('computeZoomToFit centers objects in viewport', () => {
  const rect: WhiteboardObject = {
    id: 'r1',
    type: 'rect',
    x: 1000,
    y: 1000,
    width: 200,
    height: 100,
    rotation: 0,
    zIndex: 1,
    locked: false,
    style: { stroke: '#000', fill: '#fff', strokeWidth: 2, opacity: 1 },
  };
  const vp = computeZoomToFit([rect], 800, 600, 50);
  const centerScreen = worldToScreen(
    { x: getObjectBounds(rect).x + 100, y: getObjectBounds(rect).y + 50 },
    vp
  );
  assert.ok(Math.abs(centerScreen.x - 400) < 1e-6);
  assert.ok(Math.abs(centerScreen.y - 300) < 1e-6);
});
