/** A press that only counts after being held for `ms`. Letting go early does nothing. */
export class Hold {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ms: number,
    private readonly onDone: () => void,
    private readonly onChange: (holding: boolean) => void = () => {},
  ) {}

  start(): void {
    if (this.timer !== undefined) return;
    this.onChange(true);
    this.timer = setTimeout(() => {
      this.cancel();
      this.onDone();
    }, this.ms);
  }

  cancel(): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.onChange(false);
  }
}

export function holdToTrigger(button: HTMLElement, ms: number, onDone: () => void): void {
  const hold = new Hold(ms, onDone, (holding) => button.classList.toggle('holding', holding));
  const cancel = () => hold.cancel();
  button.addEventListener('pointerdown', () => hold.start());
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur', 'keyup']) button.addEventListener(type, cancel);
  button.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') hold.start();
  });
  // A long press would otherwise open the phone's own menu and cancel the hold.
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}
