# Troubleshooting notes

How I'd go about the two tickets I'd expect most often with form-to-meeting routing: "the calendar didn't show up" and "this went to the wrong rep".

## First questions

Before digging in I'd ask the customer:

- When did it start, and did anything change around then? New form, website release, CRM field change, new reps, someone leaving
- Is it every lead or only some? (one form, one region, one rep...)
- Can you send me 1-2 example leads with the email and roughly when they submitted?

Then I'd submit a test lead myself that should definitely qualify, and see if I get the same thing.

## "The calendar doesn't show up after submit"

I'd go from "is the script even there" down to "is the data right":

1. Is the routing script loading? DevTools, Network tab, filter by the script name. If it's blocked or 404, it's usually a bad snippet, a CSP rule, a tag manager trigger, or someone removed it in a site update. Worth trying with adblock off too.
2. Any errors in the Console? One JS error earlier on the page can stop everything after it, including the router.
3. Did the script actually attach to the form? Marketo and HubSpot forms (and most SPA sites) render the form after the page loads. If the router starts on page load the form isn't there yet. Fix is to start it inside the form's ready callback, like `MktoForms2.whenReady(...)` or HubSpot's `onFormReady`.
4. Is the snippet pointing at the right form? When marketing duplicates a landing page the form ID can change and the snippet still points at the old one.
5. Are the field names what the router expects? Compare what the form sends (Network tab, the submit request) with the router's field mapping. A renamed field usually means the lead can't be qualified and just goes to nurture without any error.
6. Does the lead actually qualify? Go through the rules in order with the test lead's values. Order matters, a broad rule higher up can catch leads it wasn't meant for.
7. Is anyone available? If every rep in the pool has a disconnected calendar, expired calendar login or no working hours set, there's nothing to show.

## "This lead went to the wrong rep"

1. Pull the routing log for that exact lead and check which rule matched. Most of the time that answers it.
2. Account matching. Did the domain match an account? Watch for subdomains, www, country domains (.co.uk vs .com) and duplicate accounts with different owners.
3. Is the owner in the CRM actually right? Routing follows the CRM, so if the owner field is outdated it routes "correctly" to the wrong person.
4. Territory values. "UK" vs "United Kingdom" on the form is enough to miss a rule.
5. If one rep gets everything, check if the others are being skipped because of their calendar or availability.

## Meeting not showing in the CRM

- The integration user needs create/edit access on the objects and fields it writes to, including field-level security
- Validation rules or required fields on Lead/Contact/Event can block the write
- Check the sync error log before assuming nothing happened

## After it's fixed

Tell the customer what happened and what changed, in normal language. Add it to their onboarding notes (e.g. "re-check routing after renaming form fields"). If the same thing keeps coming up across customers, pass it to product.
