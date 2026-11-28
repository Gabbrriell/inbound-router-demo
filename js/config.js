// All the routing rules live here. In a real tool this would be the admin UI.
(function (root) {
  const CONFIG = {
    // what the router calls it -> field name on the form
    // if someone renames a form field and doesn't update this, routing breaks without an error
    fieldMap: {
      firstName: "first_name",
      lastName: "last_name",
      email: "email",
      company: "company",
      companySize: "company_size",
      country: "country",
      role: "role",
    },

    // Qualification rules
    personalDomains: [
      "gmail.com", "yahoo.com", "hotmail.com", "outlook.com",
      "icloud.com", "proton.me", "protonmail.com", "mail.ru", "yandex.ru",
    ],
    minCompanySize: 11,
    disqualifiedRoles: ["Student", "Job seeker"],

    // Territories
    regions: {
      EMEA: [
        "Georgia", "United Kingdom", "Germany", "France", "Netherlands",
        "Spain", "Poland", "United Arab Emirates", "South Africa",
      ],
      NA: ["United States", "Canada"],
      APAC: ["Australia", "Singapore", "India", "Japan"],
    },

    // Segments by employee count (lower bound of the selected range)
    segments: [
      { name: "SMB", min: 11, max: 50 },
      { name: "Mid-Market", min: 51, max: 1000 },
      { name: "Enterprise", min: 1001, max: Infinity },
    ],

    // Reps (all fictional)
    reps: {
      nino: { name: "Nino Beridze", title: "Account Executive, EMEA Mid-Market", tz: "Asia/Tbilisi" },
      oliver: { name: "Oliver Grant", title: "Account Executive, EMEA Mid-Market", tz: "Europe/London" },
      lena: { name: "Lena Vogel", title: "Account Executive, EMEA SMB", tz: "Europe/Berlin" },
      tom: { name: "Tom Becker", title: "Account Executive, EMEA SMB", tz: "Europe/Berlin" },
      sofia: { name: "Sofia Marin", title: "Enterprise AE, EMEA", tz: "Europe/Madrid" },
      jake: { name: "Jake Morales", title: "Account Executive, NA SMB", tz: "America/Chicago" },
      emma: { name: "Emma Walsh", title: "Account Executive, NA Mid-Market", tz: "America/New_York" },
      ryan: { name: "Ryan Cole", title: "Account Executive, NA Mid-Market", tz: "America/Los_Angeles" },
      grace: { name: "Grace Lin", title: "Enterprise AE, North America", tz: "America/New_York" },
      arjun: { name: "Arjun Mehta", title: "Account Executive, APAC", tz: "Asia/Singapore" },
      mia: { name: "Mia Tanaka", title: "Enterprise AE, APAC", tz: "Asia/Tokyo" },
      luka: { name: "Luka Kapanadze", title: "Account Manager, Strategic Accounts", tz: "Asia/Tbilisi" },
      sam: { name: "Sam Rivera", title: "Sales Team (overflow)", tz: "Europe/London" },
    },

    // Round robin pools per territory + segment
    queues: {
      "EMEA-SMB": ["lena", "tom"],
      "EMEA-Mid-Market": ["nino", "oliver"],
      "EMEA-Enterprise": ["sofia"],
      "NA-SMB": ["jake"],
      "NA-Mid-Market": ["emma", "ryan"],
      "NA-Enterprise": ["grace"],
      "APAC-SMB": ["arjun"],
      "APAC-Mid-Market": ["arjun"],
      "APAC-Enterprise": ["mia"],
      OVERFLOW: ["sam"],
    },

    // Mock CRM: existing accounts by email domain -> account owner
    crmAccounts: {
      "acmelogistics.com": { account: "Acme Logistics", owner: "luka" },
      "northwindtraders.com": { account: "Northwind Traders", owner: "emma" },
      "blueharbor.io": { account: "Blue Harbor", owner: "sofia" },
    },
    crmTimeoutMs: 1500,

    // Scheduler
    workingHours: { start: 9, end: 17 },
    slotMinutes: 30,
    daysAhead: 5,
    minNoticeMinutes: 120,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = CONFIG;
  } else {
    root.ROUTER_CONFIG = CONFIG;
  }
})(this);
