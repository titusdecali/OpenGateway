# How much did this feature spend?

In **Overview**, select a date range. Under **Spend by feature, provider and model**, expand a row to inspect the cost of one operation on one provider and model. The provider is the service your app called. For example, a request to ZenMux for an OpenAI model should show **ZenMux** as the provider. Providers without a bundled logo get an initial.

[![Dashboard showing AI usage totals and trends](screenshots/overview.jpg)](screenshots/overview.jpg)

| What you see | How to read it |
| --- | --- |
| Recorded spend | Sum of known actual and estimated USD amounts. It can be incomplete. |
| Reported cost | The app supplied a provider charge in `cost_usd`, or a routed provider returned a charge. OpenGateway cannot independently verify an app’s figures. |
| Estimated cost | The app supplied `estimated_cost_usd` or OpenGateway priced tokens from its local catalog. Cached input is included in input tokens. |
| Unavailable cost | No reliable amount for at least part of a call. The average is hidden when the group has missing costs. |

**A zero subtotal doesn’t prove the calls were free.** A provider may explicitly report a zero charge. A feature may also have only estimates, only actual costs or no prices at all. For instance, if two attempts report $0.03 and $0.02 and a third has no price, the dashboard can account for $0.05. The third charge remains unknown.

When the dashboard has no prices for the selected calls, the chart shows call counts. With partial pricing, it plots known spend and leaves gaps for periods with unpriced calls only. Check **Calls with prices** before comparing totals. An estimate counts as a price. This measure cannot detect an event that never arrived.

## Check an individual request

Choose **View these calls** to keep the same feature, provider, model and time window. Open a row to inspect status, tokens and cost. One interaction can trigger several attempts, including a fallback to another service. App-cache hits with no provider request should produce no report.

[![Individual calls and the services that handled them](screenshots/calls.jpg)](screenshots/calls.jpg)

Use **Export CSV** to reconcile the same time window with provider activity. Check the time zone, account, exact model, cache pricing, discounts, fees and units. Some services charge credits, per image or per second. Do not send those quantities as USD without a reliable conversion. Unknown costs export as blanks. Historical zeroes from before missing costs were distinguished from zero cannot be reconstructed from the amount alone.

**Coverage depends on your integration.** Uninstrumented calls, dropped reports, SDK-internal retries and interrupted streams may leave gaps. Report one event per observable attempt. Routed calls already appear. Check your provider for the final invoice and remaining credits.

[Report fields and pricing](integrating.md#http-contract) · [Alerts and limits](budgets-and-alerts.md) · [Optional routing](routing.md)
