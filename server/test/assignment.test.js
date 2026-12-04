import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAssignment } from '../src/services/assignment.js';
import { overallScore, validateScores } from '../src/services/scoring.js';

const reviewers = [
  { id: 1, email: 'a@u1', institution_id: 1 }, { id: 2, email: 'b@u1', institution_id: 1 },
  { id: 3, email: 'c@u2', institution_id: 2 }, { id: 4, email: 'd@u3', institution_id: 3 }, { id: 5, email: 'e@u4', institution_id: 4 },
];
const sub = (id, inst, submitter = 99, emails = []) => ({ id, number: `S${id}`, submitter_id: submitter, institutionIds: inst, authorEmails: emails });

test('aucun évaluateur de la même institution qu’un auteur', () => {
  const subs = [sub(1, [1]), sub(2, [2]), sub(3, [1, 3]), sub(4, [4])];
  const { plan, warnings } = planAssignment(subs, reviewers, 2);
  assert.equal(warnings.length, 0);
  for (const p of plan) {
    const s = subs.find((x) => x.id === p.submission_id);
    const r = reviewers.find((x) => x.id === p.reviewer_id);
    assert.ok(!s.institutionIds.includes(r.institution_id));
  }
  for (const s of subs) assert.equal(plan.filter((p) => p.submission_id === s.id).length, 2);
});

test('charge équilibrée (écart max 1) et N configurable', () => {
  const subs = Array.from({ length: 10 }, (_, i) => sub(i + 1, [9]));
  const { plan, load } = planAssignment(subs, reviewers, 3);
  assert.equal(plan.length, 30);
  const loads = Object.values(load);
  assert.ok(Math.max(...loads) - Math.min(...loads) <= 1);
});

test('un auteur n’évalue jamais sa propre soumission', () => {
  const { plan } = planAssignment([sub(1, [9], 3, ['d@u3'])], reviewers, 5);
  assert.ok(!plan.some((p) => p.reviewer_id === 3 || p.reviewer_id === 4));
});

test('assignation idempotente : complète sans dupliquer', () => {
  const existing = [{ submission_id: 1, reviewer_id: 3 }];
  const { plan } = planAssignment([sub(1, [1])], reviewers, 2, existing);
  assert.equal(plan.length, 1);
  assert.notEqual(plan[0].reviewer_id, 3);
});

test('signalement quand il manque des évaluateurs sans conflit', () => {
  const { warnings } = planAssignment([sub(1, [1, 2, 3])], reviewers, 2);
  assert.equal(warnings.length, 1);
});

test('note globale pondérée sur 20', () => {
  assert.equal(overallScore({ originality: 20, rigor: 10, relevance: 10, clarity: 0 }), 11);
  assert.ok(validateScores({ originality: 21, rigor: 1, relevance: 1, clarity: 1 }));
  assert.equal(validateScores({ originality: 0, rigor: 20, relevance: 5, clarity: 5 }), null);
});
