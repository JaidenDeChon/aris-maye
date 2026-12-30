/**
 * A small linear program solver, for sharing limited supplies between recipes that compete for them.
 *
 * It picks amounts, none negative, that make the first objective as large as possible without going
 * over any limit, and settles ties on the first by the second, and so on. This is the textbook
 * simplex method: start with every amount at zero, then keep swapping in whichever one still
 * improves the objective until none does.
 * @see https://en.wikipedia.org/wiki/Simplex_algorithm
 */
export type LinearProgram = {
    /** What one unit of each choice adds to each objective, most important objective first. */
    objectives: number[][];
    /** For each limit, how much of it one unit of each choice takes. Negative when it adds to it. */
    usage: number[][];
    /** The most of each that can be used. None may be negative. */
    limits: number[];
};

/** Anything closer to zero than this is a rounding error. */
const TOLERANCE = 1e-9;

/**
 * Stops a run that rounding errors keep from settling. Every stage of the method is a valid answer,
 * so stopping early gives one that keeps to the limits but may not be the very best.
 */
const MAX_PIVOTS = 20_000;

/** Scales a row so its largest entry is 1, which lets one tolerance suit XP and millions of gp alike. */
function normalized(row: number[]): number[] {
    const largest = Math.max(0, ...row.map(Math.abs));
    return largest > 0 ? row.map((value) => value / largest) : [...row];
}

/** Whether raising a choice helps: its first objective that isn't level decides. */
function improves(objectives: number[][], column: number): boolean {
    for (const row of objectives) {
        if (row[column] > TOLERANCE) return true;
        if (row[column] < -TOLERANCE) return false;
    }
    return false;
}

/** The best amount of each choice. */
export function solveLinearProgram({ objectives, usage, limits }: LinearProgram): number[] {
    const choiceCount = objectives[0]?.length ?? 0;
    const goals = objectives.map(normalized);
    const rows = usage.map((row) => [...row]);
    const spare = [...limits];
    // Which variable each column and row stands for. Choices come first, then each limit's leftover.
    const columnVariable = Array.from({ length: choiceCount }, (_, index) => index);
    const rowVariable = limits.map((_, index) => choiceCount + index);

    for (let pivots = 0; pivots < MAX_PIVOTS; pivots++) {
        // Taking the lowest-numbered candidate, here and below, is what guarantees this ends
        // (Bland's rule). Limits of zero are common here, and other orders can go round in circles.
        let entering = -1;
        for (let column = 0; column < choiceCount; column++) {
            if (!improves(goals, column)) continue;
            if (entering === -1 || columnVariable[column] < columnVariable[entering]) entering = column;
        }
        if (entering === -1) break;

        let leaving = -1;
        let tightest = Infinity;
        for (let row = 0; row < rows.length; row++) {
            if (rows[row][entering] <= TOLERANCE) continue;
            const room = spare[row] / rows[row][entering];
            if (room < tightest || (room === tightest && rowVariable[row] < rowVariable[leaving])) {
                tightest = room;
                leaving = row;
            }
        }
        if (leaving === -1) throw new Error('Nothing limits one of the choices.');

        pivot(rows, spare, goals, leaving, entering);
        [rowVariable[leaving], columnVariable[entering]] = [columnVariable[entering], rowVariable[leaving]];
    }

    const amounts = new Array<number>(choiceCount).fill(0);
    rowVariable.forEach((variable, row) => {
        if (variable < choiceCount) amounts[variable] = Math.max(0, spare[row]);
    });
    return amounts;
}

/** Swaps a column's variable with a row's, rewriting every row in terms of the new one. */
function pivot(rows: number[][], spare: number[], goals: number[][], leaving: number, entering: number): void {
    const pivotRow = rows[leaving];
    const scale = 1 / pivotRow[entering];
    pivotRow[entering] = 1;
    for (let column = 0; column < pivotRow.length; column++) pivotRow[column] *= scale;
    spare[leaving] *= scale;

    const eliminate = (row: number[]): number => {
        const factor = row[entering];
        if (factor === 0) return 0;
        row[entering] = 0;
        for (let column = 0; column < row.length; column++) row[column] -= factor * pivotRow[column];
        return factor;
    };
    rows.forEach((row, index) => {
        if (index !== leaving) spare[index] = Math.max(0, spare[index] - eliminate(row) * spare[leaving]);
    });
    for (const goal of goals) eliminate(goal);
}
