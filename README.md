# Qualify

Find companies in Codex and check each one against evidence on its own website. Describe what you need in plain language. Qualify searches [similarcompanies.ai](https://similarcompanies.ai), checks the candidates, and saves matching companies to a CSV with quotes and source URLs.

[Watch the 30-second demo (MP4)](https://raw.githubusercontent.com/khasinski/qualify/main/demo.mp4)

## Where the criteria come from

Our ideal customer profiles (ICPs) come from [GTM Brain](https://github.com/gtm-week/gtm-brain). The profiles stay private. To use your own ICP with Qualify, include the criteria you want to check in your Codex prompt. The standalone skills also work with a plain-language description.

## Try it in Codex

Once installed, start a new chat in your project and ask:

> Find 10 equipment rental companies in Ireland that rent excavators and offer delivery to construction sites.

Qualify turns your request into questions it can check on each website. If a site confirms excavator rentals but says nothing about delivery, that company stays unconfirmed. The target of 10 counts verified matches. If the first page falls short, Qualify reports what it found and asks whether to continue.

## Install

You need Git, Codex and Node.js. The scripts use Node built-ins and require no npm packages.

Run these commands from the root of your project in a macOS or Linux shell. They copy all four skills into the project and skip any existing skill directories with the same names.

```sh
(
  set -e
  tmp=$(mktemp -d)
  git clone --depth 1 https://github.com/khasinski/qualify.git "$tmp/qualify"
  mkdir -p .agents/skills
  for skill in "$tmp"/qualify/skills/*; do
    dest=".agents/skills/$(basename "$skill")"
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      echo "Already installed, skipping $dest"
    else
      cp -R "$skill" "$dest"
    fi
  done
  echo "Temporary checkout: $tmp/qualify"
)
```

You can delete the temporary checkout after copying. Keep the four skill directories together so the main workflow can find its helpers.

### Connect company search

If you already have websites and questions, skip this step and use `$gtmb-site-answers`. For discovery, register the SimilarCompanies MCP server once in the Codex CLI.

```sh
codex mcp add similarcompanies --url https://similarcompanies.ai/mcp
```

Follow the sign-in prompt in Codex and start a new chat. **People sharing your access code can see your searches.** Keep confidential details out of search descriptions.

When asked how to read websites, choose **Continue without Firecrawl** to use Node directly. Firecrawl is optional and can help with pages that require JavaScript.

## Choose a skill

| Skill | When to use it |
| --- | --- |
| [find-and-qualify-companies](skills/find-and-qualify-companies/SKILL.md) | Start here to discover companies, verify them and export matches. |
| [gtmb-search-prompt](skills/gtmb-search-prompt/SKILL.md) | Explore search ideas or find candidates without verifying them. |
| [gtmb-icp-questions](skills/gtmb-icp-questions/SKILL.md) | Turn your search criteria into three yes/no questions. |
| [gtmb-site-answers](skills/gtmb-site-answers/SKILL.md) | Check a supplied list of websites against your own questions and save the evidence as JSON. |

To check an existing list, attach it to the chat and ask:

> Use $gtmb-site-answers on the attached websites. Does each company rent excavators? Does it deliver to construction sites? Save the answers with quotes and links.

## Read the results

- **Company search** saves matches in `qualified_by_icp_YYYY-MM-DD_HH-MM.csv` in your project. Each row includes the company, website, reason for the match, domain, check time, questions, answers and evidence. Continuing a run adds to the same file. New runs skip domains already saved in previous qualification CSVs in that folder.
- **Website checks** save a JSON record for every site, including unknown answers, inaccessible pages and supporting quotes. An unknown answer never satisfies a required criterion, even for an exclusion.

The workflow writes local files and leaves your CRM unchanged.
