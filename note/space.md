# The shape of the space

4,096 three-letter words from the sixteen-consonant alphabet
`mndbtkhsfvzxcwlr` (`m` = 0, `r` = 15), cut by the digits themselves.

```text
1 letter    16 blocks      256 each   (`m` through `r`)
2 letters   256 shelves     16 each   (`mm` through `rr`)
3 letters   4,096 words      1 each   (`mmm` through `rrr`)
```

**Three letters, not four.** The category is an ordinary three-letter word
rather than a mandatory fourth letter. Every word sorts in canonical
numeric order (`readWord`: `mmm` = 0 through `rrr` = 4,095), never ASCII
alphabetical order.

## Block `m`: structure

Block `m` (256 slots) holds the structural vocabulary sequentially with no
holes:

```text
mm     vibe       15 ontology words (`mmm` is experience, which is zero)
mn     category   16 formal categories (4 binary axes)
md     digit      16 base-sixteen digits (`zero` through `fifteen`)
mb..   kind       head-final derivation kinds packed contiguously by group
```

`manner` holds one code (`mnc`) and is read both as a formal category and
as a derivation kind, without spending a second address or leaving a hole
in the kind shelves.

## Blocks `n` through `r`: ordinary concepts

The remaining fifteen blocks (3,840 slots) hold ordinary base concepts,
packed contiguously by semantic domain in descending domain size and usage
frequency so related concepts sit adjacent and high-frequency concepts land
early in each block.

## Allocation rules

1. **Fixed ceiling.** There are 4,096 base atoms and never a 4,097th.
   Everything else is composed head-final using the join grammar in
   `note/join.md`.
2. **Numeric order.** Always compare codes with `compareWord` (`readWord`),
   because `mndbtkhsfvzxcwlr` is ordered by hex digit value rather than
   ASCII codepoint.
3. **Permanent addresses.** Once published and referenced externally, a
   retired base keeps its slot rather than being silently reassigned.
