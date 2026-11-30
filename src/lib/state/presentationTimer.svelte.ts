import { createLocalTimerEngine, type LocalTimerSnapshot } from '../presentation/localTimerEngine';

const INITIAL_SECONDS = 300;

class PresentationTimer {
  snapshot = $state<LocalTimerSnapshot>({
    secondsLeft: INITIAL_SECONDS,
    totalSeconds: INITIAL_SECONDS,
    running: false,
    finished: false,
  });
  #engine = createLocalTimerEngine({
    totalSeconds: INITIAL_SECONDS,
  });

  constructor() {
    this.#engine.subscribe((snapshot) => {
      this.snapshot = snapshot;
    });
  }

  start() {
    this.#engine.start();
  }
  pause() {
    this.#engine.pause();
  }
  reset() {
    this.#engine.reset();
  }
  setSeconds(seconds: number) {
    this.#engine.setSeconds(seconds);
  }
  getMillisecondsLeft() {
    return this.#engine.getMillisecondsLeft();
  }
}

export const presentationTimer = new PresentationTimer();
