# Documents

What is true of this application and not of others. `AGENTS.md` and the skills under
`.agents/skills/` hold what stays the same from one application to the next.

| Document                           | Holds                                                               | Read it before                                        |
| ---------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| [product.md](product.md)           | what the app is for, its users, its core actions, its non-goals     | planning a feature, triaging an issue                 |
| [architecture.md](architecture.md) | the modules and seams this app ships, its contracts, what it leaves | changing `src/server/`, `src/ai/` or an HTTP contract |
| [design.md](design.md)             | the visual direction every screen follows, and why                  | building or restyling a screen                        |

In the template itself, `product.md` and `design.md` are open on purpose. Each carries a
marker that `tests/placeholders.test.ts` lists; an app removes the marker when it fills
the document in.
