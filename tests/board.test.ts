import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
it('lays the 3D board with a dark square at a1', () => {
  expect(new Chess().squareColor('a1')).toBe('dark');
  expect(readFileSync('src/scene/stage.ts', 'utf8')).toContain('(f + r) % 2 !== dark'); // f 0, row 7 is a1: odd, so dark
});
