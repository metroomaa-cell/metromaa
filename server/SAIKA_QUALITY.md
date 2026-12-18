# Saika Quality Center

Open Saika AI Control Center, then Knowledge & Training. The Quality Center shows
recent evaluated replies, matching catalog snapshots, catalog and FAQ warnings,
reviewed answers, regression cases, comparison results, ratings and product drafts.
Inbox staff can request a draft for the latest incoming message. Website chat
offers variant choices and an optional helpfulness rating.

Reports are stored under the existing persistent data directory in
saika-quality/<store-domain>.json. Each domain has its own report file. The
existing per-store catalog, training and deployment configuration still determine
which facts the assistant uses. Approved corrections are added to that store's
existing storefront FAQ list.

The evaluator uses deterministic checks for a small set of patterns. Flags are
review suggestions. Catalog snapshots show matching context, not proof of the
model's reasoning. The comparison checks supplied replies. Regression cases run
local conversation rules and check supplied candidates without invoking a model.
Staff drafts use matching FAQs and catalog facts. Website ratings are optional,
and staff can record feedback from other channels manually.

Reports retain up to 300 replies, 300 ratings, 200 reviews and 150 custom cases.
Reply excerpts may contain customer information. Follow the store's existing
retention and access practices for the persistent data directory.

Run the local checks with `node --test server/saika_quality_test.mjs`. Build the
web app from source before release. No external messaging or calling provider is
required for these local checks.
