import "reflect-metadata";

import { NestFactory } from "@nestjs/core";

import { AppModule } from "../app.module";
import { settingOverrides } from "../config/env";
import { SavedCredentials } from "./saved-credentials";

// Re-seals every saved Credential under the current CREDENTIAL_MASTER_KEY (see docs/how-it-works.md, "Rotating the master key").
settingOverrides.WRITEBACK_WORKER = false;
settingOverrides.STORYBOARD_WORKER = false;

async function rotate() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });

  try {
    const { rotated, unreadable } = await app.get(SavedCredentials).rotate();

    process.stdout.write(`rotated ${rotated} saved credential(s); ${unreadable} could not be opened and were left as they are\n`);
    process.exitCode = unreadable > 0 ? 1 : 0;
  } finally {
    await app.close();
  }
}

void rotate();
