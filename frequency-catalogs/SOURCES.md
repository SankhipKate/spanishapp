# SpanishApp: everyday Spanish frequency catalog v3

## Dataset and licensing

**The catalog is licensed under CC BY-SA 4.0.** This notice applies to the catalog, its ranked/translated derivative data, and the editorial translation corrections, not unrelated SpanishApp code. License: https://creativecommons.org/licenses/by-sa/4.0/.

Sources and changes:
- **Hermit Dave / FrequencyWords**, Spanish 2018 frequency counts based on the OpenSubtitles2018 corpus. Content license explicitly CC BY-SA 4.0 (code MIT) in https://github.com/hermitdave/FrequencyWords#license. The source corpus is OpenSubtitles (https://www.opensubtitles.org/) via OPUS (https://opus.nlpl.eu/OpenSubtitles-v2018.php); attribution to OpenSubtitles and OPUS. The counts were filtered, normalized, approximately lemmatized, sorted, intersected with bilingual headwords and truncated to 10,000 available translated entries. No subtitle text was reproduced.
- **Contributors to the Russian Wiktionary**, Spanish-language entries, https://ru.wiktionary.org/, text CC BY-SA 4.0 per https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use. Machine-readable data extracted by Tatu Ylönen's Wiktextract, served by Kaikki: https://kaikki.org/ruwiktionary/Испанский/index.html. Each Russian-Wiktionary row in audit.tsv corresponds to the entry page https://ru.wiktionary.org/wiki/<es> (which credits contributors via the page history). Only short Russian glosses were retained and lightly cleaned; no literary quotations, example sentences or other copied non-gloss material were used.
- **WikDict by Karl Bartel**, Spanish ↔ Russian, https://www.wikdict.com/es-ru/; data from Wiktionary via DBnary (https://kaiko.getalp.org/about-dbnary/), CC BY-SA 4.0 per https://www.wikdict.com/page/download. November 2026 database snapshot. Translation source entries can be searched at WikDict and corresponding Wiktionary entries. Only concise Russian translation fields retained; scores and sense metadata used for automated selection. No definitions or example sentences retained.
- **spaCy lookups data**, https://github.com/explosion/spacy-lookups-data (MIT), Spanish surface-to-lemma dictionary used only as a transformation input. Context-free lookup supplemented by editorial exceptions for common homographs, lexicalized words, and voseo. It is not POS- or context-disambiguated tagging of the original corpus.

Changes: automated derivation, approximate lemma aggregation, filtering, translation selection, common sense corrections, spelling-variant merging and id assignment. `overrides.tsv` contains original editorial corrections. `audit.tsv` identifies source and approximate counted frequency for each card. The private personal dictionaries of SpanishApp users were not used to construct this shared catalog.

## Scope and quality

- This is **general Spanish frequency based on movie/TV subtitles**, not certified actual speech, not a corpus exclusively from Argentina, and not a true count of Rio de la Plata conversation. Translated subtitles and genre mix influence frequency. Regional variants that occur in the source have corrected Argentine glosses when applicable, but the rank is the general corpus rank.
- Token-to-lemma counts are approximate because the underlying input contains individual word-form counts without context. Homographs cannot be separated accurately; high-impact cases and many accent variants were corrected editorially.
- A rank is the position in the resulting translated catalog, not an unaltered raw token rank. Audit records the approximate corpus order and count.
- This is a usable first catalog for a **prototype**, with automatically sourced meanings and a manual targeted review of the top portion and a stratified sample. It is not a professionally copyedited 10,000-entry bilingual dictionary. Some meanings may be uncommon or incomplete; further human lexical review is needed before claiming polished release quality. Everyday subtitles include colloquial/vulgar words (some explicitly marked); not a child-filtered list.
- Exact duplicate stable IDs and Spanish keys are rejected; equivalent accent variants were merged where they express the same lexeme. Diacritically distinct grammatical/semantic forms (e.g. si/sí, mi/mí, tu/tú, el/él, que/qué) remain distinct. Gender-specific lexical nouns may be distinct (amigo/amiga).
- IDs are `freq:es:<canonical Spanish lemma>`. They do not depend on rank or translation, so rank updates or translation refinements should preserve review history. If a headword is corrected or merged, store an explicit migration/alias before changing the ID.

## Reproduction (historical v1/v2 research archive; not distributed in the live app)

Source input files, downloaded 2026-12-25. All hashes SHA-256.

| Local file | Source URL | SHA-256 |
|---|---|---|
| es_full.txt | https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/es/es_full.txt | b4794c425f3500c21a0ff9367175e36795a978c928a36670e9ad6ae206fb7728 |
| ru-es.jsonl | https://kaikki.org/ruwiktionary/Испанский/kaikki.org-dictionary-Испанский.jsonl | b91bbc721d46fb016f6af924d9922cf6ce14059a5f2a7e408f423092a4f6d13f |
| es-ru.sqlite3 | https://download.wikdict.com/dictionaries/sqlite/2_2026-11/es-ru.sqlite3 | 82150dca061c814b89a1925d81322a829afc6ab0f7e3ca750902b3aaeebc5362 |
| es_lemma_lookup.json | https://raw.githubusercontent.com/explosion/spacy-lookups-data/master/spacy_lookups_data/data/es_lemma_lookup.json | eeda20604e4e5423732b5ff73fe8970b063dbf678d4483e5b37eb4bcdd55b28c |

Save these inputs alongside `build_catalog.py` and `overrides.tsv`, check hashes, then run `python3 build_catalog.py` (stdlib only, Python 3.12 tested). The script writes `everyday-es.json` and `audit.tsv`. The source websites can update; hashes identify the exact inputs used, and reproduction with changed source snapshots can yield different rankings. The output has one JSON object: catalog metadata and `words` with id, es, ru, rank.

The Russian Wiktionary / Kaikki per-language URL is subject to change; consult Kaikki's language download page if retired. No third-party proprietary dictionary dataset was used. The Mendeley dataset from Natalia Mikheeva and Natalia M. Firsova was investigated but not downloaded due to HTTP 403 and is not a source of this catalog.

## Revised quality-control pass

A later review checked the first 1,000 cards of the initial catalog and a stratified sample (at least 12 single-source cards per 1,000-headword segment). The most important corrections have been added to the editorial overrides; obvious proper-name noise and malformed inflections removed. This review is targeted, not a guarantee that every gloss is the best teaching meaning.

The final builder now favors first ordinary dictionary senses, explicit sense records, agreement in both ES→RU and RU→ES WikDict directions, and an optional independent machine-translation *signal*. It never inserts unreviewed machine-generated translations as card glosses. It preserves reviewed headword values; editorial corrections always take priority.

Extra source input: WikDict Russian→Spanish reverse dictionary, CC BY-SA 4.0:
https://download.wikdict.com/dictionaries/sqlite/2_2026-11/ru-es.sqlite3
Local filename `ru-es.sqlite3`; SHA-256 `f9778c161f54bd1563f5edb87a10c018bd96f0cca7a29af04ce399c44daadb4d`.

An independent local neural MT pass was used only to compare candidate meanings. The model is Helsinki-NLP/opus-mt-es-ru (https://huggingface.co/Helsinki-NLP/opus-mt-es-ru, Apache-2.0) in the CTranslate2 int8 conversion from https://huggingface.co/mijuanlo/opus-mt-es-ru-ct2-int8, pinned revision `c6667892cd8af89e57379cb20ded22b6a0982c86`. Model files are not redistributed. The MT suggestion TSV was generated offline with `mt_crosscheck.py` from `before-consensus.json` using CTranslate2 4.9.5 and sentencepiece; it is bundled for reproducibility, not an endorsed dictionary. Many standalone words remain ambiguous, including incorrect or incomplete MT suggestions. Source model license, author, and citation remain on the linked model card. Model.bin SHA-256 `f13b8868a0be690e531989d9b9e550e7fe02a39502982d63bc83e995c3de5817`. No private user text sent to any translation service. The original `mt_crosscheck.tsv` contains 10,000 suggestions with SHA-256 `5859a980e1fe1a4c89889045ab23da84549fe872ac7b66d3fda8661385f2f80e`.

Revised reproduction: use five input files above, the included `reviewed-headwords.txt`, `reviewed-values.tsv`, `overrides.tsv`, and `mt_crosscheck.tsv`; run `python3 build_catalog.py`, `python3 compare_sources.py`, then `python3 review_audit.py`. The packaged `review-audit.tsv` labels each catalog card:
- `editorial_correction`: explicit original gloss fix;
- `reviewed_first_1000`: manually inspected early card, retained from prior source selection;
- `source_agreement`: automatic agreement heuristic across at least two source/direction values; shared Wiktionary ancestry means not truly independent evidence;
- `single_source`: insufficient matching lexical evidence; particularly appropriate for further review.

The `mt_check` flag indicates approximate word overlap with context-free MT output. `not_confirmed` does **not** mean the dictionary is wrong, since synonymous translations can differ. Agreement does not establish semantic correctness either. The application must not misrepresent these flags as professional dictionary certification.

The archived development files remain separate from the published application.

## Usage examples (catalog version 2)

See [EXAMPLES-SOURCES.md](./EXAMPLES-SOURCES.md) for methodology, limitations and licenses. Tatoeba contributors (https://tatoeba.org/) provided the paired sentences under [CC BY 2.0 France](https://creativecommons.org/licenses/by/2.0/fr/); see [per-sentence author and source credits](./examples-attribution.tsv) (v2 had 5,212 example gaps; these are historical numbers). Vocabulary retains CC BY-SA 4.0. The v3 active catalog has 5,000 complete pairs and no gaps.

## Supplemental revision v3: 5,000 active cards

The frequency order is still the general Spanish OpenSubtitles 2018 list. The release does not claim a geographically balanced or exclusively Argentine corpus. It excludes 12 likely English/name contaminants, extremely rare homonyms whose high source ranks are unlikely to represent the common noun, or explicit forms duplicating already-present verbs. Those original records remain in the archived first-5,000 and full-10,000 drafts. The next 12 source ranks (5001–5012) replenish the active pool. All original IDs and source ranks of retained entries are unchanged. See EXAMPLES-SOURCES.md, exclusions.tsv and editorial-change-ledger.tsv.

The public repository contains only the active catalog and its attribution, active-rank frequency audit, validation summary, exclusions and editorial change ledger. The source-generation scripts, full original-rank and 10,000-card development data remain in the private archived review package; no unfinished tail is served to learners.
