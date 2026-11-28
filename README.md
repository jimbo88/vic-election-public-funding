# Victoria votes: public funding explorer

A static GitHub Pages dashboard and a Python 3 updater for the VEC public 2026 election results pages. Results are provisional and may change. The 2022 VEC boundaries are provided by the VEC feed resources; confirm their suitability for 2026 before publication. This project is not affiliated with the VEC.

## Run locally

Serve the `site` directory over HTTP, for example `python -m http.server 8000 --directory site`, and open http://localhost:8000. No frontend build or dependencies are needed.

## Public results and updates

The updater discovers district and region links from the VEC's public [Assembly](https://www.vec.vic.gov.au/results/2026-results/district-election-page) and [Council](https://www.vec.vic.gov.au/results/2026-results/region-election-page) index pages. It fetches each page, extracts the first-preference table and formal vote total, and writes `site/data/results.json`. No restricted feed access or additional Python packages are required.

```
python server/update.py --once
python server/update.py --push --interval 300
```

The default loop starts a collection every five minutes; if a collection takes longer, the next starts after it finishes. Requests run with at most four in parallel. `--push` stages and commits all non-ignored changes in the checkout, including new files, edits, deletions and already staged changes, and pushes to the configured upstream. It also attempts this if results collection fails. Keep credentials, private files and unfinished work outside the checkout or covered by `.gitignore`; all other changes can be published automatically. Configure a dedicated branch, Git identity and secure authentication first, and run only one instance. Run it as a service with automatic restart and monitor its logs. This project does not provision a remote server.

The updater validates the index against the mapped electorates and checks each page's title, table headings and vote totals. If an individual page is unavailable or fails validation, it retains and labels that area's last verified results as stale, or marks it unavailable if none exist. An invalid index stops the update and preserves the previous snapshot. Page layouts or names can change and may require maintenance. The VEC's North-Eastern Metropolitan link has returned a page titled North-Eastern Victoria; that specific title is accepted for the linked region. Browser and GitHub Pages caching and deployment add delay to updates.

## GitHub Pages

Push the project to a GitHub repository. Configure a Pages workflow to upload `site/` as the artifact (or publish that directory to a separate Pages branch). Enable Pages with GitHub Actions as its source. A workflow is included. Each results commit triggers a new deployment; GitHub build and caching delays mean the site is not instantaneous. The updater must push to the branch that triggers the workflow.

## Interpretation

Figures show $0 for entries below 4% of formal first preferences and multiply votes for entries at or above 4% by the indexed 2026–27 rates ($7.70 Assembly, $3.84 Council). They are **indicative vote values**, not payments or confirmed entitlements: 4%/election eligibility, candidate allocation, audited expenditure, advances and other adjustments are not calculated. Council group votes cannot safely be attributed to particular eligible candidates or parties solely from group totals. Independent candidates are shown individually. The VEC states its funding guidance is under review. See the links in the dashboard and verify the law and rates before relying on these estimates.

Boundary data: Victorian Electoral Commission 2022 geospatial JSON, linked from its [2026 feed page](https://www.vec.vic.gov.au/about-us/media/2026-results-data-feed). Results: the public VEC results pages linked above.

## Boundary simplification

The browser uses simplified copies of the VEC's 2022 GeoJSON boundaries. Mapshaper 0.8.14 simplified each complete layer with topology preserved, retaining 5% of removable vertices with `keep-shapes` and rounding coordinates to 0.00001 degrees. The map is an overview, not a source for determining an exact electoral boundary. To regenerate from the original files:

```
npx --yes mapshaper@0.8.14 boundaries/state_assembly_2022.geojson -simplify 5% keep-shapes -o site/data/state_assembly_2022.geojson precision=0.00001
npx --yes mapshaper@0.8.14 boundaries/state_council_2022.geojson -simplify 5% keep-shapes -o site/data/state_council_2022.geojson precision=0.00001
```

The original downloads are available from the VEC resources linked above and are excluded from this project by `.gitignore`.
