# How much did this feature spend?

Open **Overview**, select a date range and find **Spend by app and model**. Expand the row for your feature. Each row represents one app name, gateway provider and actual model.

![Sample showing 226 code review calls, $18.65 estimated and two calls with incomplete costs](screenshots/spend.jpg)

In this example, `eng.code-review` made 226 calls through Anthropic. The $18.65 came from estimates. Two calls have incomplete costs, so the average is hidden. The $0.00 reported subtotal means no provider-reported dollars were included. It does **not** mean the calls were free.

| What you see | How to read it |
| --- | --- |
| Provider reported | The provider supplied a USD amount. An explicit zero can be real. |
| Estimated from prices | OpenGateway priced the available token counts using model prices. Cached input is already part of input. |
| Incomplete | At least one call is missing some or all of its cost. Known portions still count. |
| Unknown cost | No reliable amount was available. CSV leaves the cost blank. |

## Check an individual request

Select **View these calls** to keep the same feature, provider, model and time window. Open a row to inspect status, token counts, cost and attempts.

![An individual call opened from the sample feature’s filtered results](screenshots/call-detail.jpg)

In this example, the model used 20,610 input tokens and 1,611 output tokens. The $0.09 shown is an estimate based on the model’s prices.

Use **Export CSV** to compare the same time window with provider activity. Check the time zone, account, actual model, discounts, cache pricing and any fees. A logical app action can make multiple calls. Failed attempts before a fallback and interrupted streams can incur charges the gateway cannot fully measure. A cache hit served entirely by your app never reaches the gateway.

**Spend is recorded in USD.** Remaining credits, prepaid balances and final invoices come from your provider. Direct requests and unsupported endpoints are outside these totals. Historical zeroes recorded before missing usage was distinguished from zero cannot be reconstructed from the cost alone.

[Cost fields in the API](envelope.md) · [How limits work](budgets-and-alerts.md) · [Check compatibility](compatibility.md)
