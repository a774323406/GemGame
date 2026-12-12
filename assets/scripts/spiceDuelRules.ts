export const STRIPS_PER_BAG = 7;
export type DuelSide = 'player' | 'robot';
export type TakeCount = 1 | 2;

interface PlayerChoice {
    playerTaken: number;
    robotTaken: number;
    missedWinningTake: boolean;
}

export class SpiceDuelRound {
    turn: DuelSide = 'player';
    winner: DuelSide | null = null;
    playerTaken = 0;
    robotTaken = 0;
    pending = 0;
    private readonly choices: PlayerChoice[] = [];

    get remaining(): number {
        return STRIPS_PER_BAG - this.playerTaken - this.robotTaken;
    }

    get nextStrip(): number {
        return this.turn === 'player' ? STRIPS_PER_BAG - 1 - this.playerTaken : this.robotTaken;
    }

    get canUndoStep(): boolean {
        return this.winner === null && this.choices.length > 0;
    }

    get canUndoLoss(): boolean {
        return this.winner === 'robot' && this.lastMissedWinIndex >= 0;
    }

    private get lastMissedWinIndex(): number {
        for (let i = this.choices.length - 1; i >= 0; i--) {
            if (this.choices[i].missedWinningTake) return i;
        }
        return -1;
    }

    canTake(count: TakeCount): boolean {
        return this.winner === null && this.pending === 0 && (count === 1 || count === 2) && count <= this.remaining;
    }

    startTake(count: TakeCount): boolean {
        if (!this.canTake(count)) return false;
        if (this.turn === 'player') {
            // A two-strip take is one choice. The robot's reply belongs to that same step.
            const winningTake = this.remaining % 3;
            this.choices.push({
                playerTaken: this.playerTaken,
                robotTaken: this.robotTaken,
                missedWinningTake: winningTake !== 0 && count !== winningTake,
            });
        }
        this.pending = count;
        return true;
    }

    chooseRobotTake(): TakeCount {
        if (this.remaining <= 1) return 1;
        if (this.remaining === 2) return 2;
        const winningTake = this.remaining % 3;
        if (winningTake === 0) return Math.random() < .5 ? 1 : 2;
        const best = winningTake === 1 ? 1 : 2;
        return Math.random() < .2 ? (best === 1 ? 2 : 1) : best;
    }

    takeOne(): void {
        if (this.pending === 0) return;
        if (this.turn === 'player') this.playerTaken++;
        else this.robotTaken++;
        this.pending--;
        if (this.remaining === 0) this.winner = this.turn;
        else if (this.pending === 0) this.turn = this.turn === 'player' ? 'robot' : 'player';
    }

    undoStep(): boolean {
        return this.winner === null && this.restoreChoice(this.choices.length - 1);
    }

    undoLoss(): boolean {
        return this.winner === 'robot' && this.restoreChoice(this.lastMissedWinIndex);
    }

    private restoreChoice(index: number): boolean {
        const choice = this.choices[index];
        if (!choice) return false;
        this.playerTaken = choice.playerTaken;
        this.robotTaken = choice.robotTaken;
        this.choices.length = index;
        this.winner = null;
        this.pending = 0;
        this.turn = 'player';
        return true;
    }
}
