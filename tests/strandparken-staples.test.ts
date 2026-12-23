import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanDescription, cleanName, sortStaples, type Staple } from '../src/components/strandparken/lib/staples/model.ts';

const staple = (name: string, created_at = '2026-12-01T10:00:00Z'): Staple => ({
  id: name, household_id: 'h', name, description: null, created_at, updated_at: created_at, created_by: null,
});

test('cleanName trims, single-spaces and caps at 200; empty gives null', () => {
  assert.equal(cleanName('  Sensodyne   tandpasta '), 'Sensodyne tandpasta');
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('a'.repeat(300))?.length, 200);
});

test('cleanDescription trims, caps at 300; empty gives null', () => {
  assert.equal(cleanDescription(' til følsomme tænder '), 'til følsomme tænder');
  assert.equal(cleanDescription(''), null);
  assert.equal(cleanDescription('b'.repeat(400))?.length, 300);
});

test('sortStaples is alphabetical in Danish, with å after z, without changing the input', () => {
  const input = [staple('Åbner'), staple('Mælk'), staple('Zinksalve'), staple('Aloe')];
  assert.deepEqual(sortStaples(input).map((s) => s.name), ['Aloe', 'Mælk', 'Zinksalve', 'Åbner']);
  assert.equal(input[0].name, 'Åbner');
});
