# inbound-router-demo

Someone fills in a "book a demo" form, the router figures out if they're a fit and who they should talk to, and they pick a time on that rep's calendar straight away.

I made this while applying for a CSM role at a company that does inbound routing and scheduling. The job description asks for JS/HTML/CSS and a lot of the work is setting up routing and fixing it when it breaks, so I wanted something I could actually show and walk through.

Live version: https://gabbrriell.github.io/inbound-router-demo/

![screenshot](docs/screenshot.png)

## Running it

Open `index.html` in a browser. That's it, no install.

The buttons under the form fill in sample leads so you don't have to type everything. Submit one, then check the routing trace on the right to see why it went where it did.

Tests (needs Node):

```
node tests/router.test.js
```

## How routing works

The router goes through these in order:

1. Check the form sent all the fields it expects
2. Drop personal emails (gmail etc), students/job seekers and companies under 11 people. They get a "thanks" message instead of a calendar
3. If the email domain belongs to an existing account in the CRM, send them to that account's owner
4. Otherwise work out territory (EMEA / NA / APAC from country) and segment (SMB / Mid-Market / Enterprise from company size) and round robin between the reps in that pool
5. If there's no rule for the country or nobody in the pool is free, use the overflow queue

Enterprise leads get marked as priority. If a rep's calendar is disconnected they get skipped, and if the CRM lookup times out it falls back to round robin so the lead doesn't just sit there.

All the rules, reps and fake CRM accounts are in `js/config.js` if you want to change them.

## Break it on purpose

There's a panel with four toggles that simulate stuff I'd expect to see in real tickets:

- Router script loads before the form exists (happens a lot with Marketo/HubSpot embedded forms). Visitor just gets a generic thank you page and no calendar
- Someone renamed a form field from `company_size` to `employees`. Routing can't read the size anymore so the lead quietly drops to nurture
- The rep whose turn it is has a disconnected calendar, so they get skipped
- The CRM account lookup times out

The trace shows what went wrong in each case. I also wrote up how I'd troubleshoot these with a real customer in [docs/troubleshooting.md](docs/troubleshooting.md).

## Files

```
index.html          the page
css/styles.css
js/config.js        rules, reps, territories, fake CRM
js/router.js        routing logic
js/scheduler.js     time slots + timezone stuff
js/app.js           connects the page to the router, trace panel, toggles
tests/              node tests
docs/               troubleshooting notes
```

## Notes

Ledgerline (the company), the reps and the accounts are made up. The calendar is fake too, busy slots are generated so they stay the same between reloads. Nothing gets sent anywhere. Not affiliated with any vendor.

Built with help from AI tools. The routing rules and the failure scenarios are based on how I'd expect this to work in a real Salesforce/HubSpot setup.
