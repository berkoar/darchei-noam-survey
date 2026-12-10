# Darchei Noam Building Expansion Survey: results

A read-only page with the final results of the Congregation Darchei Noam Building Expansion Survey (closed November 9, 2026, 208 responses).

- `index.html` is the page. It loads `data/summary.json` and `data/meta.json` and draws everything from them.
- `data/summary.json` holds only the totals, comparisons and theme-tagged comments the page shows. It has no individual responses: every figure was worked out ahead of time, and Explore columns with fewer than 5 people answering are left out.
- Individual responses are never published here. The survey promised that only the boards and the New Building Committee see them.
- `tools/build_summary.js` makes `data/summary.json` from a cleaned copy of the responses kept outside this repository, using the calculations in `tools/calc-page.html.txt`. The other scripts in `tools/` cleaned the response sheet and tagged comments during the survey.
- `chat-worker/` is an unused draft of a chat service. It read the individual responses, which are no longer published, so it doesn't work with this page.
