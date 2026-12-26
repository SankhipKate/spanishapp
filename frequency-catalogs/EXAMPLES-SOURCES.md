# SpanishApp frequency catalog v3 — 5,000 cards

## What this catalog is
General Spanish subtitle-frequency vocabulary from FrequencyWords Spanish / OpenSubtitles 2018 (see SOURCES.md for details). It is a subtitle-based approximation to conversational vocabulary, with originals, translated subtitles, dubbing variants and geographically mixed usages. Source geography is not annotated in the frequency list. It is not accurately described as Spanish from Spain, as specifically Latin American Spanish, or as Rioplatense Spanish. Genuine regional usages have been marked in the Russian glosses when identified; the original editorial examples include ordinary international Spanish and Argentine voseo alongside regional forms specifically identified in their glosses.

The original v2 frequency order and all card IDs remain intact in the archived original 5,000 and complete 10,000 drafts. In the active 5,000 catalog we postpone twelve likely source-noise items (listed in exclusions.tsv) and add the next twelve ranked items, through source rank 5012. Existing user progress for an excluded ID must never be deleted; the application retains its existing card snapshot when a catalog entry is absent. See original/source rank in each card.

## Coverage and quality

- Active catalog: 5,000 unique IDs and 5,000 nonempty Russian glosses with paired ES/RU examples; no duplicate Spanish example strings.
- 2,030 examples are original editorial pairs; 2,970 are unchanged directly linked Spanish–Russian Tatoeba pairs.
- All of the 1,565 example gaps in the original first 5,000 source ranks were populated with original bilingual examples; 12 nearest replacement cards also have reviewed glosses and original bilingual examples.
- The independent lexical editorial pass proposed 1,276 gloss corrections; after reconciliation with authored missing examples and other fixes, 1,848 glosses differ from v2 in the first 5,000 original ranks. The reviewer also examined 457 earlier examples for words with revised glosses, making 65 paired/gloss adjustments. Across the first 5,000 original ranks, 64 existing example pairs were replaced, including duplicate examples.
- The former Tatoeba selections that remain are direct community-contributed translations and went through the v2 matching/selection process; all existing pairs and every unmodified translation do **not** claim fresh, independent human-style line-by-line review. The material is a completed editorial draft with full coverage, suitable for testing and additional corrections. A rare homograph warning is not proof of the actual distribution of corpus senses. The draft retains some legitimate low-frequency Spanish homonyms whose assigned frequency may be distorted by names or noisy lemmatization.
- No fabricated sentence IDs or automatic machine translation was added. Newly authored examples are original Spanish–Russian pairs, where possible short natural sentences with correct alignment, and explicitly marked original. Some vulgar vocabulary or sensitive topics are shown as neutral explanations of register, not modeled in insulting or gratuitous contexts.

## Attribution and licensing
Vocabulary/list arrangement remains distributed under **CC BY-SA 4.0**, with upstream attribution in SOURCES.md. The original editorial examples join the aggregate under CC BY-SA 4.0.

The **Tatoeba text pairs** are made available under **CC BY 2.0 France**. The curated aggregate does not relicense them; each individual source pair remains under its original license. See:
- https://tatoeba.org/en/downloads
- https://tatoeba.org/en/terms_of_use
- https://en.wiki.tatoeba.org/articles/show/using-the-tatoeba-corpus
- https://creativecommons.org/licenses/by/2.0/fr/

Each Tatoeba row in examples-attribution.tsv identifies both sentence IDs, Spanish/Russian author usernames, and license. The sentence history can be viewed via https://tatoeba.org/en/sentences/show/<id>. Both linked texts are reproduced unchanged from the v2 baseline. The new original pairs do not claim Tatoeba attribution. For replaced examples, editorial-change-ledger.tsv tracks the prior source and IDs, while the live attribution is for the actually displayed text. Keep the corresponding attribution file accessible with each catalog.

## Files and reproducibility

Only the active catalog, attribution, ledger, validation summary, exclusions and tail additions are published here. The full 10,000 and exact original-rank drafts, original v2 and merge scripts remain in the separate development archive.
- everyday-es.json — active 5,000 cards; examples-attribution.tsv is aligned exactly with the displayed pairs.
- first5000-original-ranks-draft.json — exact original first 5000 ranks, all gaps populated, including the postponed entries (not active); first5000-original-ranks-attribution.tsv.
- full10000-catalog-draft.json — full 10,000 original source ranks preserved, including original first 5,000 and 12 new tail pairs; ranks 5013+ remain unfinished as before. full10000-attribution.tsv and full10000-missing.tsv describe its status.
- editorial-change-ledger.tsv — every changed translation or example versus v2, original and new values, provenance.
- validation-summary.json — exact counts; merge5000.py reproducibly assembles from v2, the editorial TSVs and attribution files.
- exclusions.tsv and tail-additions.tsv — exact exclusions and replenishment, source rank unchanged.
- This archive includes v2 base JSON and attribution for reproducibility; see source notes from that revision. The directly linked examples are not reselected from newer live Tatoeba snapshots.

## Tests
1. Structural checks: 5000 complete pairs and Russian glosses in active and original-rank drafts; unique IDs; ranks strictly ordered; all unchanged ES fields and IDs match v2; no duplicate Spanish examples; no half-pairs; no Cyrillic characters in ES examples; matching sentence provenance.
2. The SpanishApp existing validateCatalog accepted both active and original-rank draft. prepareBatch gave 10 entries with paired examples. No production or user account data touched.
