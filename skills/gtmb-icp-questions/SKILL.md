---
name: gtmb-icp-questions
description: Write the three qualification questions for a search, from the person’s criteria and the prefill shown to the person. Used by find-and-qualify-companies before it checks companies.
metadata:
  author: similarcompanies.ai
  short-description: Qualification questions from the search criteria
---

# Qualify: Write the qualification questions

Write them yourself; never ask the person for them.

## Input

- Use the criteria the person supplied for this search. Never assume additional requirements.
- The `prefill` the person was shown for this search. None in this chat: ask what kind of company
  is being checked.

## The questions

Exactly three yes/no questions in English that a company's own website can answer, where "yes"
means a fit. One thing per question: never join with "and" several tools, channels or services,
because missing one of them would hide that the others are there. Where either of two is enough
("rent or sell equipment"), ask it as one question with "or" and never split it: every
question must be "yes".

1. and 2. the two main requirements for the segment, one question each, keeping every
   condition it states (preserve all stated limits);
3. the trait the `prefill` adds to the request, such as a tool or a way of working. When it adds
   none, the most important thing the person rules out, turned into what a fitting company has instead.
   Never a question with "not" or "only", where "yes" would mean the company does not fit.

A company fits only with "yes" to all three. An unknown does not count, and is not a "no": list
those companies apart as not confirmed.

Number them, with a translation into the person's language under each English question. Keep the
same three for every page of the same search. This skill checks no website: hand the English
questions on with the companies.
