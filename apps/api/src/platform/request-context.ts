import { Inject, Injectable } from "@nestjs/common";
import { ClsService } from "nestjs-cls";

const JOB_REQUEST_ID = "jobRequestId";

/**
 * The id of the request the running code works for. A queue producer reads it to stamp the job; a worker re-enters it with
 * `runAs`, so the job's own log lines carry the originating request's id as `reqId`.
 */
@Injectable()
export class RequestContext {
  constructor(@Inject(ClsService) private readonly cls: ClsService) {}

  /** The id of the request being served, or undefined outside one (a worker, startup). */
  currentId(): string | undefined {
    return this.cls.isActive() ? this.cls.getId() : undefined;
  }

  /** The request a job was enqueued under; what the logger adds to every line while it runs. */
  jobRequestId(): string | undefined {
    return this.cls.isActive() ? this.cls.get<string | undefined>(JOB_REQUEST_ID) : undefined;
  }

  runAs<T>(requestId: string | undefined, work: () => Promise<T>): Promise<T> {
    if (requestId === undefined) {
      return work();
    }

    return this.cls.runWith({}, () => {
      this.cls.set(JOB_REQUEST_ID, requestId);

      return work();
    });
  }
}

/** What queues take, so they depend on two functions and not on the context library. */
export type JobRequestContext = Pick<RequestContext, "currentId" | "runAs">;
