import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { planSchema } from "./plan.js";

const threadInput = z.object({ threadId: z.string() }).strict();

export const planTag = (threadId: string): string => `plan:${threadId}`;

export const contract = defineRpcContract({
  plan: {
    input: threadInput,
    output: planSchema.nullable(),
    tags: ({ threadId }) => [planTag(threadId)],
  },
  hide: { input: threadInput, output: z.null() },
});
