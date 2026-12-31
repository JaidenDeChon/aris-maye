import { describe, expect, it } from 'bun:test';
import { solveLinearProgram } from './linear-program';

describe('solveLinearProgram', () => {
    it('finds the best mix when two choices share a limit', () => {
        // The classic: 3x + 5y with x ≤ 4, 2y ≤ 12 and 3x + 2y ≤ 18 is best at x = 2, y = 6.
        const [x, y] = solveLinearProgram({
            objectives: [[3, 5]],
            usage: [
                [1, 0],
                [0, 2],
                [3, 2],
            ],
            limits: [4, 12, 18],
        });
        expect(x).toBeCloseTo(2);
        expect(y).toBeCloseTo(6);
    });

    it('lets one choice supply another through a limit of zero', () => {
        // The first makes what the second uses, and only the second scores.
        const amounts = solveLinearProgram({
            objectives: [[0, 10]],
            usage: [
                [1, 0],
                [-2, 1],
            ],
            limits: [5, 0],
        });
        expect(amounts[0]).toBeCloseTo(5);
        expect(amounts[1]).toBeCloseTo(10);
    });

    it('settles a tie on the first objective with the second', () => {
        const problem = { usage: [[1, 1]], limits: [10] };
        expect(
            solveLinearProgram({
                ...problem,
                objectives: [
                    [1, 1],
                    [-5, 2],
                ],
            }),
        ).toEqual([0, 10]);
        expect(
            solveLinearProgram({
                ...problem,
                objectives: [
                    [1, 1],
                    [2, -5],
                ],
            }),
        ).toEqual([10, 0]);
    });

    it('never gives up any of the first objective for the second', () => {
        expect(
            solveLinearProgram({
                objectives: [
                    [1.1, 1],
                    [-1_000_000, 1_000_000],
                ],
                usage: [[1, 1]],
                limits: [10],
            }),
        ).toEqual([10, 0]);
    });

    it('chooses nothing when nothing helps', () => {
        expect(solveLinearProgram({ objectives: [[-1, 0]], usage: [[1, 1]], limits: [10] })).toEqual([0, 0]);
        expect(solveLinearProgram({ objectives: [[]], usage: [], limits: [] })).toEqual([]);
    });

    it('refuses a choice that nothing limits', () => {
        expect(() => solveLinearProgram({ objectives: [[1]], usage: [[0]], limits: [1] })).toThrow();
    });
});
