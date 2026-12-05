import { Global, Module } from "@nestjs/common";

import { AuditLog } from "./audit-log";
import { Authorizer } from "./authorizer";
import { ExpirySweep } from "./expiry-sweep";
import { OwnerBootstrap } from "./owner-bootstrap";
import { PolicyStore } from "./policy-store";
import { PolicyWriter } from "./policy-writer";

@Global()
@Module({
  providers: [PolicyStore, Authorizer, AuditLog, PolicyWriter, OwnerBootstrap, ExpirySweep],
  exports: [PolicyStore, Authorizer, AuditLog, PolicyWriter, OwnerBootstrap],
})
export class AuthzModule {}
