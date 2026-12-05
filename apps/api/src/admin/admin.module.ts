import { Module } from "@nestjs/common";

import { AdminController } from "./admin.controller";
import { AdminDirectory } from "./admin-directory";

@Module({ controllers: [AdminController], providers: [AdminDirectory] })
export class AdminModule {}
