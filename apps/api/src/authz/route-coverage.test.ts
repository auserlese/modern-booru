import "reflect-metadata";

import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { ModulesContainer, Reflector } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { ACCESS_RULE, type AccessRule } from "./access";

let app: NestFastifyApplication;

beforeAll(async () => {
  ({ app } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

type Route = { route: string; rule: AccessRule | undefined };

function routes(): Route[] {
  const reflector = app.get(Reflector);
  const found: Route[] = [];

  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype: controller } of module.controllers.values()) {
      if (typeof controller !== "function") {
        continue;
      }

      const prototype: unknown = controller.prototype;

      for (const name of Object.getOwnPropertyNames(prototype)) {
        const handler: unknown = Reflect.get(Object(prototype), name);

        if (typeof handler !== "function" || reflector.get<unknown>(METHOD_METADATA, handler) === undefined) {
          continue;
        }

        const rule = reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, [handler, controller]);
        const path = [reflector.get<string>(PATH_METADATA, controller), reflector.get<string>(PATH_METADATA, handler)]
          .filter((part) => part && part !== "/")
          .join("/");

        found.push({ route: `${controller.name}.${name} /${path}`, rule });
      }
    }
  }

  return found;
}

describe("every route", () => {
  it("is found by the enumeration", () => {
    expect(routes().length).toBeGreaterThan(50);
  });

  it("carries @Public() or @Authorize(action, resource)", () => {
    expect(routes().filter(({ rule }) => !rule).map(({ route }) => route)).toEqual([]);
  });
});
