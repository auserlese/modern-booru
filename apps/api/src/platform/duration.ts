import { TIME_UNIT, type TimeUnit, TimeUnitConverter } from "univerto/time";

export { TIME_UNIT };

/** `inMilliseconds(5, TIME_UNIT.MINUTE)` is 300000. All time unit conversions in the API go through univerto. */
export const inMilliseconds = (value: number, unit: TimeUnit): number =>
  TimeUnitConverter.from(value, unit).to(TIME_UNIT.MILLISECOND).convert();

export const inSeconds = (value: number, unit: TimeUnit): number =>
  TimeUnitConverter.from(value, unit).to(TIME_UNIT.SECOND).convert();

export const inMinutes = (value: number, unit: TimeUnit): number =>
  TimeUnitConverter.from(value, unit).to(TIME_UNIT.MINUTE).convert();
