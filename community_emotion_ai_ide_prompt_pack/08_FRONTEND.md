# Frontend Implementation Specification

## Technology

Prefer the existing frontend stack. If none exists, use Next.js +
TypeScript.

## Structure

Keep features organized by domain: - `features/overview` -
`features/messages` - `features/trends` - `features/topics` -
`features/review` - `features/datasets` - `features/model-insights`

Shared: - `components/ui` - `components/layout` - `lib/api` -
`lib/format` - `types`

## Data access

-   Centralize API calls in typed client modules.
-   Do not hardcode backend URLs throughout components.
-   Use environment configuration.
-   Handle loading, empty, and error states.
-   Use query caching if the existing project has a suitable library.
-   Do not create fake fallback values when API calls fail.

## Overview

Build reusable metric cards, distribution visualization, trend
visualization, recent message list, and review summary. Every widget
must use selected dataset/run filters consistently.

## Message explorer

-   Server-side pagination for large datasets.
-   Debounced search.
-   Filters reflected in URL query parameters where practical.
-   Accessible table with clear empty state.
-   Detail drawer should show full original message and probability
    breakdown.

## Charts

-   Use the charting library already present; otherwise choose one
    lightweight library.
-   Always include a textual summary.
-   Distinguish raw count from percentage.
-   Label axes, date buckets, and units.
-   Avoid misleading truncated axes.
-   Handle all-zero and missing data.

## Upload flow

1.  Select file.
2.  Preview detected columns.
3.  Map message text and optional metadata.
4.  Show validation report.
5.  Confirm import/analysis.
6.  Show progress and final status.
7.  Navigate to analysis dashboard.

## Demo mode

-   Demo mode must be explicitly labeled.
-   Put sample data in a separate fixture.
-   Never merge demo data with real datasets.
-   Provide a way to leave demo mode and import a real file.

## Responsive behavior

-   Desktop: persistent sidebar and multi-column dashboard.
-   Tablet: collapsible navigation and reduced chart columns.
-   Mobile: stacked cards, horizontally manageable tables or card list,
    accessible drawers.

## UX quality bar

No page should look like an unstyled scaffold. Use consistent spacing,
hierarchy, typography, and component behavior. Every visible control
must work or be clearly disabled with an explanation.
