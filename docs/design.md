# Design direction

DESIGN DIRECTION: UNSETTLED

The template ships no design direction. `src/app/globals.css` carries shadcn/ui's stock
`neutral` tokens so that a copied component renders on day one; nobody chose them.

While the marker above stands, style only with the existing tokens and the registry's
own classes. Do not pick a palette, a typeface or a layout by taste to get a screen
done. In an app started from the template, say that the direction is unsettled and
propose settling it before the first real screen.

Settling it replaces everything above with the lock and the ledger below, filled in from
research. The choice between options is a human's.

## The lock

A later screen adapts to these; it does not renegotiate them.

| Field             | Value                                                                            |
| ----------------- | -------------------------------------------------------------------------------- |
| Primary reference | TODO: the one product whose visual system this app follows, and why              |
| Preserve          | TODO: what is kept from it: canvas, type roles, rules or shadows, radii, density |
| Borrow only       | TODO: the named pieces taken from a second reference, and nothing else           |
| Role rules        | TODO: which color means what: the primary action, each status                    |
| Media strategy    | TODO: photography, illustration and graphics allowed or ruled out                |
| Reject            | TODO: the defaults of this genre the app will not ship                           |
| Memorable move    | TODO: the one thing a reader should remember about the screen                    |

## The ledger

One row per decision a reader would otherwise take on trust.

| Decision | Source (product, URL, date viewed) | Why |
| -------- | ---------------------------------- | --- |

## Component recipes

TODO: the primary action, the field and the card, once they are settled.
