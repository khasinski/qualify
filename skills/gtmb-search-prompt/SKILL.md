---
name: gtmb-search-prompt
description: Say what the person is looking for, from the person’s criteria, and search for it on similarcompanies. Used by find-and-qualify-companies; on its own only when the person asks what to search for, or wants a search without checking the companies.
metadata:
  author: similarcompanies.ai
  short-description: Find companies from the search criteria
---

# Qualify: Find companies from the search criteria

Work out what the person needs, tell them, and ask similarcompanies for it. Talk in their
language.

## Search criteria

Use the person's request and any criteria they explicitly supply for this search.
Ask for the missing criteria if there is no usable description. Do not assume a default
target market. When the description spans several segments, offer the suggestions below.

## Steps

1. They named a kind of company: write its `prefill` (below; countries only if they name them)
   and go to 3.
2. They named none: answer with the suggestions below, then stop. They pick one by its number in
   the list.
3. Search similarcompanies for the `prefill` in the same turn. Your reply starts with "OK, we'll
   find for you:" and that `prefill` in its `text` block, above the results.
4. They want more: ask similarcompanies for more.

## Suggestions

The searches most worth running next, built from the search criteria and from what was already searched on
similarcompanies (newest first). Write them as text for the person to read, never as JSON or
another data format. Give 4 to 6, numbered, each like this:

- **a title** that starts with "Find", at most 80 characters, one line, naming a segment, never a
  company, through three slots: vertical (exactly one kind of company, never "X and Y
  companies"), geography (a region or a single market) and an optional qualifier (size, business
  model, or a technology or keyword companies put on their own websites);
- **why now**: one sentence citing the search criteria. Why a segment is worth approaching belongs here only,
  never in the title;
- **new segment**, or **a re-cut** of a recent search, saying which one and what changed;
- **the prefill**, the search written out, always shown to the person in full in its own `text`
  code block, in this shape:

  ```text
  <Kind of company> that ... They ... They ...
  <Countries>
  ```

  Three sentences in the third person, in the words such companies use about themselves. The
  countries are on their own last line, by name; a region name only for APAC, LATAM, EMEA, EU, NA,
  DACH, Benelux or the Nordics.

The title and the prefill are in English, the rest in the person's language. After the last one,
ask which number to search.

Rules:

- With recent searches: 2 or 3 re-cuts of the newest ones, the rest new segments. With none:
  only new segments.
- A re-cut changes at least one slot: the noun the companies use for themselves, the geography,
  the width of the segment, or a qualifier. Reordered words or a synonym for "Find" is not a
  change.
- Never return a search already proposed or run, or one with all three slots the same.
- No two new segments share the same vertical and region.
- No rule-out ("no", "excluding", "not"), no need or intent ("seeking", "needing", "looking for",
  "interested in", "planning to"), no "we" or "our", and no company named after "like", "such as"
  or "similar to": the database matches only what companies say about themselves.

similarcompanies defines how it is called and how its results are shown. Not connected in this
chat: ask the person to connect https://similarcompanies.ai/mcp and sign in through the host.
