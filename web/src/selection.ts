export class HandSelection {
  private key?: string;
  private revision?: bigint;
  private hand: readonly number[] = [];
  private selected?: number;
  private submitting = false;

  get card() { return this.selected; }

  update(hand: readonly number[], revision?: bigint) {
    const key = `${revision}:${hand.join()}`;
    if (this.key !== key || revision === undefined) this.selected = undefined;
    this.key = key;
    this.revision = revision;
    this.hand = hand;
  }

  select(card: number) {
    if (!this.submitting && this.revision !== undefined && this.hand.includes(card)) this.selected = card;
  }

  canPlay(blocked: boolean) {
    return !blocked && !this.submitting && this.selected !== undefined && this.revision !== undefined;
  }

  async play(blocked: boolean, submit: (card: number, revision: bigint) => Promise<void>) {
    if (!this.canPlay(blocked) || this.selected === undefined || this.revision === undefined) return;
    this.submitting = true;
    try { await submit(this.selected, this.revision); }
    finally { this.submitting = false; }
  }
}
