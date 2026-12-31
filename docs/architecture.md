# Architecture

`AGENTS.md` has the zones and the direction imports run in. This document has what this
application puts in them.

## What it ships

A locale-prefixed page tree in English and Japanese, one JSON endpoint
(`POST /api/ask`), and one language-model call behind a port. Answers come from
OpenRouter; `LLM_MODEL` names the model. `LLM_ADAPTER=fake` answers from a fake adapter
that needs no key and bills nothing, which is what the smoke test and a keyless
`pnpm dev` run on. It is never inferred from a missing key: a deployment that lost its
key fails instead of answering with canned text.

## The three seams

An app built from this template replaces what sits behind these.

- **The port.** `src/ai/port.ts` declares `LlmPort`, and `src/ai/index.ts` is the AI
  layer's whole surface: the port, its error vocabulary and the published adapters.
  `src/ai/adapters/` is private to the layer. Replacing the provider or deleting the
  layer is therefore a bounded edit; `tests/ai-vendor-swap.test.ts` and
  `tests/ai-layer-removal.test.ts` keep it bounded.
- **The Web-standard handler.** `src/server/handlers/ask.ts` exports
  `createAskHandler(dependencies)`, which returns
  `(request: Request) => Promise<Response>` and imports nothing from `next`. A test
  drives it with `new Request(…)`, and `src/app/api/ask/route.ts` stays a one-line
  re-export.
- **The environment.** `src/server/env.ts` validates the whole environment against one
  schema and hands each module what it needs as an argument, so one file answers where a
  secret enters the process.

`src/server/composition.ts` joins the three. It is the only place that names a vendor.

`src/instrumentation.ts` exports Next.js's startup `register` hook, which validates the
environment before the server answers a request. Route preloading cannot do that job,
because Next.js swallows a module failure there. The hook and the composition root share
the declaration in `src/server/adapter-policy.ts` of whether the default adapter bills a
provider; changing the default adapter means changing that declaration too.

## Contracts

- `POST /api/ask`: its request body, its answer, its statuses, and the `error.code`
  values a client branches on.
- The `LlmPort` interface, `LlmError` and its `ERR_LLM_*` codes, and everything else
  `src/ai/index.ts` names.
- The locale list in `src/i18n/locales.ts` and the keys `messages/en.json` defines.

## Rate limiting is left to the deployment

The app limits neither the rate nor the concurrency of `POST /api/ask`, and holds no
limiter state or setting. A deployment that wires a billed adapter enforces its
throughput policy at an edge or a gateway, shared across instances; a per-process
limiter does not add up across instances. `API_ACCESS_KEY` is authentication only.

What the app does bound is one request: the body size and the prompt length are refused
before the model is asked.
