/**
 * Unit Tests: resolveInheritance called directly on a cyclic AST
 *
 * The CLI refuses cycles through the extends validator before resolution; a direct caller must still
 * get an error naming the cycle instead of a silently merged result.
 */

import { describe, expect, test } from 'bun:test';
import { resolveInheritance } from '../../../src/resolver';
import { ast, field, model, obj } from './helpers';

describe('resolveInheritance - direct call on a cycle', () => {
  test('throws naming a self-extending model', () => {
    const input = ast({ models: [model('A', [field('x')], { extends: 'A' })] });

    expect(() => resolveInheritance(input)).toThrow('Circular extends: A → A');
  });

  test('throws naming a 2-cycle', () => {
    const input = ast({
      models: [model('A', [field('a')], { extends: 'B' }), model('B', [field('b')], { extends: 'A' })],
    });

    expect(() => resolveInheritance(input)).toThrow('Circular extends: A → B → A');
  });

  test('throws naming a 3-cycle in objects, excluding a tail that leads into it', () => {
    const input = ast({
      objects: [
        obj('Tail', [field('t')], { extends: 'A' }),
        obj('A', [field('a')], { extends: 'B' }),
        obj('B', [field('b')], { extends: 'C' }),
        obj('C', [field('c')], { extends: 'A' }),
      ],
    });

    expect(() => resolveInheritance(input)).toThrow('Circular extends: A → B → C → A');
  });

  test('a diamond is not a cycle and still resolves', () => {
    const input = ast({
      models: [
        model('Base', [field('id')], { abstract: true }),
        model('Left', [field('l')], { extends: 'Base', abstract: true }),
        model('Right', [field('r')], { extends: 'Base', abstract: true }),
        model('Leaf', [field('leaf')], { extends: 'Left' }),
        model('Other', [field('o')], { extends: 'Right' }),
      ],
    });
    const result = resolveInheritance(input);

    expect(result.models.find((m) => m.name === 'Leaf')!.fields.map((x) => x.name)).toEqual(['id', 'l', 'leaf']);
  });
});
