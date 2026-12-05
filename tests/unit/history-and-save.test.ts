import test from 'node:test';
import assert from 'node:assert/strict';
import { HistoryManager } from '../../src/shared/utils/history';
import { SaveQueueCoordinator } from '../../src/services/save-coordinator';
import type { WhiteboardObject } from '../../src/shared/types';

function makeRect(id: string, x: number): WhiteboardObject {
  return {
    id,
    type: 'rect',
    x,
    y: 0,
    width: 100,
    height: 100,
    rotation: 0,
    zIndex: 1,
    locked: false,
    style: { stroke: '#000', fill: '#fff', strokeWidth: 2, opacity: 1 },
  };
}

test('HistoryManager undo, redo, coalescing, and max bound', () => {
  const history = new HistoryManager(3);
  const s0: WhiteboardObject[] = [];
  const s1 = [makeRect('r1', 10)];
  const s2 = [makeRect('r1', 20)];
  const s3 = [makeRect('r1', 30)];

  history.record('Add rect', s0, s1);
  history.record('Move rect', s1, s2, 'move_r1');
  history.record('Move rect', s2, s3, 'move_r1');

  // Coalesced move means only 2 entries on stack (Add + Move)
  assert.equal(history.getStats().undoCount, 2);

  const afterUndo = history.undo();
  assert.equal(afterUndo?.[0].x, 10);

  const afterRedo = history.redo();
  assert.equal(afterRedo?.[0].x, 30);

  // Max entries bound
  history.record('Step A', s3, [makeRect('r1', 40)]);
  history.record('Step B', [makeRect('r1', 40)], [makeRect('r1', 50)]);
  assert.equal(history.getStats().undoCount, 3);
});

test('SaveQueueCoordinator serializes writes and advances revision', async () => {
  let activeSaves = 0;
  let maxConcurrent = 0;
  let serverRevision = 1;
  const savedValues: number[] = [];

  const coordinator = new SaveQueueCoordinator<{ id: string; revision: number; val: number }>({
    debounceMs: 15,
    maxIntervalMs: 80,
    executor: async ({ payload, expectedRevision }) => {
      activeSaves++;
      maxConcurrent = Math.max(maxConcurrent, activeSaves);
      assert.equal(expectedRevision, serverRevision);
      await new Promise((r) => setTimeout(r, 20));
      serverRevision += 1;
      savedValues.push(payload.val);
      activeSaves--;
      return { ...payload, revision: serverRevision };
    },
  });

  coordinator.syncRevision('doc1', 1);
  coordinator.schedule('doc1', { id: 'doc1', revision: 1, val: 10 });
  coordinator.schedule('doc1', { id: 'doc1', revision: 1, val: 20 });
  await coordinator.flush();

  coordinator.schedule('doc1', { id: 'doc1', revision: 2, val: 30 });
  await coordinator.flush();

  assert.equal(maxConcurrent, 1);
  assert.deepEqual(savedValues, [20, 30]);
  assert.equal(serverRevision, 3);
});
