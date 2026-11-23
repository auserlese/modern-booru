import { ConsoleLogger, type LogLevel } from "@nestjs/common";

import { redact } from "./redact";

/** Nest's console logger with every line and stack trace passed through `redact`, so a key that slips into an error message or a URL never reaches a log. */
export class RedactingLogger extends ConsoleLogger {
  protected override stringifyMessage(message: unknown, logLevel: LogLevel): string {
    return redact(String(super.stringifyMessage(message, logLevel)));
  }

  protected override printStackTrace(stack: string): void {
    super.printStackTrace(redact(stack));
  }
}
