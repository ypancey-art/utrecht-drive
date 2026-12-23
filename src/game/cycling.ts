// Pedalling: about 25 km/h, faster when you sprint (Shift, or keep pedalling), and a bell on the
// handbrake control.
import type { Car, DriveInput } from './car';
import { PEDAL, PEDAL_HARD } from './speeds';

export const CRUISE = PEDAL, SPRINT = PEDAL_HARD;

export class Cycling {
  private held = 0;
  private rang = false;

  /** Call every physics step while on a bicycle; returns the controls the car should get. */
  step(car: Car, input: DriveInput, shift: boolean, dt: number, bell: () => void): DriveInput {
    this.held = input.throttle > 0 ? this.held + dt : 0;
    car.limit = { speed: shift || this.held > 4 ? SPRINT : CRUISE, pull: 6 };
    if (input.handbrake && !this.rang) bell();
    this.rang = input.handbrake;
    return { ...input, handbrake: false };
  }
}
