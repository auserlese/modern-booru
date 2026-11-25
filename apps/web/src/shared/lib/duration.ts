import { TIME_UNIT, TimeUnitConverter, type TimeUnit } from "univerto/time";

export { TIME_UNIT };

/** `inMilliseconds(5, TIME_UNIT.MINUTE)` is 300000. Time unit conversions in the web app go through univerto. */
export const inMilliseconds = (value: number, unit: TimeUnit): number =>
  TimeUnitConverter.from(value, unit).to(TIME_UNIT.MILLISECOND).convert();
