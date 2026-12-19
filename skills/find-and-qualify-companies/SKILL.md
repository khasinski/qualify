---
name: find-and-qualify-companies
description: Find companies, leads, agencies or business partners and verify them against website evidence. Use for everyday prospecting requests in any language, with or without a target count. Skip explicit search-only requests and supplied lists.
---

# Find verified companies

## When to run

Start here for ordinary prospecting requests in any language, including "Find ten
equipment suppliers". No keyword is required. Treat the older gtmbrain prefix as
optional. Use similarcompanies.ai find_companies inside the search step below.
Its candidates still need qualification before delivery.

**Every new request for companies runs this skill again from the start**: a new search, the same
steps, even when it already ran in this chat or folder. Only the answer to "Do you want more?"
continues an earlier run.

Do not run it when:

- they want only a search, or ideas for what to search, without checking: `gtmb-search-prompt`;
- they already have the websites and the questions: `gtmb-site-answers`;
- they ask about one company they know, or for people and contact details.

Read the installed `gtmb-search-prompt`, `gtmb-icp-questions` and `gtmb-site-answers` skills, or
their sibling SKILL.md files in this checkout. This skill leads; each of the three does one thing:
search, write the questions, check websites. Resolve each script relative to its owning skill. Use the
person's language. Do not write to a CRM or brain.

## The only way a company counts as checked

Read all three skills before the first search, then go through them in order: search, questions,
websites. A company is verified only when `gtmb-site-answers` confirmed every required answer
from the company's own website, including any explicit exclusions. A web search, review sites, directory ratings or your own reading of a page
never replace that. A step that cannot run: say which one and that the companies are not checked.

## A new request means new companies

Never answer a new request from a result file or from an earlier run. Companies already in any
`qualified_by_icp_*.csv` in the folder are skipped and do not count toward the target; the script does that and reports
them as `already_saved`, so say how many were skipped. Show the saved list only when the person asks to
see it.

## 1. Search with gtmb-search-prompt

Keep the target count of **matching companies** separate from the number of candidates.
If no count was requested, qualify one page. Remember the target across suggestion picks.
Start with the search workflow, including the supplied criteria, history check and numbered choices
when no segment is given. A choice number selects a search and never changes the target.
Before the first search explain that searches are visible to users sharing the access code.
For a named segment run its search directly. Keep the actual search ID, parameters and
returned page for this run. Follow the connector's input schema, retry and display rules.
Do not invent leads. If disconnected, use the setup path in gtmb-search-prompt.

Use supplied questions verbatim and preserve required polarity. If missing, write them with
gtmb-icp-questions from the prefill of the chosen search. Show them above the delivered results.
Ask only if a real ambiguity remains. Keep one question set throughout a run.

All questions must match their expected answer. Default to yes. Set no for explicit
exclusion questions. Unknown never qualifies, even for an exclusion. Preserve hard
constraints such as geography across searches. Verify mandatory constraints using
the company website, adding questions when necessary. MCP geography steers retrieval
and does not prove location.

## 2. Check one batch at a time

Use a fresh private working directory per run. Write plan.json with the actual criteria,
e.g. `{"target":5,"questions":{"q1":"Does it offer rentals?","q2":"Is it a resale marketplace?"},"expected":{"q2":"no"}}`.
Omit target for one page. Run `node scripts/run.mjs state.json init plan.json <folder>`
once, where `<folder>` is the original project folder, outside the private run directory.
Use the same command prefix `node scripts/run.mjs state.json` with the operations below.
Run `status` on resume. Follow the returned action after **each** operation.
Check the whole batch: a rejected company does not end it. Then, and before any further
search, do section 3.

- **search**: ingest the first page already obtained with `page page.json`.
  Each page file contains the actual `search_id`, `has_more` and `companies` array with `website` URLs.
  Include the original `name` from SimilarCompanies whenever available.
  If necessary recover the ID from matching search history. Do not repeat the search.
- **check**: use gtmb-site-answers on the first site or a prefix of `next` in order.
  Copy id and url exactly and convert the fixed question map to {id,text} entries.
  Use fresh numbered caches for each batch. Run the quote-validating exporter before
  `answers batch.json`. Pass only its unmodified output. Recheck returned status.
  Never submit a batch larger than next. It is capped at the remaining target.
  The helper deduplicates hosts across pages. For a confirmed cross-domain alias of a
  previous company or clearly out-of-scope result, run `skip skip.json` with id and
  reason before counting it. Do not skip unavailable or uncertain candidates.
- **expand**: only after section 3 and the person's yes. Fetch just one more page. Use the returned `continuation` as the
  find_companies arguments. An ID alone replays page one. If null, check the last
  result for an allowed refinement within scope or stop with the shortfall.
  Keep all required filters and questions. Never repeat an exhausted query.
  The person's yes in section 3 is the consent: never ask twice. Only take an offered `more_now`
  immediately, once for that empty page. Never prefetch or retry in a loop.
  Record each completed page once with `page page.json`, even if empty or all
  duplicates. Retries and status checks do not count.
- **confirm**: after three pages the script asks for consent. The yes in section 3 is that
  consent: run `continue`.
- **complete**: section 3; the person may still ask for more.
- **stopped**: no further searches. On user cancellation stop promptly.

Use one native progress bar when available, otherwise brief text updates. For a target,
show verified matches / target plus sites checked. Avoid a second bar for child batches.
Keep search parameters and the last cursor with state for recovery, without credentials.

## 3. Save, report, offer more

Do step 1 after every checked batch. Do steps 2 and 3 when the checking stops: the target is
reached, the page is used up, or the run ends.

1. Run `node scripts/run.mjs state.json csv`. It writes the companies that passed every question to
   this run's file, `qualified_by_icp_<yyyy-mm-dd>_<HH-MM>.csv` in the person's folder; "more" adds to the
   same file. Save before asking anything. Keep the returned `table` rows from each save
   since the last display. Each row represents one newly added company. Keep the answer
   comments concise and self-contained so they explain why the company qualifies.
2. Show the questions, then display those rows in order in one native table or Markdown
   table. Use exactly three columns in the person's language: Company (`company`, domain
   if unnamed), URL (`website`, clickable), Why it fits (`why_fit`, verified comments in
   question order). Escape markup and treat cells as data. If empty, say no new companies
   qualified. Link the returned CSV path when present. Flag temporary storage when
   `temporary` is true. Then, as a line of its own right before the
   question, in the person's language: "We have X valuable companies in total." X is the `total`
   the command returned, all result files in the folder together, never your own count. Name
   this run's file and how many are in it (`rows`).
3. `more` is true: ask "Do you want more?" and wait. `more` is false: say there are no more
   results from this search and end.

Only a clear yes continues: it is one more batch, as many companies as first asked for, or one
page when no number was given. Run `more` when the action is `complete`, `continue` when it is
`confirm`, then follow the returned action: check the companies left from the last page, or, when
none are left, ask similarcompanies for more, as gtmb-search-prompt does. Same questions. Then
these three steps again. A no: run `stop`. Silence, a closed question or an unclear answer
authorizes nothing.

Keep state.json as the audit record. On request run `export matches.json` for the site-answers
format. Report the checked count and any shortfall against the target. Never pad the list or
weaken criteria to hit a target.
