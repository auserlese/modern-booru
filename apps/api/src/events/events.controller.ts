import { Controller, HttpException, HttpStatus, Inject, type MessageEvent, type OnModuleDestroy, Sse } from "@nestjs/common";
import { ApiExtraModels, ApiOperation, ApiProduces, ApiResponse, ApiTags } from "@nestjs/swagger";
import { historyEventSchema, tasteEventSchema } from "@unibooru/schemas";
import { createZodDto } from "nestjs-zod";
import { Observable, type Subscriber } from "rxjs";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { accountIdOf } from "../personal/account-id";
import { PersonalErrorDto } from "../personal/personal.dto";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import type { AccountEvents } from "./account-events";
import { ACCOUNT_EVENTS } from "./tokens";

class HistoryEventDto extends createZodDto(historyEventSchema) {}
class TasteEventDto extends createZodDto(tasteEventSchema) {}

/** Tabs one Account may have open at once on this process: a page with more than this reads on its own. */
const MAX_STREAMS_PER_ACCOUNT = 16;
/** Under every proxy's idle timeout, so a quiet stream is not cut. */
const HEARTBEAT_MS = inMilliseconds(25, TIME_UNIT.SECOND);
/** How long a page waits before it reconnects a dropped stream. */
const RECONNECT_MS = inMilliseconds(3, TIME_UNIT.SECOND);

@ApiTags("events")
@Controller("events")
@ApiExtraModels(HistoryEventDto, TasteEventDto)
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class EventsController implements OnModuleDestroy {
  private readonly open = new Set<Subscriber<MessageEvent>>();
  private readonly perAccount = new Map<string, number>();

  constructor(@Inject(ACCOUNT_EVENTS) private readonly events: AccountEvents) {}

  @Sse()
  @Authorize("use", "personal-data")
  @ApiProduces("text/event-stream")
  @ApiOperation({
    operationId: "streamEvents",
    summary:
      "Server-sent events for the Account's open pages: `history` when an import changes, `taste` when Favorites or Votes do. `ready` opens the stream, `ping` keeps it alive.",
  })
  @ApiResponse({ status: 200, description: "a stream of messages, each named by its `type`; the data of `history` and `taste` is HistoryEventDto and TasteEventDto" })
  @ApiResponse({ status: 429, type: PersonalErrorDto, description: "too many streams open for this Account" })
  stream(@CurrentViewer() viewer: Viewer): Observable<MessageEvent> {
    const accountId = accountIdOf(viewer);

    if ((this.perAccount.get(accountId) ?? 0) >= MAX_STREAMS_PER_ACCOUNT) {
      throw new HttpException({ code: "rate_limited", message: "Too many pages are open." }, HttpStatus.TOO_MANY_REQUESTS);
    }

    return new Observable<MessageEvent>((subscriber) => {
      this.open.add(subscriber);
      this.perAccount.set(accountId, (this.perAccount.get(accountId) ?? 0) + 1);

      const stop = this.events.subscribe(accountId, (event) => {
        subscriber.next({ type: event.type, data: event });
      });
      const beat = setInterval(() => {
        subscriber.next({ type: "ping", data: {} });
      }, HEARTBEAT_MS);

      subscriber.next({ type: "ready", data: {}, retry: RECONNECT_MS });

      return () => {
        clearInterval(beat);
        stop();
        this.open.delete(subscriber);
        this.perAccount.set(accountId, Math.max(0, (this.perAccount.get(accountId) ?? 1) - 1));
      };
    });
  }

  /** An open stream would hold a graceful shutdown until its deadline, so every stream ends when the app starts closing. */
  onModuleDestroy() {
    for (const subscriber of this.open) {
      subscriber.complete();
    }
  }
}
