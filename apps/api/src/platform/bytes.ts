import { DATA_UNIT, DataUnitConverter, type DataUnit } from "univerto/data";

export { DATA_UNIT };

/** `inBytes(1, DATA_UNIT.MEBIBYTE)` is 1048576. */
export const inBytes = (value: number, unit: DataUnit): number =>
  DataUnitConverter.from(value, unit).to(DATA_UNIT.BYTE).convert();
