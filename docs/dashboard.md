# The dashboard

For anyone who reads the dashboard at `/admin`. This page covers the parts that are not obvious from the screen: the Overview page, Ask and reports, the language, and the theme.

## Apps and Calls

An admin can [connect a server](integrating.md) and revoke its reporting key under **Apps**. One key covers new features and models automatically once the app sends their usage. Open **Calls** to check individual attempts. Provider names and icons identify the service the app contacted. A model prefix can name a different company. Reported usage comes from the app, so reconcile it with your provider.

## Overview

The Overview page answers "what did we spend, and where did it go?" for one date range.

- **Totals.** Compare the number of calls with prices against all calls in the selected period. A price can be reported or estimated. Missing prices make the spend total incomplete. A dash means the amount is unavailable.
- **Vs previous.** Each total shows its change against the range of the same length just before it. Seven days are compared with the seven days before them. Turn it off with the **Vs previous** switch.
- **Highlights.** Boxed cells name the largest changes, for example an error rate that went up, or one model that takes most of the spend. A cell appears only when there is something to say. Limits apply only to routed traffic.
- **Usage over time.** A line of spend or calls per day (or per hour on a short range). A dashed line shows the previous range.
- **By feature.** Compare a feature’s spending or call count over time with other features.
- **Spend by feature, provider and model.** Each row groups one exact app, provider and model for the selected filters. Expand it for recorded USD, the amount supplied as an actual charge, the portion estimated from prices, and average cost per call. Cached input tokens are already included in input. **Incomplete** means at least one call has a partial or unknown cost. The total includes known amounts and the average is hidden. Estimates and missing charges can differ from the provider invoice. Choose **View these calls** to open the matching time window in Calls. Use **Next** for lower-spend combinations.
- **Reporting apps.** See each app’s total across all its reported features and providers. Select an app or provider in its ranking to open the matching calls. Routed calls are excluded from this list.
- **Apps and features.** Select a row to highlight the feature in the chart. A dash means a token count was unavailable. A value prefixed with ≥ is a lower bound when some calls lack token counts.

Filters are stored in the address, so a link to the page shows the same view.

OpenGateway clears the one-time reporting key when you leave Apps. The page on screen fetches newer numbers when you come back to it, when the browser tab comes back into view, and every 60 seconds. It skips that while you have unsaved changes in a form.

## Ask and reports

With routing configured, you can use **Ask** from the Ask button at the bottom of the sidebar (on a phone, the icon in the top bar), or the `/` key. It opens a panel on the right. Ask a question about spend, calls, apps, people or models, for any date range. The answer is short, with a chart or a table when that helps. Under each answer: the model, the cost, the date range, and the filters it used. When the dates in the question were not clear, the answer says it covers the last 30 days. A name that matches nothing gets a plain "no app named ..." answer.

**Generate report** on the Overview page writes a longer report on the page's numbers into the same panel: what changed against the previous range, where the money goes, and what to check next. Follow-up questions go below it.

Both are **off by default.** An admin turns on **Reports and Ask** in **Settings**, and may pick the model. With no model picked, the gateway uses the `fast-smart` model choice, then `cheapest`.

What to know before you turn it on:

- **It costs money.** Each question is two model calls: one reads the question, one answers. A report is one call. Each call is logged under the app `gateway.insights`, with the person who asked as the caller. A spending limit on the whole gateway, or on `gateway.insights`, pauses Ask and reports too.
- **It sends data to a provider.** The gateway sends usage numbers and names to the model's provider: apps, people, key names, models, spend, and counts. It sends no prompt or answer text. The gateway does not hold any.
- **A model wrote it.** A sentence can state a wrong figure. A chart for a breakdown is drawn from the gateway's own numbers. Check a figure before you act on it.
- **Limits.** Each person may make 60 model calls an hour (30 questions). A question is at most 2,000 characters. Viewers and admins may ask. Engineers do not see Ask. Only an admin may turn it on or off.
- **Nothing is kept.** The conversation lasts while the dashboard is open. "New chat" or signing out clears it. The log keeps only the usual row for each call.

Answers are written in the dashboard's language.

## Language

The dashboard shows English or Korean. The first visit follows the browser's preferred language. The button at the top right switches it, and the choice is kept in the browser.

These stay in English in both languages: names a person typed (namespaces, labels, people), model and provider ids, tier ids, log values such as a status or an error code, and the gateway's own error messages.

To add or fix Korean text, edit the files in `packages/dashboard/src/locales/ko/`. The English sentence is the key. A sentence with no Korean shows in English.

## Theme

The dashboard is dark by default. The button at the top right opens a menu: System, Light, or Dark. System follows the computer's setting. The choice is kept in the browser.

## After an upgrade

A dashboard tab that was open before an upgrade keeps running the old code. Reload the tab after you upgrade the gateway.
